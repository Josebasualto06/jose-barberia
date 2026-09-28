from datetime import date, datetime, timedelta
from urllib.parse import quote

from flask import Blueprint, flash, jsonify, redirect, render_template, request, url_for

from models import (
    Appointment,
    Client,
    Service,
    User,
    WEEKDAY_NAMES,
    business_hours_for_date,
    db,
    get_business_config,
    is_slot_available,
)


booking_bp = Blueprint("booking", __name__)
MAX_DAYS_AHEAD = 21


def owner():
    return User.query.first()


def bookable_days(config):
    today = date.today()
    days = []
    for offset in range(MAX_DAYS_AHEAD + 1):
        day = today + timedelta(days=offset)
        if config.dias_trabajo and day.weekday() not in config.dias_trabajo:
            continue
        days.append(day)
    return days


def free_hours_for(fecha):
    now = datetime.now()
    hours = business_hours_for_date(fecha, owner())
    return [
        hour
        for hour in hours
        if is_slot_available(fecha, hour)
        and not (fecha == now.date() and datetime.strptime(hour, "%H:%M").time() <= now.time())
    ]


@booking_bp.route("/reservar")
def reservar():
    config = get_business_config()
    return render_template(
        "reservar.html",
        config=config,
        services=Service.query.filter_by(activo=True).order_by(Service.nombre.asc()).all(),
        days=bookable_days(config),
        weekday_names=WEEKDAY_NAMES,
    )


@booking_bp.route("/reservar/horas")
def horas_disponibles():
    config = get_business_config()
    try:
        fecha = datetime.strptime(request.args.get("fecha", ""), "%Y-%m-%d").date()
    except ValueError:
        return jsonify({"horas": []})

    if fecha < date.today() or fecha > date.today() + timedelta(days=MAX_DAYS_AHEAD):
        return jsonify({"horas": []})
    if config.dias_trabajo and fecha.weekday() not in config.dias_trabajo:
        return jsonify({"horas": []})

    return jsonify({"horas": free_hours_for(fecha)})


@booking_bp.post("/reservar")
def crear_reserva():
    config = get_business_config()
    nombre = request.form.get("nombre", "").strip()
    telefono = request.form.get("telefono", "").strip()
    service = db.session.get(Service, int(request.form.get("service_id", 0) or 0))
    hora = request.form.get("hora", "").strip()
    try:
        fecha = datetime.strptime(request.form.get("fecha", ""), "%Y-%m-%d").date()
    except ValueError:
        fecha = None

    errors = []
    if not nombre:
        errors.append("Ingresa tu nombre.")
    if not telefono:
        errors.append("Ingresa tu teléfono.")
    if not service:
        errors.append("Elige un servicio.")
    if not fecha or fecha < date.today() or fecha > date.today() + timedelta(days=MAX_DAYS_AHEAD):
        errors.append("Elige una fecha válida.")
    elif hora not in business_hours_for_date(fecha, owner()):
        errors.append("Elige un horario válido.")
    elif not is_slot_available(fecha, hora):
        errors.append("Ese horario ya no está disponible, elige otro.")

    if errors:
        for error in errors:
            flash(error, "danger")
        return redirect(url_for("booking.reservar"))

    client = Client.query.filter_by(telefono=telefono).first()
    if not client:
        client = Client(nombre=nombre, telefono=telefono, notas="Cliente creado desde reserva web.")
        db.session.add(client)
        db.session.flush()
    elif nombre:
        client.nombre = nombre

    appointment = Appointment(
        client=client,
        service=service,
        fecha=fecha,
        hora_inicio=hora,
        estado="pendiente",
        notas="Reserva creada desde la página web, pendiente de confirmar.",
        precio_cobrado=service.precio,
    )
    db.session.add(appointment)
    db.session.commit()

    mensaje = (
        f"Hola {config.nombre_negocio}! Quiero confirmar mi hora:\n"
        f"Servicio: {service.nombre}\n"
        f"Fecha: {fecha.strftime('%d/%m/%Y')} a las {hora}\n"
        f"Nombre: {nombre}"
    )
    whatsapp_url = (
        f"https://wa.me/{config.whatsapp_numero}?text={quote(mensaje)}"
        if config.whatsapp_numero
        else None
    )

    return render_template(
        "reservar_confirmacion.html",
        config=config,
        whatsapp_url=whatsapp_url,
        service=service,
        fecha=fecha,
        hora=hora,
    )
