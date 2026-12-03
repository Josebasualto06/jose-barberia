import re

import pandas as pd
import pytest

from jb_ml import data, store
from jb_ml.config import database_url, read_env_file, redact
from jb_ml.result import ModelResult

BARBER = "11111111-1111-4111-8111-111111111111"


def test_lee_env_local_con_comillas_comentarios_y_export(tmp_path):
    env = tmp_path / ".env.local"
    env.write_text('# comentario\nA=1\nexport B="dos"\nC=\'tres=3\'\n\nSIN_IGUAL\n', encoding="utf-8")
    assert read_env_file(env) == {"A": "1", "B": "dos", "C": "tres=3"}


def test_sin_url_o_con_el_placeholder_falla_sin_mostrarla(tmp_path, monkeypatch):
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    env = tmp_path / ".env.local"
    env.write_text("SUPABASE_DB_URL=postgresql://u:[YOUR-PASSWORD]@h/db\n", encoding="utf-8")
    with pytest.raises(SystemExit, match="Falta SUPABASE_DB_URL"):
        database_url(env)


def test_redact_quita_url_y_contrasena_cruda_y_codificada():
    url = "postgresql://user:p%40ss%2Fw0rd@host:5432/db"
    message = f"falló {url} con p@ss/w0rd y p%40ss%2Fw0rd"
    cleaned = redact(message, url)
    assert "p@ss/w0rd" not in cleaned and "p%40ss" not in cleaned
    assert "postgresql://***" in cleaned


def sql_constants(module) -> dict[str, str]:
    return {name: value for name, value in vars(module).items() if name.endswith("_SQL") and isinstance(value, str)}


def test_toda_consulta_de_datos_de_un_negocio_filtra_barber_id():
    # La conexión del job no tiene RLS: olvidar el filtro mezclaría negocios.
    queries = {**sql_constants(data), **sql_constants(store)}
    assert len(queries) >= 8
    for name, sql in queries.items():
        if name == "ENABLED_BARBERS_SQL":
            continue
        if re.match(r"\s*insert\b", sql):
            assert "barber_id" in sql and "%(barber_id)s" in sql, name
        else:
            assert re.search(r"\bwhere\s+(\w+\.)?barber_id = %\(barber_id\)s", sql), name


def test_las_citas_no_leen_nombres_telefonos_ni_notas_y_excluyen_bloqueados():
    columns = data.APPOINTMENTS_SQL.split("from")[0]
    for forbidden in ("full_name", "phone", "notes", "price", "public_token"):
        assert forbidden not in columns
    assert "c.blocked_at is null" in data.APPOINTMENTS_SQL
    # El join con clients también exige el mismo barbero (FK compuesta).
    assert "c.barber_id = a.barber_id" in data.APPOINTMENTS_SQL


class FakeCursor:
    def __init__(self, log):
        self.log = log

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def execute(self, sql, params=None):
        self.log.append((sql, params))

    def executemany(self, sql, rows):
        self.log.append((sql, list(rows)))

    def fetchone(self):
        return {"id": "run-1"}


class FakeConnection:
    def __init__(self):
        self.log = []
        self.transactions = 0

    def transaction(self):
        self.transactions += 1
        return FakeCursor(self.log)

    def cursor(self):
        return FakeCursor(self.log)


def result(reasons, predictions=None):
    return ModelResult("noshow", "0.1.0+logreg", 10, {"skill": 0.1}, {"brier": 0.1}, reasons, predictions)


def test_promovido_baja_al_anterior_guarda_predicciones_y_poda_en_una_transaccion():
    conn = FakeConnection()
    scores = pd.DataFrame({"appointment_id": ["a1", "a2"], "probability": [0.1, 0.4]})
    assert store.save_result(conn, BARBER, result([], scores)) == "run-1"
    statements = [sql for sql, _ in conn.log]
    assert statements == [store.DEMOTE_SQL, store.INSERT_RUN_SQL, store.INSERT_NOSHOW_SQL, store.PRUNE_SQL]
    assert conn.transactions == 1
    run = conn.log[1][1]
    assert run["promoted"] is True and run["barber_id"] == BARBER
    assert run["metrics"].obj == {"skill": 0.1, "reasons": []}
    assert conn.log[2][1] == [
        {"run_id": "run-1", "barber_id": BARBER, "appointment_id": "a1", "probability": 0.1},
        {"run_id": "run-1", "barber_id": BARBER, "appointment_id": "a2", "probability": 0.4},
    ]


def test_no_promovido_queda_registrado_con_el_motivo_y_sin_predicciones():
    conn = FakeConnection()
    store.save_result(conn, BARBER, result(["No le gana a la regla simple."]))
    statements = [sql for sql, _ in conn.log]
    # También baja al promovido anterior: si hoy no le gana al baseline, la app deja de mostrarlo.
    assert statements == [store.DEMOTE_SQL, store.INSERT_RUN_SQL, store.PRUNE_SQL]
    run = conn.log[1][1]
    assert run["promoted"] is False
    assert run["metrics"].obj["reasons"] == ["No le gana a la regla simple."]


def test_bootstrap_es_reproducible_y_acota_la_media():
    import numpy as np

    from jb_ml.result import bootstrap_quantile

    values = np.array([0.0, 1.0] * 50)
    mean_of = lambda rows: values[rows].mean(axis=1)  # noqa: E731
    low = bootstrap_quantile(mean_of, len(values), quantile=0.1)
    assert low == bootstrap_quantile(mean_of, len(values), quantile=0.1)
    assert 0.4 < low < 0.5 < bootstrap_quantile(mean_of, len(values), quantile=0.9) < 0.6
