"""Lectura de la BD.

La conexión es de servicio: NO hay RLS. Toda consulta sobre datos de un negocio
filtra barber_id explícito (tests/test_sql.py lo verifica). Solo se leen columnas
operativas de las citas: nunca nombres, teléfonos ni notas.
"""

from __future__ import annotations

from dataclasses import dataclass

import pandas as pd
import psycopg
from psycopg.rows import dict_row

ENABLED_BARBERS_SQL = "select id::text as id, timezone from public.barbers where ml_enabled order by id"

# Sin clientes bloqueados (blocked_at): bloquear es como el barbero atiende una oposición o
# solicitud de bloqueo, y eso incluye no usar sus citas para predicciones.
APPOINTMENTS_SQL = """
select a.id::text as id, a.client_id::text as client_id, a.service_id::text as service_id,
       a.starts_at, a.created_at, a.status, a.source
from public.appointments a
join public.clients c on c.id = a.client_id and c.barber_id = a.barber_id
where a.barber_id = %(barber_id)s and c.blocked_at is null
order by a.starts_at
"""

HOURS_SQL = """
select weekday, opens, closes
from public.business_hours
where barber_id = %(barber_id)s
order by weekday, opens
"""

BLOCKS_SQL = """
select starts_at, ends_at
from public.time_blocks
where barber_id = %(barber_id)s
order by starts_at
"""

APPOINTMENT_COLUMNS = ["id", "client_id", "service_id", "starts_at", "created_at", "status", "source"]


@dataclass(frozen=True)
class Barber:
    id: str
    timezone: str


@dataclass(frozen=True)
class BarberData:
    barber: Barber
    appointments: pd.DataFrame  # APPOINTMENT_COLUMNS, timestamps en UTC
    hours: pd.DataFrame  # weekday (0 = domingo), opens, closes (datetime.time)
    blocks: pd.DataFrame  # starts_at, ends_at en UTC


def connect(url: str) -> psycopg.Connection:
    # autocommit: cada save_result abre su propia transacción (conn.transaction()) y se confirma sola.
    # prepare_threshold=None: el pooler de Supabase en modo transacción no soporta sentencias preparadas.
    return psycopg.connect(url, autocommit=True, prepare_threshold=None, row_factory=dict_row)


def enabled_barbers(conn: psycopg.Connection) -> list[Barber]:
    with conn.cursor() as cur:
        cur.execute(ENABLED_BARBERS_SQL)
        return [Barber(id=row["id"], timezone=row["timezone"]) for row in cur.fetchall()]


def _frame(rows: list[dict], columns: list[str], utc_columns: tuple[str, ...] = ()) -> pd.DataFrame:
    frame = pd.DataFrame(rows, columns=columns)
    for column in utc_columns:
        frame[column] = pd.to_datetime(frame[column], utc=True)
    return frame


def load_barber_data(conn: psycopg.Connection, barber: Barber) -> BarberData:
    params = {"barber_id": barber.id}
    with conn.cursor() as cur:
        cur.execute(APPOINTMENTS_SQL, params)
        appointments = _frame(cur.fetchall(), APPOINTMENT_COLUMNS, ("starts_at", "created_at"))
        cur.execute(HOURS_SQL, params)
        hours = _frame(cur.fetchall(), ["weekday", "opens", "closes"])
        cur.execute(BLOCKS_SQL, params)
        blocks = _frame(cur.fetchall(), ["starts_at", "ends_at"], ("starts_at", "ends_at"))
    return BarberData(barber=barber, appointments=appointments, hours=hours, blocks=blocks)
