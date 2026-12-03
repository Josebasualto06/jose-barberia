"""Configuración: URL de la BD y reglas de promoción.

La URL se lee de la variable SUPABASE_DB_URL o de web/.env.local, igual que los
scripts de la web. Nunca se imprime: los errores pasan por redact().
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

ENV_FILE = Path(__file__).resolve().parents[3] / "web" / ".env.local"


def read_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.removeprefix("export ").strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
            value = value[1:-1]
        values[key] = value
    return values


def database_url(env_file: Path = ENV_FILE) -> str:
    url = os.environ.get("SUPABASE_DB_URL") or read_env_file(env_file).get("SUPABASE_DB_URL")
    if not url or "[YOUR-PASSWORD]" in url:
        raise SystemExit("Falta SUPABASE_DB_URL (en web/.env.local o como variable de entorno).")
    return url


def redact(text: str, url: str) -> str:
    """Quita la URL y la contraseña de un mensaje (los errores de conexión pueden incluirlas)."""
    result = text.replace(url, "postgresql://***")
    password = unquote(urlsplit(url).password or "")
    if password:
        result = result.replace(password, "***").replace(quote(password, safe=""), "***")
    return result


@dataclass(frozen=True)
class Rules:
    """Cuándo un modelo se muestra en la app. Si no las cumple, la app no enseña predicciones.

    CONTEXTO_IA: no promover con menos de 3 meses de datos reales y siempre contra un baseline.
    """

    min_history_days: int = 90
    # Además de ganar en promedio, la mejora debe seguir siendo positiva en el 90% de las
    # remuestras (bootstrap) de la evaluación: con pocos datos, una mejora chica puede ser suerte.
    consistency_quantile: float = 0.10
    # Inasistencias: se evalúa con las últimas 8 semanas, entrenando con lo anterior.
    noshow_test_days: int = 56
    noshow_min_train: int = 100
    noshow_min_test: int = 50
    noshow_min_test_positives: int = 5
    noshow_min_skill: float = 0.02  # Brier skill score vs. la tasa histórica constante
    # Demanda: se evalúa con las últimas 4 semanas.
    demand_test_days: int = 28
    demand_min_train_weeks: int = 8
    demand_min_improvement: float = 0.05  # error diario al menos 5% menor que el promedio por día y hora
    forecast_days: int = 14
    # Corridas no promovidas más antiguas que esto se borran (con sus predicciones, en cascada).
    run_retention_days: int = 180


RULES = Rules()
