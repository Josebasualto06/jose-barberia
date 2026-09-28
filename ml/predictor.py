from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
import os

import numpy as np

from models import (
    Appointment,
    Client,
    User,
    WEEKDAY_NAMES,
    business_hours_for_date,
    get_business_config,
)

os.environ.setdefault("LOKY_MAX_CPU_COUNT", "2")

try:
    from sklearn.cluster import KMeans
    from sklearn.decomposition import PCA
    from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
    from sklearn.metrics import accuracy_score, r2_score, silhouette_score
    from sklearn.model_selection import train_test_split
    from sklearn.preprocessing import StandardScaler

    SKLEARN_AVAILABLE = True
except Exception:
    SKLEARN_AVAILABLE = False


def week_of_month(day):
    return (day.day - 1) // 7 + 1


def is_pay_period(day):
    return int(day.day in (15, 16) or day.day >= 28)


def demand_features(day):
    return [
        day.weekday(),
        week_of_month(day),
        day.month,
        is_pay_period(day),
    ]


def next_week_days():
    today = date.today()
    next_monday = today + timedelta(days=(7 - today.weekday()))
    return [next_monday + timedelta(days=offset) for offset in range(7)]


def build_daily_demand_rows(appointments):
    valid = [appointment for appointment in appointments if appointment.estado != "cancelada"]
    if not valid:
        return [], []

    start = min(appointment.fecha for appointment in valid)
    end = max(appointment.fecha for appointment in valid)
    counts = Counter(appointment.fecha for appointment in valid)
    days = [start + timedelta(days=offset) for offset in range((end - start).days + 1)]
    x = np.array([demand_features(day) for day in days])
    y = np.array([counts.get(day, 0) for day in days])
    return x, y


def fallback_weekly_demand(appointments):
    next_days = next_week_days()
    counts = Counter(
        appointment.fecha.weekday()
        for appointment in appointments
        if appointment.estado != "cancelada"
    )
    day_totals = Counter(
        appointment.fecha
        for appointment in appointments
        if appointment.estado != "cancelada"
    )
    weekday_seen_days = Counter(day.weekday() for day in day_totals.keys())

    predictions = []
    for day in next_days:
        avg = counts[day.weekday()] / max(weekday_seen_days[day.weekday()], 1)
        predictions.append(round(avg, 1))

    total = round(sum(predictions), 1)
    return {
        "mode": "Reglas simples",
        "metric_label": "R²",
        "metric_value": "N/A",
        "predicted_total": total,
        "lower": max(round(total * 0.75, 1), 0),
        "upper": round(total * 1.25 + 1, 1),
        "daily": [
            {
                "label": WEEKDAY_NAMES[day.weekday()],
                "date": day.isoformat(),
                "value": value,
                "lower": max(round(value * 0.75, 1), 0),
                "upper": round(value * 1.25 + 0.5, 1),
            }
            for day, value in zip(next_days, predictions)
        ],
        "feature_importance": {
            "labels": ["Día semana", "Semana mes", "Mes", "Quincena/fin mes"],
            "values": [55, 20, 10, 15],
        },
        "explanation": "Aún no hay suficientes registros para entrenar bien; se usa el promedio histórico por día de semana.",
    }


def weekly_demand_prediction():
    appointments = Appointment.query.order_by(Appointment.fecha.asc()).all()
    if len(appointments) < 20 or not SKLEARN_AVAILABLE:
        return fallback_weekly_demand(appointments)

    x, y = build_daily_demand_rows(appointments)
    if len(y) < 20 or len(set(y.tolist())) <= 1:
        return fallback_weekly_demand(appointments)

    x_train, x_test, y_train, y_test = train_test_split(
        x, y, test_size=0.25, random_state=42
    )
    model = RandomForestRegressor(n_estimators=250, random_state=42, min_samples_leaf=2)
    model.fit(x_train, y_train)
    predictions_test = model.predict(x_test)
    r2 = round(float(r2_score(y_test, predictions_test)), 3)

    next_days = next_week_days()
    x_next = np.array([demand_features(day) for day in next_days])
    daily_predictions = np.clip(model.predict(x_next), 0, None)
    estimator_totals = np.array(
        [np.clip(tree.predict(x_next), 0, None).sum() for tree in model.estimators_]
    )
    lower = round(float(np.percentile(estimator_totals, 10)), 1)
    upper = round(float(np.percentile(estimator_totals, 90)), 1)

    return {
        "mode": "Random Forest Regressor",
        "metric_label": "R² validación",
        "metric_value": r2,
        "predicted_total": round(float(daily_predictions.sum()), 1),
        "lower": lower,
        "upper": upper,
        "daily": [
            {
                "label": WEEKDAY_NAMES[day.weekday()],
                "date": day.isoformat(),
                "value": round(float(value), 1),
                "lower": max(round(float(value) * 0.8, 1), 0),
                "upper": round(float(value) * 1.2 + 0.5, 1),
            }
            for day, value in zip(next_days, daily_predictions)
        ],
        "feature_importance": {
            "labels": ["Día semana", "Semana mes", "Mes", "Quincena/fin mes"],
            "values": [round(float(value) * 100, 1) for value in model.feature_importances_],
        },
        "explanation": "El modelo aprende patrones diarios y suma la predicción de los próximos siete días.",
    }


def client_feature_rows():
    rows = []
    today = date.today()
    for client in Client.query.order_by(Client.nombre.asc()).all():
        completed = [
            appointment
            for appointment in client.appointments
            if appointment.estado == "completada"
        ]
        last_visit = max((appointment.fecha for appointment in completed), default=None)
        days_since = (today - last_visit).days if last_visit else 999
        spend = sum(appointment.ingreso for appointment in completed)
        rows.append(
            {
                "client": client,
                "visits": len(completed),
                "spend": spend,
                "days_since": days_since,
            }
        )
    return rows


def segment_from_rules(row, spend_threshold):
    if row["visits"] >= 6 or row["spend"] >= spend_threshold:
        return "Cliente VIP"
    if row["days_since"] > 30 and row["visits"] > 0:
        return "Cliente en Riesgo"
    return "Cliente Regular"


def fallback_client_clusters(rows):
    spends = sorted(row["spend"] for row in rows)
    spend_threshold = spends[int(len(spends) * 0.75)] if spends else 0
    table = []
    points = []
    counts = Counter()
    for row in rows:
        segment = segment_from_rules(row, spend_threshold)
        counts[segment] += 1
        table.append(
            {
                "cliente": row["client"].nombre,
                "visitas": row["visits"],
                "gasto": row["spend"],
                "dias": row["days_since"],
                "segmento": segment,
            }
        )
        points.append(
            {
                "x": row["visits"],
                "y": row["spend"],
                "cliente": row["client"].nombre,
                "segmento": segment,
            }
        )
    return {
        "mode": "Reglas simples",
        "metric_label": "Silhouette",
        "metric_value": "N/A",
        "points": points,
        "table": table,
        "counts": dict(counts),
        "explanation": "Con pocos clientes se segmenta por visitas, gasto total y días desde la última visita.",
    }


def client_clustering():
    rows = client_feature_rows()
    if len(rows) < 3 or not SKLEARN_AVAILABLE:
        return fallback_client_clusters(rows)

    x = np.array([[row["visits"], row["spend"], row["days_since"]] for row in rows], dtype=float)
    if len(rows) < 6:
        return fallback_client_clusters(rows)

    scaler = StandardScaler()
    x_scaled = scaler.fit_transform(x)
    kmeans = KMeans(n_clusters=3, n_init=20, random_state=42)
    raw_labels = kmeans.fit_predict(x_scaled)

    cluster_stats = {}
    for label in set(raw_labels):
        cluster_rows = [row for row, raw in zip(rows, raw_labels) if raw == label]
        cluster_stats[label] = {
            "visits": np.mean([row["visits"] for row in cluster_rows]),
            "spend": np.mean([row["spend"] for row in cluster_rows]),
            "days_since": np.mean([row["days_since"] for row in cluster_rows]),
        }

    vip_cluster = max(
        cluster_stats,
        key=lambda label: cluster_stats[label]["spend"] + cluster_stats[label]["visits"] * 5000,
    )
    remaining = [label for label in cluster_stats if label != vip_cluster]
    risk_cluster = max(
        remaining,
        key=lambda label: cluster_stats[label]["days_since"],
        default=vip_cluster,
    )
    labels_map = {
        label: "Cliente Regular"
        for label in cluster_stats.keys()
    }
    labels_map[vip_cluster] = "Cliente VIP"
    if risk_cluster != vip_cluster:
        labels_map[risk_cluster] = "Cliente en Riesgo"

    pca = PCA(n_components=2, random_state=42)
    coords = pca.fit_transform(x_scaled)
    silhouette = "N/A"
    if len(set(raw_labels)) > 1 and len(rows) > 3:
        silhouette = round(float(silhouette_score(x_scaled, raw_labels)), 3)

    table = []
    points = []
    counts = Counter()
    for row, raw_label, coord in zip(rows, raw_labels, coords):
        segment = labels_map[raw_label]
        counts[segment] += 1
        table.append(
            {
                "cliente": row["client"].nombre,
                "visitas": row["visits"],
                "gasto": row["spend"],
                "dias": row["days_since"],
                "segmento": segment,
            }
        )
        points.append(
            {
                "x": round(float(coord[0]), 3),
                "y": round(float(coord[1]), 3),
                "cliente": row["client"].nombre,
                "segmento": segment,
            }
        )

    return {
        "mode": "KMeans + PCA",
        "metric_label": "Silhouette",
        "metric_value": silhouette,
        "points": points,
        "table": sorted(table, key=lambda item: (item["segmento"], -item["gasto"])),
        "counts": dict(counts),
        "explanation": "KMeans agrupa clientes por frecuencia, gasto total y recencia; PCA reduce esas variables a dos dimensiones visuales.",
    }


def recommended_slots():
    today = date.today()
    now = datetime.now().time()
    owner = User.query.first()
    config = get_business_config()
    start_90 = today - timedelta(days=90)
    demand = Counter(
        (appointment.fecha.weekday(), appointment.hora_inicio)
        for appointment in Appointment.query.filter(Appointment.fecha >= start_90).all()
        if appointment.estado != "cancelada"
    )
    occupied = {
        (appointment.fecha, appointment.hora_inicio)
        for appointment in Appointment.query.filter(Appointment.fecha >= today).all()
        if appointment.estado != "cancelada"
    }

    candidates = []
    for offset in range(21):
        day = today + timedelta(days=offset)
        if config.dias_trabajo and day.weekday() not in config.dias_trabajo:
            continue
        for hour in business_hours_for_date(day, owner):
            if day == today and datetime.strptime(hour, "%H:%M").time() <= now:
                continue
            if (day, hour) in occupied:
                continue
            score = demand.get((day.weekday(), hour), 0)
            candidates.append(
                {
                    "fecha": day.isoformat(),
                    "dia": WEEKDAY_NAMES[day.weekday()],
                    "hora": hour,
                    "demanda_historica": score,
                }
            )

    return {
        "slots": sorted(candidates, key=lambda item: (item["demanda_historica"], item["fecha"], item["hora"]))[:3],
        "explanation": "Se buscan horas libres de los próximos 21 días y se priorizan las franjas con menor demanda histórica.",
    }


def no_show_patterns():
    appointments = Appointment.query.order_by(Appointment.fecha.asc()).all()
    no_shows = [appointment for appointment in appointments if appointment.estado == "no-show"]
    total = len(appointments)
    rate = round((len(no_shows) / max(total, 1)) * 100, 1)

    if not no_shows:
        return {
            "mode": "Reglas simples",
            "metric_label": "Tasa no-show",
            "metric_value": f"{rate}%",
            "rows": [],
            "insight": "Aún no hay no-shows registrados; por ahora no aparece un patrón de riesgo.",
            "feature_importance": {"labels": ["Día", "Hora", "Servicio"], "values": [0, 0, 0]},
        }

    day_counter = Counter(WEEKDAY_NAMES[appointment.fecha.weekday()] for appointment in no_shows)
    hour_counter = Counter(appointment.hora_inicio for appointment in no_shows)
    service_counter = Counter(appointment.service.nombre for appointment in no_shows if appointment.service)

    rows = [
        {"factor": "Día con más no-show", "valor": day_counter.most_common(1)[0][0], "casos": day_counter.most_common(1)[0][1]},
        {"factor": "Hora con más no-show", "valor": hour_counter.most_common(1)[0][0], "casos": hour_counter.most_common(1)[0][1]},
        {"factor": "Servicio con más no-show", "valor": service_counter.most_common(1)[0][0] if service_counter else "Sin servicio", "casos": service_counter.most_common(1)[0][1] if service_counter else 0},
    ]

    mode = "Reglas simples"
    metric_label = "Tasa no-show"
    metric_value = f"{rate}%"
    feature_importance = {"labels": ["Día", "Hora", "Servicio"], "values": [45, 35, 20]}

    class_counts = Counter(1 if appointment.estado == "no-show" else 0 for appointment in appointments)
    if SKLEARN_AVAILABLE and len(appointments) >= 20 and len(class_counts) == 2 and min(class_counts.values()) >= 2:
        x = np.array(
            [
                [
                    appointment.fecha.weekday(),
                    int(appointment.hora_inicio.split(":")[0]),
                    appointment.service_id or 0,
                ]
                for appointment in appointments
            ],
            dtype=float,
        )
        y = np.array([1 if appointment.estado == "no-show" else 0 for appointment in appointments])
        x_train, x_test, y_train, y_test = train_test_split(
            x, y, test_size=0.25, random_state=42, stratify=y
        )
        clf = RandomForestClassifier(n_estimators=180, random_state=42, min_samples_leaf=2)
        clf.fit(x_train, y_train)
        accuracy = accuracy_score(y_test, clf.predict(x_test))
        mode = "Random Forest Classifier"
        metric_label = "Accuracy"
        metric_value = round(float(accuracy), 3)
        feature_importance = {
            "labels": ["Día", "Hora", "Servicio"],
            "values": [round(float(value) * 100, 1) for value in clf.feature_importances_],
        }

    insight = (
        f"El mayor foco aparece en {rows[0]['valor']} a las {rows[1]['valor']}, "
        f"especialmente en {rows[2]['valor']}."
    )
    return {
        "mode": mode,
        "metric_label": metric_label,
        "metric_value": metric_value,
        "rows": rows,
        "insight": insight,
        "feature_importance": feature_importance,
    }


def build_ml_context():
    return {
        "demand": weekly_demand_prediction(),
        "clusters": client_clustering(),
        "recommendations": recommended_slots(),
        "no_show": no_show_patterns(),
    }
