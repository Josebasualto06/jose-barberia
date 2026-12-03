import pandas as pd

from conftest import NOW, TZ, appointment, barber_data, demand_history, frame, hours_frame, local, no_blocks
from jb_ml.config import Rules
from jb_ml.demand import observed_bookings, open_slots, seasonal_mean, train_demand


def day(date: str) -> pd.Timestamp:
    return pd.Timestamp(date)


def test_horas_de_atencion_respetan_horario_parcial_y_bloqueos():
    hours = hours_frame(weekdays=(2,), opens="10:00", closes="12:30")  # martes
    blocks = pd.DataFrame({"starts_at": [local("2026-12-08", "11:15")], "ends_at": [local("2026-12-08", "11:45")]})
    slots = open_slots(day("2026-12-06"), day("2026-12-10"), hours, blocks, TZ)  # domingo a miércoles
    assert [(d.date().isoformat(), h) for d, h in zip(slots["date"], slots["hour"])] == [("2026-12-08", 10), ("2026-12-08", 12)]
    assert (slots["weekday"] == 2).all()

    unblocked = open_slots(day("2026-12-06"), day("2026-12-10"), hours, no_blocks(), TZ)
    assert unblocked["hour"].tolist() == [10, 11, 12]


def test_bloqueo_de_varios_dias_saca_esos_dias_completos():
    blocks = pd.DataFrame({"starts_at": [local("2026-12-08", "00:00")], "ends_at": [local("2026-12-10", "00:00")]})
    slots = open_slots(day("2026-12-08"), day("2026-12-12"), hours_frame(), blocks, TZ)
    assert sorted({d.date().isoformat() for d in slots["date"]}) == ["2026-12-10", "2026-12-11"]


def test_citas_por_hora_local_sin_canceladas():
    rows = [
        appointment(1, "a", local("2026-12-08", "10:30"), "completada"),
        appointment(2, "b", local("2026-12-08", "10:45"), "no_show"),
        appointment(3, "c", local("2026-12-08", "10:00"), "cancelada"),
        appointment(4, "d", local("2026-12-08", "23:30"), "completada"),  # en UTC ya es el 9
    ]
    counts = observed_bookings(frame(rows), TZ).set_index(["date", "hour"])["bookings"]
    assert counts.to_dict() == {(day("2026-12-08"), 10): 2, (day("2026-12-08"), 23): 1}


def test_baseline_usa_el_promedio_general_si_no_hay_historia_de_esa_hora():
    train = pd.DataFrame({"weekday": [2, 2, 3], "hour": [10, 10, 10], "bookings": [1.0, 3.0, 5.0]})
    target = pd.DataFrame({"weekday": [2, 4], "hour": [10, 10]})
    assert seasonal_mean(train, target).tolist() == [2.0, 3.0]


def test_con_tendencia_le_gana_al_promedio_y_proyecta_solo_horas_de_atencion():
    blocks = pd.DataFrame({"starts_at": [local("2026-12-09", "00:00")], "ends_at": [local("2026-12-10", "00:00")]})
    result = train_demand(barber_data(demand_history(seed=1, days=200, growth=1.0), blocks=blocks), NOW)
    assert result.promoted, result.reasons
    assert result.metrics["mae_day"] < result.baseline_metrics["mae_day"]

    forecast = result.predictions
    dates = sorted(set(forecast["date"]))
    assert dates[0].isoformat() == "2026-12-03" and dates[-1].isoformat() <= "2026-12-16"
    assert "2026-12-09" not in {d.isoformat() for d in dates}  # día bloqueado (vacaciones)
    weekdays = {(d.weekday() + 1) % 7 for d in dates}
    assert weekdays <= {2, 3, 4, 5, 6}
    assert forecast["hour"].between(10, 19).all()
    assert (forecast["lower"] >= 0).all()
    assert (forecast["lower"] <= forecast["predicted_bookings"]).all()
    assert (forecast["predicted_bookings"] <= forecast["upper"]).all()


def test_demanda_estable_no_se_promueve():
    # Sin tendencia, el modelo y el promedio por día y hora dan casi lo mismo: no vale la pena mostrarlo.
    result = train_demand(barber_data(demand_history(seed=2, days=200, growth=0.0)), NOW)
    assert not result.promoted
    assert result.predictions is None


def test_con_poca_historia_no_se_promueve():
    result = train_demand(barber_data(demand_history(seed=1, days=200, growth=1.0)), NOW, Rules(min_history_days=365))
    assert not result.promoted
    assert any(reason.startswith("Faltan datos") for reason in result.reasons)


def test_sin_horario_no_entrena():
    data = barber_data(demand_history(seed=1, days=60, growth=0.0), hours=hours_frame(weekdays=()))
    result = train_demand(data, NOW)
    assert not result.promoted
    assert result.reasons


def test_mejora_en_promedio_pero_inconsistente_no_se_promueve():
    from jb_ml.demand import CONSISTENCY_REASON, promotion_reasons

    base = {"history_days": 200, "train_weeks": 20, "test_days": 20, "improvement": 0.10}
    assert promotion_reasons({**base, "improvement_low": 0.02}, Rules()) == []
    assert promotion_reasons({**base, "improvement_low": 0.0}, Rules()) == [CONSISTENCY_REASON]
