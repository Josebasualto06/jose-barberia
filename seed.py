import random
import sys
from datetime import date, datetime, timedelta

from werkzeug.security import generate_password_hash

from app import create_app
from models import (
    Appointment,
    BusinessConfig,
    Client,
    Service,
    User,
    business_hours_for_date,
    db,
    default_user_config,
    refresh_client_stats,
)


SERVICES = [
    ("Corte clásico", 8000, 60),
    ("Corte + degradado", 10000, 60),
    ("Arreglo de barba", 6000, 60),
    ("Corte + barba (combo)", 14000, 60),
    ("Diseño / perfilado", 7000, 60),
]

CLIENTS = [
    ("Matías Rojas", "+569 9123 4567", "Prefiere degradado medio."),
    ("Vicente Morales", "+569 8456 1234", "Le gusta reservar los viernes."),
    ("Benjamín Silva", "+569 7765 4321", "Corte clásico, sin mucho volumen."),
    ("Joaquín Herrera", "+569 6345 7890", "Pedir confirmación por WhatsApp."),
    ("Tomás Araya", "+569 9988 1122", "Cliente de combo corte + barba."),
    ("Diego Contreras", "+569 8877 6655", "Suele venir después de clases."),
    ("Nicolás Fuentes", "+569 7654 3210", "Degradado alto."),
    ("Sebastián Pizarro", "+569 6123 9876", "Amigo, a veces descuento."),
    ("Ignacio Castro", "+569 7001 2233", "Barba sensible."),
    ("Felipe Valdés", "+569 6555 7788", "Quiere acabado natural."),
    ("Cristóbal Vega", "+569 9444 5566", "Le gustan diseños simples."),
    ("Álvaro Muñoz", "+569 8111 2233", "Reservas de fin de semana."),
    ("Gabriel Soto", "+569 7333 4455", "Cliente frecuente."),
    ("Martín Núñez", "+569 9222 3344", "Corte rápido, poco gel."),
    ("Pablo Medina", "+569 8666 9900", "Prefiere horario 16:00."),
]


def weighted_random_day(start, end):
    days = [start + timedelta(days=offset) for offset in range((end - start).days + 1)]
    weights = []
    for day in days:
        if day.weekday() == 4:
            weights.append(2.1)
        elif day.weekday() == 5:
            weights.append(2.5)
        elif day.weekday() == 6:
            weights.append(2.0)
        else:
            weights.append(1.0)
    return random.choices(days, weights=weights, k=1)[0]


def weighted_random_hour(hours):
    weights = []
    for hour in hours:
        hour_number = int(hour.split(":")[0])
        weights.append(2.7 if 15 <= hour_number <= 18 else 1.0)
    return random.choices(hours, weights=weights, k=1)[0]


def seed():
    """Carga datos de DEMOSTRACIÓN. Borra toda la base de datos existente."""
    random.seed(2026)
    app = create_app()
    with app.app_context():
        if User.query.first() is not None and "--force" not in sys.argv:
            print(
                "Ya existe una cuenta/datos en esta instalación.\n"
                "Este script es solo para demos y BORRA todo lo existente.\n"
                "Si de verdad quieres reiniciar con datos de ejemplo, ejecuta:\n"
                "    python seed.py --force"
            )
            return

        db.drop_all()
        db.create_all()

        user = User(
            nombre="José Basualto",
            username="jose",
            password_hash=generate_password_hash("jose123"),
            config_json=default_user_config(),
        )
        db.session.add(user)
        db.session.add(
            BusinessConfig(
                horario_inicio="14:00",
                horario_fin="20:00",
                dias_trabajo=[0, 1, 2, 3, 4, 5, 6],
                nombre_negocio="JB Barbería",
                ciudad="Casablanca, Chile",
                moneda="CLP",
            )
        )

        services = [
            Service(nombre=name, precio=price, duracion_min=duration)
            for name, price, duration in SERVICES
        ]
        db.session.add_all(services)
        db.session.flush()

        clients = []
        for index, (name, phone, notes) in enumerate(CLIENTS):
            client = Client(
                nombre=name,
                telefono=phone,
                notas=notes,
                favorito=index in {0, 4, 12},
                fecha_registro=datetime.now() - timedelta(days=random.randint(35, 120)),
            )
            clients.append(client)
        db.session.add_all(clients)
        db.session.flush()

        used_slots = set()
        start = date.today() - timedelta(days=90)
        end = date.today() - timedelta(days=1)

        while len(used_slots) < 120:
            appointment_day = weighted_random_day(start, end)
            hours = business_hours_for_date(appointment_day, user)
            appointment_hour = weighted_random_hour(hours)
            slot = (appointment_day, appointment_hour)
            if slot in used_slots:
                continue
            used_slots.add(slot)

            service = random.choices(
                services,
                weights=[1.1, 2.4, 0.8, 1.8, 0.5],
                k=1,
            )[0]
            status = random.choices(
                ["completada", "no-show", "cancelada"],
                weights=[0.85, 0.10, 0.05],
                k=1,
            )[0]
            price_adjustment = random.choice([0, 0, 0, -1000, 1000, -2000])
            db.session.add(
                Appointment(
                    client=random.choice(clients),
                    service=service,
                    fecha=appointment_day,
                    hora_inicio=appointment_hour,
                    estado=status,
                    notas=random.choice(
                        [
                            "",
                            "Quiere degradado alto.",
                            "Confirmar por WhatsApp.",
                            "Prefiere acabado natural.",
                            "Trae referencia de corte.",
                        ]
                    ),
                    precio_cobrado=max(service.precio + price_adjustment, 0),
                )
            )

        today = date.today()
        today_hours = business_hours_for_date(today, user)[:4]
        for idx, hour in enumerate(today_hours):
            service = services[idx % len(services)]
            db.session.add(
                Appointment(
                    client=clients[idx],
                    service=service,
                    fecha=today,
                    hora_inicio=hour,
                    estado="pendiente",
                    notas="Cita demo para la vista de hoy.",
                    precio_cobrado=service.precio,
                )
            )

        db.session.flush()
        for client in clients:
            refresh_client_stats(client)
        db.session.commit()
        print("Seed listo: usuario jose / jose123")


if __name__ == "__main__":
    seed()
