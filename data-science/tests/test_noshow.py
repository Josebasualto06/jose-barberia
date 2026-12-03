import numpy as np
import pandas as pd

from conftest import NOW, TZ, appointment, client_history, frame, local
from jb_ml.config import Rules
from jb_ml.noshow import build_features, train_noshow
from jb_ml.split import temporal_split


def test_dia_de_la_semana_es_el_local_no_el_de_utc():
    # Lunes 23:30 en Santiago ya es martes en UTC.
    features = build_features(frame([appointment(1, "a", local("2026-12-07", "23:30"), "completada")]), TZ)
    assert features["weekday"].tolist() == [1]
    assert features["daypart"].tolist() == ["noche"]


def test_historial_previo_no_incluye_el_resultado_de_la_propia_cita():
    rows = [
        appointment(1, "a", local("2026-09-01", "10:00"), "no_show"),
        appointment(2, "a", local("2026-09-20", "10:00"), "completada"),
        appointment(3, "a", local("2026-10-10", "10:00"), "no_show"),
        appointment(4, "a", local("2026-10-12", "10:00"), "cancelada"),
        appointment(5, "b", local("2026-09-05", "10:00"), "completada"),
    ]
    features = build_features(frame(rows), TZ).set_index("id")
    a = features.loc[[rows[0]["id"], rows[1]["id"], rows[2]["id"]]]
    assert a["first_visit"].tolist() == [1, 0, 0]
    assert a["prior_noshow_rate"].tolist() == [0.0, 1.0, 0.5]
    assert rows[3]["id"] not in features.index  # las canceladas no son ni asistencia ni inasistencia
    assert features.loc[rows[4]["id"], "first_visit"] == 1


def test_la_division_es_temporal():
    data = client_history(seed=3, days=200, clients=60, first_rate=0.3, regular_rate=0.03)
    cutoff = NOW - pd.Timedelta(days=56)
    train, test = temporal_split(data, "starts_at", cutoff)
    assert train["starts_at"].max() < cutoff <= test["starts_at"].min()
    assert len(train) + len(test) == len(data)


def test_se_promueve_si_le_gana_claramente_a_la_tasa_historica():
    data = client_history(seed=1, days=200, clients=150, first_rate=0.35, regular_rate=0.03)
    result = train_noshow(data, TZ, NOW)
    assert result.promoted, result.reasons
    assert result.metrics["skill"] >= 0.02
    assert result.baseline_metrics["brier"] > result.metrics["brier"]

    upcoming = data[(data["status"] == "confirmada") & (data["starts_at"] >= NOW)]
    scores = result.predictions.set_index("appointment_id")["probability"]
    assert set(scores.index) == set(upcoming["id"])
    assert scores.between(0, 1).all()
    first_visits = build_features(data, TZ).set_index("id").loc[scores.index, "first_visit"] == 1
    assert scores[first_visits].mean() > 2 * scores[~first_visits].mean()


def test_sin_senal_no_se_promueve_y_no_hay_predicciones():
    data = client_history(seed=2, days=200, clients=150, first_rate=0.08, regular_rate=0.08)
    result = train_noshow(data, TZ, NOW)
    assert not result.promoted
    assert result.predictions is None
    assert any("regla simple" in reason for reason in result.reasons)


def test_con_poca_historia_no_se_promueve_aunque_haya_senal():
    data = client_history(seed=1, days=200, clients=150, first_rate=0.35, regular_rate=0.03)
    result = train_noshow(data, TZ, NOW, Rules(min_history_days=365))
    assert not result.promoted
    assert any(reason.startswith("Faltan datos") for reason in result.reasons)


def test_sin_inasistencias_no_entrena():
    rows = [appointment(i, f"c{i % 5}", NOW - pd.Timedelta(days=100 - i), "completada") for i in range(60)]
    result = train_noshow(frame(rows), TZ, NOW)
    assert not result.promoted
    assert "brier" not in result.metrics
    assert np.isclose(result.metrics["base_rate"], 0.0)


def test_mejora_en_promedio_pero_inconsistente_no_se_promueve():
    from jb_ml.noshow import CONSISTENCY_REASON, promotion_reasons

    base = {"history_days": 200, "n_train": 500, "n_test": 200, "positives_test": 20, "skill": 0.05}
    assert promotion_reasons({**base, "skill_low": 0.01}, Rules()) == []
    assert promotion_reasons({**base, "skill_low": -0.01}, Rules()) == [CONSISTENCY_REASON]
