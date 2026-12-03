"""Escritura de resultados: una transacción por barbero y modelo.

Toda corrida queda registrada en ml_runs (también las que no se promueven, con el
motivo en metrics.reasons). La nueva corrida reemplaza a la promovida anterior: si
hoy el modelo ya no le gana al baseline, la app deja de mostrar predicciones.
"""

from __future__ import annotations

import psycopg
from psycopg.types.json import Jsonb

from .config import RULES, Rules
from .result import ModelResult

DEMOTE_SQL = """
update public.ml_runs set promoted = false
where barber_id = %(barber_id)s and model_name = %(model_name)s and promoted
"""

INSERT_RUN_SQL = """
insert into public.ml_runs (barber_id, model_name, version, n_samples, metrics, baseline_metrics, promoted)
values (%(barber_id)s, %(model_name)s, %(version)s, %(n_samples)s, %(metrics)s, %(baseline_metrics)s, %(promoted)s)
returning id::text as id
"""

INSERT_NOSHOW_SQL = """
insert into public.ml_noshow_scores (run_id, barber_id, appointment_id, probability)
values (%(run_id)s, %(barber_id)s, %(appointment_id)s, %(probability)s)
"""

INSERT_DEMAND_SQL = """
insert into public.ml_demand_forecast (run_id, barber_id, date, hour, predicted_bookings, lower, upper)
values (%(run_id)s, %(barber_id)s, %(date)s, %(hour)s, %(predicted_bookings)s, %(lower)s, %(upper)s)
"""

PRUNE_SQL = """
delete from public.ml_runs
where barber_id = %(barber_id)s and not promoted and trained_at < now() - make_interval(days => %(days)s)
"""

PREDICTION_SQL = {"noshow": INSERT_NOSHOW_SQL, "demand": INSERT_DEMAND_SQL}


def save_result(conn: psycopg.Connection, barber_id: str, result: ModelResult, rules: Rules = RULES) -> str:
    """Guarda la corrida (y sus predicciones si se promueve). Devuelve el id de la corrida."""
    base = {"barber_id": barber_id, "model_name": result.model_name}
    with conn.transaction(), conn.cursor() as cur:
        cur.execute(DEMOTE_SQL, base)
        cur.execute(
            INSERT_RUN_SQL,
            {
                **base,
                "version": result.version,
                "n_samples": result.n_samples,
                "metrics": Jsonb({**result.metrics, "reasons": result.reasons}),
                "baseline_metrics": Jsonb(result.baseline_metrics),
                "promoted": result.promoted,
            },
        )
        run_id = cur.fetchone()["id"]
        if result.promoted and result.predictions is not None and len(result.predictions):
            rows = [{"run_id": run_id, "barber_id": barber_id, **row} for row in result.predictions.to_dict("records")]
            cur.executemany(PREDICTION_SQL[result.model_name], rows)
        cur.execute(PRUNE_SQL, {"barber_id": barber_id, "days": rules.run_retention_days})
    return run_id
