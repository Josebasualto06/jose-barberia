"""Resultado de entrenar un modelo: métricas contra su baseline y si se promueve."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

import numpy as np
import pandas as pd


@dataclass
class ModelResult:
    model_name: str
    version: str
    n_samples: int
    metrics: dict
    baseline_metrics: dict
    # Por qué no se muestra en la app (texto para el barbero). Vacía = promovido.
    reasons: list[str] = field(default_factory=list)
    predictions: pd.DataFrame | None = None

    @property
    def promoted(self) -> bool:
        return not self.reasons


def history_days(appointments: pd.DataFrame, now: pd.Timestamp) -> int:
    """Días desde la primera cita no cancelada hasta ahora."""
    past = appointments[(appointments["status"] != "cancelada") & (appointments["starts_at"] < now)]
    if past.empty:
        return 0
    return int((now - past["starts_at"].min()).days)


def bootstrap_quantile(
    statistic: Callable[[np.ndarray], np.ndarray], n: int, *, quantile: float, resamples: int = 2000, seed: int = 0
) -> float:
    """Cuantil de un estadístico al remuestrear (con reemplazo) las n filas de evaluación.

    statistic recibe una matriz de índices (resamples x n) y devuelve un valor por fila.
    Semilla fija: la misma corrida da el mismo resultado.
    """
    samples = np.random.default_rng(seed).integers(0, n, size=(resamples, n))
    return float(np.nanquantile(statistic(samples), quantile))


def pct(value: float) -> str:
    """0.0312 -> '3,1%' (formato chileno, para los textos que ve el barbero)."""
    return f"{value * 100:.1f}%".replace(".", ",")
