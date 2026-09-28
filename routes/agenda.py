from collections import defaultdict
from datetime import date, datetime, timedelta

from flask import Blueprint, flash, redirect, render_template, request, session, url_for

from models import (
    Appointment,
    Client,
    Service,
    STATUS_CHOICES,
    User,
    WEEKDAY_NAMES,
    business_hours_for_date,
    db,
    is_slot_available,
    refresh_client_stats,
)
from routes.auth import login_required


agenda_bp = Blueprint("agenda", __name__)


def parse_date(value, fallback=None):
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        return fallback or date.today()


def current_owner():
    return db.session.get(User, session["user_id"])


def get_form_client():
    client_id = request.form.get("client_id")
    if client_id:
        return db.session.get(Client, int(client_id))

    nombre = request.form.get("client_nombre", "").strip()
    if not nombre:
        return None

    client = Client(
        nombre=nombre,
        telefono=request.form.get("client_telefono", "").strip(),
        notas="Creado desde agenda rápida.",
    )
    db.session.add(client)
    db.session.flush()
    return client


def normalize_price(service):
    raw_price = request.form.get("precio_cobrado", "").strip()
    if raw_price == "":
        return service.precio
    try:
        return max(int(raw_price), 0)
    except ValueError:
        return service.precio


@agenda_bp.route("/hoy")
@login_required
def hoy():
    today = date.today()
    appointments = (
        Appointment.query.filter_by(fecha=today)
        .order_by(Appointment.hora_inicio.asc())
        .all()
    )
    completed_today = [appointment for appointment in appointments if appointment.estado == "completada"]
    income_today = sum(appointment.ingreso for appointment in completed_today)

    pending_confirmations = (
        Appointment.query.filter(
            Appointment.estado == "pendiente",
            Appointment.fecha >= today,
        )
        .order_by(Appointment.created_at.asc())
        .all()
    )

    return render_template(
        "hoy.html",
        today=today,
        weekday=WEEKDAY_NAMES[today.weekday()],
        appointments=appointments,
        pending_confirmations=pending_confirmations,
        clients=Client.query.order_by(Client.nombre.asc()).all(),
        services=Service.query.filter_by(activo=True).order_by(Service.nombre.asc()).all(),
        hours=business_hours_for_date(today, current_owner()),
        summary={
            "total": len(appointments),
            "completed": len(completed_today),
            "income": income_today,
        },
    )


@agenda_bp.route("/agenda")
@login_required
def agenda():
    base_day = parse_date(request.args.get("week"), date.today())
    week_start = base_day - timedelta(days=base_day.weekday())
    week_end = week_start + timedelta(days=6)
    days = [week_start + timedelta(days=offset) for offset in range(7)]
    appointments = (
        Appointment.query.filter(Appointment.fecha.between(week_start, week_end))
        .order_by(Appointment.fecha.asc(), Appointment.hora_inicio.asc())
        .all()
    )

    by_slot = defaultdict(dict)
    for appointment in appointments:
        by_slot[appointment.fecha.isoformat()][appointment.hora_inicio] = appointment

    all_hours = sorted(
        {
            hour
            for day in days
            for hour in business_hours_for_date(day, current_owner())
        }
    )
    day_hours = {day.isoformat(): business_hours_for_date(day, current_owner()) for day in days}

    return render_template(
        "agenda.html",
        week_start=week_start,
        week_end=week_end,
        previous_week=week_start - timedelta(days=7),
        next_week=week_start + timedelta(days=7),
        days=days,
        weekday_names=WEEKDAY_NAMES,
        hours=all_hours,
        day_hours=day_hours,
        by_slot=by_slot,
        appointments=appointments,
        clients=Client.query.order_by(Client.nombre.asc()).all(),
        services=Service.query.filter_by(activo=True).order_by(Service.nombre.asc()).all(),
        status_choices=STATUS_CHOICES,
    )


@agenda_bp.post("/citas/crear")
@login_required
def create_appointment():
    client = get_form_client()
    service = db.session.get(Service, int(request.form.get("service_id", 0) or 0))
    fecha = parse_date(request.form.get("fecha"))
    hora_inicio = request.form.get("hora_inicio", "").strip()

    if not client or not service or not fecha or not hora_inicio:
        flash("Completa cliente, servicio, fecha y hora para crear la cita.", "danger")
        return redirect(request.referrer or url_for("agenda.agenda"))

    if hora_inicio not in business_hours_for_date(fecha, current_owner()):
        flash("Esa hora está fuera del horario configurado.", "warning")
        return redirect(request.referrer or url_for("agenda.agenda"))

    if not is_slot_available(fecha, hora_inicio):
        flash("Ya existe una cita activa en ese horario.", "danger")
        return redirect(request.referrer or url_for("agenda.agenda"))

    appointment = Appointment(
        client=client,
        service=service,
        fecha=fecha,
        hora_inicio=hora_inicio,
        estado=request.form.get("estado", "pendiente"),
        notas=request.form.get("notas", "").strip(),
        precio_cobrado=normalize_price(service),
    )
    db.session.add(appointment)
    db.session.commit()
    flash("Cita creada correctamente.", "success")
    return redirect(request.referrer or url_for("agenda.agenda", week=fecha.isoformat()))


@agenda_bp.post("/citas/<int:appointment_id>/actualizar")
@login_required
def update_appointment(appointment_id):
    appointment = db.session.get(Appointment, appointment_id)
    if not appointment:
        flash("La cita no existe.", "danger")
        return redirect(url_for("agenda.agenda"))

    old_client = appointment.client
    client = db.session.get(Client, int(request.form.get("client_id", 0) or 0))
    service = db.session.get(Service, int(request.form.get("service_id", 0) or 0))
    fecha = parse_date(request.form.get("fecha"), appointment.fecha)
    hora_inicio = request.form.get("hora_inicio", appointment.hora_inicio).strip()
    estado = request.form.get("estado", appointment.estado)

    if not client or not service or estado not in STATUS_CHOICES:
        flash("Datos inválidos para actualizar la cita.", "danger")
        return redirect(request.referrer or url_for("agenda.agenda"))

    if not is_slot_available(fecha, hora_inicio, appointment.id):
        flash("No se puede mover: ya hay otra cita activa en ese horario.", "danger")
        return redirect(request.referrer or url_for("agenda.agenda", week=fecha.isoformat()))

    appointment.client = client
    appointment.service = service
    appointment.fecha = fecha
    appointment.hora_inicio = hora_inicio
    appointment.estado = estado
    appointment.notas = request.form.get("notas", "").strip()
    appointment.precio_cobrado = normalize_price(service)

    refresh_client_stats(old_client)
    refresh_client_stats(client)
    db.session.commit()
    flash("Cita actualizada.", "success")
    return redirect(request.referrer or url_for("agenda.agenda", week=fecha.isoformat()))


@agenda_bp.post("/citas/<int:appointment_id>/estado")
@login_required
def update_status(appointment_id):
    appointment = db.session.get(Appointment, appointment_id)
    new_status = request.form.get("estado")
    if not appointment or new_status not in STATUS_CHOICES:
        flash("No se pudo actualizar el estado.", "danger")
        return redirect(request.referrer or url_for("agenda.hoy"))

    appointment.estado = new_status
    refresh_client_stats(appointment.client)
    db.session.commit()
    flash(f"Cita marcada como {new_status}.", "success")
    return redirect(request.referrer or url_for("agenda.hoy"))


@agenda_bp.post("/citas/<int:appointment_id>/eliminar")
@login_required
def delete_appointment(appointment_id):
    appointment = db.session.get(Appointment, appointment_id)
    if not appointment:
        flash("La cita no existe.", "danger")
        return redirect(url_for("agenda.agenda"))

    client = appointment.client
    db.session.delete(appointment)
    refresh_client_stats(client)
    db.session.commit()
    flash("Cita eliminada.", "info")
    return redirect(request.referrer or url_for("agenda.agenda"))
