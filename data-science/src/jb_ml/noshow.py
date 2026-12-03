"""Probabilidad de que un cliente no llegue a su hora (inasistencia).

Baseline: la tasa histórica de inasistencias, igual para todas las citas. El modelo
(regresión logística) solo se promueve si su Brier score es claramente mejor.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from . import __version__
from .config import RULES, Rules
from .result import ModelResult, bootstrap_quantile, history_days, pct
from .split import temporal_split

MODEL_NAME = "noshow"
VERSION = f"{__version__}+logreg"
RESOLVED = ("completada", "no_show")
UPCOMING = ("pendiente", "confirmada")
NUMERIC = ["first_visit", "log_prior_visits", "prior_noshow_rate", "log_lead_days", "web"]
CATEGORICAL = ["weekday", "daypart"]
FEATURES = NUMERIC + CATEGORICAL
BASELINE_NAME = "tasa histórica de inasistencias (igual para todas las citas)"
CONSISTENCY_REASON = "La mejora no es consistente: con otras citas parecidas podría no ganarle a la regla simple. Falta más historia."


def build_features(appointments: pd.DataFrame, timezone: str) -> pd.DataFrame:
    """Una fila por cita no cancelada, solo con lo que se sabía antes de que ocurriera."""
    frame = appointments[appointments["status"] != "cancelada"].sort_values(["client_id", "starts_at"], kind="stable").copy()
    local = frame["starts_at"].dt.tz_convert(timezone)
    frame["weekday"] = ((local.dt.day_of_week + 1) % 7).astype(int)  # 0 = domingo, como business_hours y la web
    hour = local.dt.hour
    frame["daypart"] = np.select([hour < 13, hour < 17], ["mañana", "tarde"], "noche")
    lead_days = (frame["starts_at"] - frame["created_at"]).dt.total_seconds() / 86_400
    frame["log_lead_days"] = np.log1p(lead_days.clip(lower=0))
    frame["web"] = (frame["source"] == "public").astype(int)
    frame["no_show"] = (frame["status"] == "no_show").astype(int)

    by_client = frame.groupby("client_id", sort=False)
    prior_visits = by_client.cumcount()
    # Se resta la propia: el modelo no puede ver el resultado de la cita que predice.
    prior_noshows = by_client["no_show"].cumsum() - frame["no_show"]
    frame["first_visit"] = (prior_visits == 0).astype(int)
    frame["log_prior_visits"] = np.log1p(prior_visits)
    frame["prior_noshow_rate"] = np.where(prior_visits > 0, prior_noshows / prior_visits.clip(lower=1), 0.0)
    return frame.sort_values("starts_at", kind="stable")


def make_model() -> Pipeline:
    features = ColumnTransformer(
        [
            ("numeric", StandardScaler(), NUMERIC),
            ("categorical", OneHotEncoder(handle_unknown="ignore"), CATEGORICAL),
        ]
    )
    return make_pipeline(features, LogisticRegression(C=0.5, max_iter=1000))


def promotion_reasons(metrics: dict, rules: Rules) -> list[str]:
    reasons = []
    if metrics["history_days"] < rules.min_history_days:
        reasons.append(f"Faltan datos: {metrics['history_days']} días de historia (mínimo {rules.min_history_days}).")
    if metrics["n_train"] < rules.noshow_min_train:
        reasons.append(f"Pocas citas para entrenar: {metrics['n_train']} (mínimo {rules.noshow_min_train}).")
    if metrics["n_test"] < rules.noshow_min_test:
        reasons.append(f"Pocas citas para evaluar: {metrics['n_test']} (mínimo {rules.noshow_min_test}).")
    if metrics["positives_test"] < rules.noshow_min_test_positives:
        reasons.append(
            f"Pocas inasistencias para evaluar: {metrics['positives_test']} (mínimo {rules.noshow_min_test_positives})."
        )
    skill = metrics.get("skill")
    if skill is not None and skill < rules.noshow_min_skill:
        reasons.append(
            f"No le gana a la regla simple (tasa histórica): resulta {pct(-skill)} peor."
            if skill < 0
            else f"No le gana por suficiente a la regla simple: mejora {pct(skill)} y se pide {pct(rules.noshow_min_skill)}."
        )
    elif metrics.get("skill_low") is not None and metrics["skill_low"] <= 0:
        reasons.append(CONSISTENCY_REASON)
    return reasons


def train_noshow(appointments: pd.DataFrame, timezone: str, now: pd.Timestamp, rules: Rules = RULES) -> ModelResult:
    features = build_features(appointments, timezone)
    labeled = features[features["status"].isin(RESOLVED) & (features["starts_at"] < now)]
    cutoff = now - pd.Timedelta(days=rules.noshow_test_days)
    train, test = temporal_split(labeled, "starts_at", cutoff)

    metrics: dict = {
        "history_days": history_days(appointments, now),
        "n_train": len(train),
        "n_test": len(test),
        "positives_test": int(test["no_show"].sum()),
        "test_from": cutoff.date().isoformat(),
        "base_rate": float(labeled["no_show"].mean()) if len(labeled) else None,
    }
    baseline: dict = {"name": BASELINE_NAME}
    result = ModelResult(MODEL_NAME, VERSION, len(labeled), metrics, baseline)

    if train["no_show"].nunique() < 2 or test.empty:
        # Sin asistencias e inasistencias en el entrenamiento (o sin evaluación) no hay modelo que comparar.
        result.reasons = promotion_reasons(metrics, rules) or ["Aún no hay asistencias e inasistencias suficientes."]
        return result

    model = make_model().fit(train[FEATURES], train["no_show"])
    probability = model.predict_proba(test[FEATURES])[:, 1]
    constant = np.full(len(test), train["no_show"].mean())
    brier = brier_score_loss(test["no_show"], probability)
    brier_baseline = brier_score_loss(test["no_show"], constant)
    outcome = test["no_show"].to_numpy()

    def skill_of(rows: np.ndarray) -> np.ndarray:
        model_error = ((probability[rows] - outcome[rows]) ** 2).mean(axis=1)
        baseline_error = ((constant[rows] - outcome[rows]) ** 2).mean(axis=1)
        return 1 - model_error / baseline_error

    metrics.update(
        brier=float(brier),
        log_loss=float(log_loss(test["no_show"], probability, labels=[0, 1])),
        auc=float(roc_auc_score(test["no_show"], probability)) if test["no_show"].nunique() == 2 else None,
        skill=float(1 - brier / brier_baseline) if brier_baseline > 0 else 0.0,
        skill_low=bootstrap_quantile(skill_of, len(test), quantile=rules.consistency_quantile),
    )
    baseline.update(
        brier=float(brier_baseline),
        log_loss=float(log_loss(test["no_show"], constant, labels=[0, 1])),
        rate=float(train["no_show"].mean()),
    )
    result.reasons = promotion_reasons(metrics, rules)
    if result.reasons:
        return result

    # Promovido: se reentrena con todo lo conocido y se puntúan las próximas citas.
    final = make_model().fit(labeled[FEATURES], labeled["no_show"])
    upcoming = features[features["status"].isin(UPCOMING) & (features["starts_at"] >= now)]
    result.predictions = pd.DataFrame(
        {
            "appointment_id": upcoming["id"].to_numpy(),
            "probability": final.predict_proba(upcoming[FEATURES])[:, 1] if len(upcoming) else np.array([]),
        }
    )
    return result
