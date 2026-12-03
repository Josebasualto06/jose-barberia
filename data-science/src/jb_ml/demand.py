"""Citas esperadas por día y hora para las próximas 2 semanas.

Baseline: el promedio histórico de citas para ese día de la semana y hora (lo mismo
que el barbero ya ve en el mapa de ocupación). El modelo (regresión de Poisson con
día, hora y tendencia) solo se promueve si su error por día es claramente menor.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from scipy.stats import poisson
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import PoissonRegressor
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import OneHotEncoder

from . import __version__
from .config import RULES, Rules
from .data import BarberData
from .result import ModelResult, bootstrap_quantile, history_days, pct
from .split import temporal_split

MODEL_NAME = "demand"
VERSION = f"{__version__}+poisson"
CATEGORICAL = ["weekday", "hour"]
FEATURES = [*CATEGORICAL, "trend"]
INTERVAL = (0.1, 0.9)  # rango del 80% por hora
TREND_SCALE_DAYS = 182
MIN_TEST_DAYS = 7
BASELINE_NAME = "promedio histórico por día de la semana y hora"
CONSISTENCY_REASON = "La mejora no es consistente: en otras semanas parecidas podría no ganarle al promedio. Falta más historia."


def _local_naive(moment, timezone: str):
    """Instante UTC -> hora local sin zona (para agrupar por fecha y hora local)."""
    if isinstance(moment, pd.Series):
        return moment.dt.tz_convert(timezone).dt.tz_localize(None)
    return moment.tz_convert(timezone).tz_localize(None)


def open_slots(start: pd.Timestamp, end: pd.Timestamp, hours: pd.DataFrame, blocks: pd.DataFrame, timezone: str) -> pd.DataFrame:
    """Horas de atención (fecha local, hora en punto) entre start (incluido) y end (excluido).

    Una hora cuenta si el horario la cubre aunque sea en parte (abre 10:30 -> cuenta las 10).
    Una hora con cualquier bloqueo se excluye: ahí no hubo demanda baja, no se atendió.
    """
    open_hours: dict[int, set[int]] = {}
    for row in hours.itertuples(index=False):
        last = row.closes.hour + (1 if (row.closes.minute or row.closes.second) else 0)
        open_hours.setdefault(int(row.weekday), set()).update(range(row.opens.hour, last))

    rows = [
        (date, weekday, hour)
        for date in pd.date_range(start, end, freq="D", inclusive="left")
        for weekday in [(date.day_of_week + 1) % 7]  # 0 = domingo, como business_hours
        for hour in sorted(open_hours.get(weekday, ()))
    ]
    slots = pd.DataFrame(rows, columns=["date", "weekday", "hour"])
    if slots.empty or blocks.empty:
        return slots

    blocked: set[tuple[pd.Timestamp, int]] = set()
    for block in blocks.itertuples(index=False):
        block_start = max(_local_naive(block.starts_at, timezone), start)
        block_end = min(_local_naive(block.ends_at, timezone), end)
        for moment in pd.date_range(block_start.floor("h"), block_end, freq="h", inclusive="left"):
            blocked.add((moment.normalize(), moment.hour))
    keep = [(date, hour) not in blocked for date, hour in zip(slots["date"], slots["hour"])]
    return slots[keep].reset_index(drop=True)


def observed_bookings(appointments: pd.DataFrame, timezone: str) -> pd.DataFrame:
    """Citas no canceladas por fecha y hora local de inicio."""
    booked = appointments[appointments["status"] != "cancelada"]
    local = _local_naive(booked["starts_at"], timezone)
    counts = pd.DataFrame({"date": local.dt.normalize(), "hour": local.dt.hour.astype(int)}).value_counts()
    return counts.rename("bookings").reset_index()


def make_model() -> Pipeline:
    features = ColumnTransformer(
        [("categorical", OneHotEncoder(handle_unknown="ignore"), CATEGORICAL)],
        remainder="passthrough",
    )
    return make_pipeline(features, PoissonRegressor(alpha=1e-3, max_iter=1000))


def seasonal_mean(train: pd.DataFrame, target: pd.DataFrame) -> np.ndarray:
    """Baseline: promedio de train para ese día de la semana y hora (o el promedio general si no hay)."""
    means = train.groupby(["weekday", "hour"], as_index=False)["bookings"].mean().rename(columns={"bookings": "baseline"})
    merged = target[["weekday", "hour"]].merge(means, on=["weekday", "hour"], how="left")
    return merged["baseline"].fillna(train["bookings"].mean()).to_numpy()


def daily_errors(frame: pd.DataFrame, predicted: np.ndarray) -> np.ndarray:
    """Error absoluto de las citas por día (lo que le importa al barbero), un valor por fecha."""
    daily = pd.DataFrame({"date": frame["date"].to_numpy(), "actual": frame["bookings"].to_numpy(), "predicted": predicted})
    totals = daily.groupby("date").sum()
    return (totals["actual"] - totals["predicted"]).abs().to_numpy()


def forecast_frame(slots: pd.DataFrame, mean: np.ndarray) -> pd.DataFrame:
    low, high = INTERVAL
    # Con medias muy chicas el cuantil 90% puede quedar bajo la media (P(0) > 0,9): la BD exige lower <= media <= upper.
    return pd.DataFrame(
        {
            "date": slots["date"].dt.date.to_numpy(),
            "hour": slots["hour"].astype(int).to_numpy(),
            "predicted_bookings": mean,
            "lower": np.minimum(poisson.ppf(low, mean), mean),
            "upper": np.maximum(poisson.ppf(high, mean), mean),
        }
    )


def promotion_reasons(metrics: dict, rules: Rules) -> list[str]:
    reasons = []
    if metrics["history_days"] < rules.min_history_days:
        reasons.append(f"Faltan datos: {metrics['history_days']} días de historia (mínimo {rules.min_history_days}).")
    if metrics["train_weeks"] < rules.demand_min_train_weeks:
        reasons.append(f"Pocas semanas para entrenar: {metrics['train_weeks']} (mínimo {rules.demand_min_train_weeks}).")
    if metrics["test_days"] < MIN_TEST_DAYS:
        reasons.append(f"Pocos días de atención para evaluar: {metrics['test_days']} (mínimo {MIN_TEST_DAYS}).")
    improvement = metrics.get("improvement")
    if improvement is not None and improvement < rules.demand_min_improvement:
        reasons.append(
            f"No le gana al promedio por día y hora: su error es {pct(-improvement)} mayor."
            if improvement < 0
            else f"No le gana por suficiente al promedio por día y hora: mejora {pct(improvement)} y se pide {pct(rules.demand_min_improvement)}."
        )
    elif metrics.get("improvement_low") is not None and metrics["improvement_low"] <= 0:
        reasons.append(CONSISTENCY_REASON)
    return reasons


def train_demand(data: BarberData, now: pd.Timestamp, rules: Rules = RULES) -> ModelResult:
    timezone = data.barber.timezone
    today = _local_naive(now, timezone).normalize()
    metrics: dict = {"history_days": history_days(data.appointments, now)}
    baseline: dict = {"name": BASELINE_NAME}
    result = ModelResult(MODEL_NAME, VERSION, 0, metrics, baseline)

    past = data.appointments[(data.appointments["status"] != "cancelada") & (data.appointments["starts_at"] < now)]
    if past.empty or data.hours.empty:
        result.reasons = ["Aún no hay citas pasadas u horario de atención para estimar la demanda."]
        return result

    origin = _local_naive(past["starts_at"], timezone).min().normalize()
    cutoff = today - pd.Timedelta(days=rules.demand_test_days)
    history = open_slots(origin, today, data.hours, data.blocks, timezone)
    history = history.merge(observed_bookings(data.appointments, timezone), on=["date", "hour"], how="left")
    history["bookings"] = history["bookings"].fillna(0)
    history["trend"] = (history["date"] - origin).dt.days / TREND_SCALE_DAYS
    train, test = temporal_split(history, "date", cutoff)
    result.n_samples = len(history)
    metrics.update(
        train_weeks=round(max((cutoff - origin).days, 0) / 7, 1),
        test_days=int(test["date"].nunique()),
        test_from=cutoff.date().isoformat(),
        n_train=len(train),
        n_test=len(test),
    )

    if train.empty or test.empty or train["bookings"].sum() == 0:
        result.reasons = promotion_reasons(metrics, rules) or ["Aún no hay datos suficientes para evaluar."]
        return result

    predicted = make_model().fit(train[FEATURES], train["bookings"]).predict(test[FEATURES])
    errors = daily_errors(test, predicted)
    baseline_errors = daily_errors(test, seasonal_mean(train, test))
    mae, mae_baseline = float(errors.mean()), float(baseline_errors.mean())

    def improvement_of(days: np.ndarray) -> np.ndarray:
        baseline_mae = baseline_errors[days].mean(axis=1)
        return 1 - errors[days].mean(axis=1) / np.where(baseline_mae > 0, baseline_mae, np.nan)

    metrics.update(
        mae_day=mae,
        improvement=float(1 - mae / mae_baseline) if mae_baseline > 0 else 0.0,
        improvement_low=bootstrap_quantile(improvement_of, len(errors), quantile=rules.consistency_quantile),
        mean_bookings_day=float(test.groupby("date")["bookings"].sum().mean()),
    )
    baseline.update(mae_day=mae_baseline)
    result.reasons = promotion_reasons(metrics, rules)
    if result.reasons:
        return result

    # Promovido: se reentrena con toda la historia y se proyectan las próximas semanas.
    final = make_model().fit(history[FEATURES], history["bookings"])
    future = open_slots(today, today + pd.Timedelta(days=rules.forecast_days), data.hours, data.blocks, timezone)
    future["trend"] = (future["date"] - origin).dt.days / TREND_SCALE_DAYS
    mean = final.predict(future[FEATURES]) if len(future) else np.array([])
    result.predictions = forecast_frame(future, mean)
    return result
