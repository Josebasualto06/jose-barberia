import calendar
from collections import Counter, defaultdict
from datetime import date, timedelta

from flask import Blueprint, render_template

from models import (
    Appointment,
    Client,
    Service,
    User,
    WEEKDAY_NAMES,
    business_hours_for_date,
    db,
)
from routes.auth import login_required


stats_bp = Blueprint("stats", __name__)
MONTH_NAMES = [
    "Ene",
    "Feb",
    "Mar",
    "Abr",
    "May",
    "Jun",
    "Jul",
    "Ago",
    "Sep",
    "Oct",
    "Nov",
    "Dic",
]


def month_start(value):
    return value.replace(day=1)


def add_months(value, months):
    month = value.month - 1 + months
    year = value.year + month // 12
    month = month % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def pct_change(current, previous):
    if previous == 0:
        return 100 if current > 0 else 0
    return round(((current - previous) / previous) * 100, 1)


def completed_between(start, end):
    return Appointment.query.filter(
        Appointment.estado == "completada",
        Appointment.fecha.between(start, end),
    ).all()


def month_label(value):
    return f"{MONTH_NAMES[value.month - 1]} {value.year}"


def build_dashboard_data():
    today = date.today()
    week_start = today - timedelta(days=today.weekday())
    previous_week_start = week_start - timedelta(days=7)
    previous_week_end = week_start - timedelta(days=1)
    current_week = completed_between(week_start, week_start + timedelta(days=6))
    previous_week = completed_between(previous_week_start, previous_week_end)

    current_income = sum(appointment.ingreso for appointment in current_week)
    previous_income = sum(appointment.ingreso for appointment in previous_week)
    all_completed = Appointment.query.filter_by(estado="completada").all()
    total_scheduled_90 = Appointment.query.filter(
        Appointment.fecha >= today - timedelta(days=90)
    ).count()
    no_show_90 = Appointment.query.filter(
        Appointment.estado == "no-show",
        Appointment.fecha >= today - timedelta(days=90),
    ).count()

    top_client = (
        Client.query.order_by(Client.total_visitas.desc(), Client.nombre.asc()).first()
    )
    current_month_start = month_start(today)
    month_completed = completed_between(current_month_start, today)
    service_counter = Counter(
        appointment.service.nombre for appointment in month_completed if appointment.service
    )
    most_service = service_counter.most_common(1)[0][0] if service_counter else "Sin datos"

    kpis = {
        "cuts_week": len(current_week),
        "cuts_week_delta": pct_change(len(current_week), len(previous_week)),
        "income_week": current_income,
        "income_week_delta": pct_change(current_income, previous_income),
        "avg_income": round(
            sum(appointment.ingreso for appointment in all_completed) / max(len(all_completed), 1)
        ),
        "top_client": top_client.nombre if top_client and top_client.total_visitas else "Sin datos",
        "top_client_visits": top_client.total_visitas if top_client else 0,
        "service_month": most_service,
        "no_show_rate": round((no_show_90 / max(total_scheduled_90, 1)) * 100, 1),
    }

    start_30 = today - timedelta(days=29)
    daily_income = {start_30 + timedelta(days=i): 0 for i in range(30)}
    for appointment in completed_between(start_30, today):
        daily_income[appointment.fecha] += appointment.ingreso

    start_90 = today - timedelta(days=89)
    cuts_weekday = [0] * 7
    service_distribution = Counter()
    top_clients = Counter()
    demand_heat = defaultdict(int)
    revenue_weekday = [0] * 7
    demand_hour = Counter()

    recent_appointments = Appointment.query.filter(Appointment.fecha >= start_90).all()
    for appointment in recent_appointments:
        if appointment.estado == "completada":
            cuts_weekday[appointment.fecha.weekday()] += 1
            revenue_weekday[appointment.fecha.weekday()] += appointment.ingreso
            if appointment.service:
                service_distribution[appointment.service.nombre] += 1
            if appointment.client:
                top_clients[appointment.client.nombre] += 1
        if appointment.estado != "cancelada":
            demand_heat[(appointment.fecha.weekday(), appointment.hora_inicio)] += 1
            demand_hour[appointment.hora_inicio] += 1

    monthly_income = []
    for offset in range(5, -1, -1):
        start = add_months(current_month_start, -offset)
        end = add_months(start, 1) - timedelta(days=1)
        value = sum(appointment.ingreso for appointment in completed_between(start, end))
        monthly_income.append({"label": month_label(start), "value": value})

    weekly_income = []
    for offset in range(7, -1, -1):
        start = week_start - timedelta(days=7 * offset)
        end = start + timedelta(days=6)
        value = sum(appointment.ingreso for appointment in completed_between(start, end))
        weekly_income.append({"label": f"{start.day:02d}/{start.month:02d}", "value": value})

    month_days = calendar.monthrange(today.year, today.month)[1]
    current_month_income = sum(appointment.ingreso for appointment in month_completed)
    projected_month = round((current_month_income / max(today.day, 1)) * month_days)
    best_weekday_idx = max(range(7), key=lambda idx: revenue_weekday[idx]) if any(revenue_weekday) else None
    peak_hour = demand_hour.most_common(1)[0][0] if demand_hour else "Sin datos"

    owner = User.query.first()
    heat_hours = sorted(
        {
            hour
            for offset in range(7)
            for hour in business_hours_for_date(today + timedelta(days=offset), owner)
        }
        | {hour for (_, hour) in demand_heat.keys()}
    )
    max_heat = max(demand_heat.values(), default=1)
    heatmap = {
        "days": WEEKDAY_NAMES,
        "hours": heat_hours,
        "max": max_heat,
        "cells": [
            {
                "day": day_idx,
                "hour": hour,
                "value": demand_heat.get((day_idx, hour), 0),
                "intensity": demand_heat.get((day_idx, hour), 0) / max_heat,
            }
            for day_idx in range(7)
            for hour in heat_hours
        ],
    }

    new_clients_monthly = []
    retention_monthly = []
    for offset in range(5, -1, -1):
        start = add_months(current_month_start, -offset)
        end = add_months(start, 1) - timedelta(days=1)
        new_count = Client.query.filter(Client.fecha_registro.between(start, end + timedelta(days=1))).count()
        new_clients_monthly.append({"label": month_label(start), "value": new_count})

        month_visits = completed_between(start, end)
        clients_in_month = {appointment.client_id for appointment in month_visits}
        repeat_clients = 0
        for client_id in clients_in_month:
            had_previous = Appointment.query.filter(
                Appointment.client_id == client_id,
                Appointment.estado == "completada",
                Appointment.fecha < start,
            ).first()
            if had_previous:
                repeat_clients += 1
        rate = round((repeat_clients / max(len(clients_in_month), 1)) * 100, 1)
        retention_monthly.append({"label": month_label(start), "value": rate})

    lost_clients = (
        Client.query.filter(
            Client.total_visitas > 0,
            Client.ultima_visita < today - timedelta(days=30),
        )
        .order_by(Client.ultima_visita.asc())
        .limit(8)
        .all()
    )

    chart_data = {
        "dailyIncome": {
            "labels": [day.strftime("%d/%m") for day in daily_income.keys()],
            "values": list(daily_income.values()),
        },
        "cutsWeekday": {"labels": WEEKDAY_NAMES, "values": cuts_weekday},
        "serviceDistribution": {
            "labels": list(service_distribution.keys()) or ["Sin datos"],
            "values": list(service_distribution.values()) or [1],
        },
        "topClients": {
            "labels": [name for name, _ in top_clients.most_common(5)] or ["Sin datos"],
            "values": [count for _, count in top_clients.most_common(5)] or [0],
        },
        "monthlyIncome": {
            "labels": [item["label"] for item in monthly_income],
            "values": [item["value"] for item in monthly_income],
        },
        "newClients": {
            "labels": [item["label"] for item in new_clients_monthly],
            "values": [item["value"] for item in new_clients_monthly],
        },
        "retention": {
            "labels": [item["label"] for item in retention_monthly],
            "values": [item["value"] for item in retention_monthly],
        },
        "weeklyIncome": {
            "labels": [item["label"] for item in weekly_income],
            "values": [item["value"] for item in weekly_income],
        },
    }

    revenue_insights = {
        "weekly_income": weekly_income,
        "projected_month": projected_month,
        "best_weekday": WEEKDAY_NAMES[best_weekday_idx] if best_weekday_idx is not None else "Sin datos",
        "peak_hour": peak_hour,
    }

    return kpis, chart_data, heatmap, lost_clients, revenue_insights


@stats_bp.route("/dashboard")
@login_required
def dashboard():
    kpis, chart_data, heatmap, lost_clients, revenue_insights = build_dashboard_data()
    return render_template(
        "dashboard.html",
        kpis=kpis,
        chart_data=chart_data,
        heatmap=heatmap,
        lost_clients=lost_clients,
        revenue_insights=revenue_insights,
        services=Service.query.count(),
    )

