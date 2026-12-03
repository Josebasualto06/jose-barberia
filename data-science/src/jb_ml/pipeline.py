"""Entrena los modelos de cada barbero con ml_enabled y guarda los resultados.

    python -m jb_ml                    # todos los barberos con el interruptor encendido
    python -m jb_ml --dry-run          # entrena y evalúa, pero no escribe nada
    python -m jb_ml --barber <uuid>    # solo uno (debe tener ml_enabled)
"""

from __future__ import annotations

import argparse
import sys

import pandas as pd
import psycopg

from .config import RULES, Rules, database_url, redact
from .data import BarberData, connect, enabled_barbers, load_barber_data
from .demand import train_demand
from .noshow import train_noshow
from .result import ModelResult, pct
from .store import save_result


def train_all(data: BarberData, now: pd.Timestamp, rules: Rules = RULES) -> list[ModelResult]:
    return [
        train_noshow(data.appointments, data.barber.timezone, now, rules),
        train_demand(data, now, rules),
    ]


def describe(result: ModelResult) -> str:
    """Resumen sin datos personales: solo métricas agregadas."""
    m, b = result.metrics, result.baseline_metrics
    if result.model_name == "noshow" and "brier" in m:
        score = (
            f"Brier {m['brier']:.4f} vs {b['brier']:.4f} del baseline"
            f" (mejora {pct(m['skill'])}; en el 10% menos favorable {pct(m['skill_low'])})"
        )
    elif result.model_name == "demand" and "mae_day" in m:
        score = (
            f"error {m['mae_day']:.2f} citas/día vs {b['mae_day']:.2f} del baseline"
            f" (mejora {pct(m['improvement'])}; en el 10% menos favorable {pct(m['improvement_low'])})"
        )
    else:
        score = "sin evaluación"
    status = "PROMOVIDO" if result.promoted else "no promovido: " + " ".join(result.reasons)
    return f"  {result.model_name}: {score}. {status}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="jb_ml", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dry-run", action="store_true", help="no escribir en la base de datos")
    parser.add_argument("--barber", help="id (uuid) de un barbero con ml_enabled")
    args = parser.parse_args(argv)
    # En Windows, si la salida no es la consola (Git Bash, un log), Python usa cp1252 y rompe los acentos.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")

    url = database_url()
    now = pd.Timestamp.now(tz="UTC")
    try:
        with connect(url) as conn:
            barbers = enabled_barbers(conn)
            if args.barber:
                barbers = [barber for barber in barbers if barber.id == args.barber]
                if not barbers:
                    print("Ese barbero no existe o tiene el interruptor ML apagado.", file=sys.stderr)
                    return 1
            if not barbers:
                print("Ningún barbero tiene el interruptor ML encendido: nada que hacer.")
                return 0
            for barber in barbers:
                print(f"Barbero {barber.id[:8]}...")
                for result in train_all(load_barber_data(conn, barber), now):
                    print(describe(result))
                    if not args.dry_run:
                        save_result(conn, barber.id, result)
    except psycopg.Error as error:
        print(f"Error de base de datos: {redact(str(error), url)}", file=sys.stderr)
        return 1
    if args.dry_run:
        print("(--dry-run: no se guardó nada)")
    return 0
