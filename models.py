import re
from datetime import date, datetime, time, timedelta
from urllib.parse import quote

from flask_sqlalchemy import SQLAlchemy


db = SQLAlchemy()


def whatsapp_link(phone, message):
    """Genera un link wa.me para que el dueño le escriba manualmente al cliente."""
    digits = re.sub(r"\D", "", phone or "")
    if not digits:
        return None
    return f"https://wa.me/{digits}?text={quote(message)}"

WEEKDAY_NAMES = [
    "Lunes",
    "Martes",
    "Miércoles",
    "Jueves",
    "Viernes",
    "Sábado",
    "Domingo",
]

STATUS_CHOICES = ["pendiente", "completada", "cancelada", "no-show"]


def default_user_config():
    """Configuracion personal editable de Jose."""
    return {
        "horarios": {
            "weekday": {"inicio": "14:00", "fin": "20:00"},
            "weekend": {"inicio": "10:00", "fin": "18:00"},
        },
        "nombre_negocio": "JB Barbería",
        "precio_default": 10000,
    }


def parse_time(value):
    hour, minute = value.split(":")
    return time(int(hour), int(minute))


def generate_time_slots(start_value, end_value, step_minutes=60):
    start = parse_time(start_value)
    end = parse_time(end_value)
    cursor = datetime.combine(date.today(), start)
    limit = datetime.combine(date.today(), end)
    slots = []
    while cursor < limit:
        slots.append(cursor.strftime("%H:%M"))
        cursor += timedelta(minutes=step_minutes)
    return slots


def business_hours_for_date(target_date, user=None):
    config = default_user_config()
    if user and user.config_json:
        config.update(user.config_json)

    day_key = "weekday" if target_date.weekday() < 5 else "weekend"
    schedule = config.get("horarios", {}).get(day_key, default_user_config()["horarios"][day_key])
    return generate_time_slots(schedule.get("inicio", "14:00"), schedule.get("fin", "20:00"))


def refresh_client_stats(client):
    completed = [
        appointment
        for appointment in client.appointments
        if appointment.estado == "completada"
    ]
    client.total_visitas = len(completed)
    client.ultima_visita = max((appointment.fecha for appointment in completed), default=None)


class User(db.Model):
    __tablename__ = "user"

    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(120), nullable=False)
    username = db.Column(db.String(50), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    config_json = db.Column(db.JSON, nullable=False, default=default_user_config)


class Service(db.Model):
    __tablename__ = "services"

    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(120), nullable=False)
    precio = db.Column(db.Integer, nullable=False)
    duracion_min = db.Column(db.Integer, nullable=False, default=60)
    activo = db.Column(db.Boolean, default=True, nullable=False)

    appointments = db.relationship("Appointment", back_populates="service", lazy=True)


class Client(db.Model):
    __tablename__ = "clients"

    id = db.Column(db.Integer, primary_key=True)
    nombre = db.Column(db.String(120), nullable=False, index=True)
    telefono = db.Column(db.String(30), nullable=True, index=True)
    notas = db.Column(db.Text, nullable=True)
    foto_path = db.Column(db.String(255), nullable=True)
    favorito = db.Column(db.Boolean, default=False, nullable=False)
    fecha_registro = db.Column(db.DateTime, default=datetime.now, nullable=False)
    ultima_visita = db.Column(db.Date, nullable=True)
    total_visitas = db.Column(db.Integer, default=0, nullable=False)

    appointments = db.relationship(
        "Appointment",
        back_populates="client",
        cascade="all, delete-orphan",
        lazy=True,
    )

    @property
    def etiqueta(self):
        if self.total_visitas <= 1:
            return "Nuevo"
        if self.total_visitas <= 5:
            return "Regular"
        return "Frecuente"

    @property
    def gasto_total(self):
        return sum(
            appointment.ingreso
            for appointment in self.appointments
            if appointment.estado == "completada"
        )


class Appointment(db.Model):
    __tablename__ = "appointments"

    id = db.Column(db.Integer, primary_key=True)
    client_id = db.Column(db.Integer, db.ForeignKey("clients.id"), nullable=False)
    service_id = db.Column(db.Integer, db.ForeignKey("services.id"), nullable=False)
    fecha = db.Column(db.Date, nullable=False, index=True)
    hora_inicio = db.Column(db.String(5), nullable=False, index=True)
    estado = db.Column(db.String(20), nullable=False, default="pendiente", index=True)
    notas = db.Column(db.Text, nullable=True)
    precio_cobrado = db.Column(db.Integer, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.now, nullable=False)

    client = db.relationship("Client", back_populates="appointments")
    service = db.relationship("Service", back_populates="appointments")

    @property
    def ingreso(self):
        if self.estado != "completada":
            return 0
        if self.precio_cobrado is not None:
            return self.precio_cobrado
        return self.service.precio if self.service else 0

    @property
    def precio_mostrado(self):
        if self.precio_cobrado is not None:
            return self.precio_cobrado
        return self.service.precio if self.service else 0


def is_slot_available(fecha, hora_inicio, appointment_id=None):
    query = Appointment.query.filter(
        Appointment.fecha == fecha,
        Appointment.hora_inicio == hora_inicio,
        Appointment.estado != "cancelada",
    )
    if appointment_id:
        query = query.filter(Appointment.id != appointment_id)
    return query.first() is None


class BusinessConfig(db.Model):
    __tablename__ = "business_config"

    id = db.Column(db.Integer, primary_key=True)
    horario_inicio = db.Column(db.String(5), default="14:00", nullable=False)
    horario_fin = db.Column(db.String(5), default="20:00", nullable=False)
    dias_trabajo = db.Column(db.JSON, default=lambda: [0, 1, 2, 3, 4, 5, 6])
    nombre_negocio = db.Column(db.String(120), default="JB Barbería", nullable=False)
    ciudad = db.Column(db.String(120), default="Casablanca, Chile", nullable=False)
    moneda = db.Column(db.String(10), default="CLP", nullable=False)
    whatsapp_numero = db.Column(db.String(30), default="", nullable=False)
    instagram_usuario = db.Column(db.String(60), default="", nullable=False)


def get_business_config():
    config = BusinessConfig.query.first()
    if not config:
        config = BusinessConfig()
        db.session.add(config)
        db.session.commit()
    return config
