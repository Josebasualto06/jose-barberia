"""División temporal: se entrena con el pasado y se evalúa con lo que vino después.

Nunca al azar: con citas, mezclar fechas filtra el futuro al entrenamiento (un
cliente que faltó en diciembre "enseña" a predecir su cita de noviembre).
"""

from __future__ import annotations

import pandas as pd


def temporal_split(frame: pd.DataFrame, time_column: str, cutoff) -> tuple[pd.DataFrame, pd.DataFrame]:
    """train = antes del corte; test = desde el corte en adelante."""
    before = frame[time_column] < cutoff
    return frame[before], frame[~before]
