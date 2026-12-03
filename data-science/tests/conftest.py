"""Datos sintéticos para los tests (nunca datos reales)."""

from __future__ import annotations

import datetime as dt

import numpy as np
import pandas as pd

from jb_ml.data import Barber, BarberData

TZ = "America/Santiago"
NOW = pd.Timestamp("2026-12-03 15:00", tz="UTC")  # jueves 3 de diciembre, 12:00 en Santiago
OPEN_WEEKDAYS = (2, 3, 4, 5, 6)  # martes a sábado (0 = domingo)


def hours_frame(weekdays=OPEN_WEEKDAYS, opens="10:00", closes="20:00") -> pd.DataFrame:
    return pd.DataFrame(
        [{"weekday": d, "opens": dt.time.fromisoformat(opens), "closes": dt.time.fromisoformat(closes)} for d in weekdays]
    )


def no_blocks() -> pd.DataFrame:
    return pd.DataFrame({"starts_at": pd.Series(dtype="datetime64[ns, UTC]"), "ends_at": pd.Series(dtype="datetime64[ns, UTC]")})


def local(date: str, time: str) -> pd.Timestamp:
    return pd.Timestamp(f"{date} {time}").tz_localize(TZ).tz_convert("UTC")


def appointment(n: int, client: str, starts_at: pd.Timestamp, status: str, *, lead_days: float = 3, source: str = "manual") -> dict:
    return {
        "id": f"00000000-0000-4000-8000-{n:012d}",
        "client_id": client,
        "service_id": "s1",
        "starts_at": starts_at,
        "created_at": min(starts_at - pd.Timedelta(days=lead_days), NOW),
        "status": status,
        "source": source,
    }


def frame(rows: list[dict]) -> pd.DataFrame:
    result = pd.DataFrame(rows, columns=["id", "client_id", "service_id", "starts_at", "created_at", "status", "source"])
    for column in ("starts_at", "created_at"):
        result[column] = pd.to_datetime(result[column], utc=True)
    return result


def client_history(*, seed: int, days: int, clients: int, first_rate: float, regular_rate: float) -> pd.DataFrame:
    """Clientes que vuelven cada ~3 semanas; la primera visita tiene otra tasa de inasistencia."""
    rng = np.random.default_rng(seed)
    start = (NOW - pd.Timedelta(days=days)).tz_convert(TZ).tz_localize(None).normalize()
    end = (NOW + pd.Timedelta(days=14)).tz_convert(TZ).tz_localize(None).normalize()
    rows, n = [], 0
    for c in range(clients):
        day = start + pd.Timedelta(days=int(rng.integers(0, days)))
        visit = 0
        while day < end:
            if (day.day_of_week + 1) % 7 in OPEN_WEEKDAYS:
                starts_at = (day + pd.Timedelta(hours=int(rng.integers(10, 20)))).tz_localize(TZ).tz_convert("UTC")
                if starts_at >= NOW:
                    status = "confirmada"
                else:
                    rate = first_rate if visit == 0 else regular_rate
                    status = "no_show" if rng.random() < rate else "completada"
                rows.append(appointment(n, f"c{c}", starts_at, status, lead_days=float(rng.uniform(0, 10))))
                n += 1
                visit += 1
            day += pd.Timedelta(days=int(rng.integers(17, 26)))
    return frame(rows)


def demand_history(*, seed: int, days: int, growth: float) -> pd.DataFrame:
    """Citas por hora ~ Poisson(día × hora × tendencia). growth = cuánto crece la demanda en todo el período."""
    rng = np.random.default_rng(seed)
    weekday_rate = {2: 0.5, 3: 0.6, 4: 0.7, 5: 0.9, 6: 1.1}
    hour_shape = {h: (1.4 if h >= 17 else 0.7 if h < 12 else 1.0) for h in range(10, 20)}
    start = (NOW - pd.Timedelta(days=days)).tz_convert(TZ).tz_localize(None).normalize()
    today = NOW.tz_convert(TZ).tz_localize(None).normalize()
    rows, n = [], 0
    for day in pd.date_range(start, today + pd.Timedelta(days=14), freq="D", inclusive="left"):
        weekday = (day.day_of_week + 1) % 7
        if weekday not in weekday_rate:
            continue
        trend = 1 + growth * (day - start).days / days
        for hour, shape in hour_shape.items():
            for _ in range(rng.poisson(weekday_rate[weekday] * shape * trend * 0.8)):
                starts_at = (day + pd.Timedelta(hours=hour)).tz_localize(TZ).tz_convert("UTC")
                status = "confirmada" if starts_at >= NOW else ("cancelada" if rng.random() < 0.05 else "completada")
                rows.append(appointment(n, f"c{n % 200}", starts_at, status))
                n += 1
    return frame(rows)


def barber_data(appointments: pd.DataFrame, *, hours: pd.DataFrame | None = None, blocks: pd.DataFrame | None = None) -> BarberData:
    return BarberData(
        barber=Barber(id="11111111-1111-4111-8111-111111111111", timezone=TZ),
        appointments=appointments,
        hours=hours_frame() if hours is None else hours,
        blocks=no_blocks() if blocks is None else blocks,
    )
