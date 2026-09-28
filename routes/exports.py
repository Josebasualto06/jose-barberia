import calendar
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
from flask import Blueprint, current_app, flash, redirect, request, send_file, url_for

from models import Appointment, Client
from routes.auth import login_required


exports_bp = Blueprint("exports", __name__)


def export_path(filename):
    folder = Path(current_app.config["EXPORT_FOLDER"])
    folder.mkdir(parents=True, exist_ok=True)
    return folder / filename


def month_range():
    today = date.today()
    year = int(request.args.get("year", today.year))
    month = int(request.args.get("month", today.month))
    start = date(year, month, 1)
    end = date(year, month, calendar.monthrange(year, month)[1])
    return year, month, start, end


@exports_bp.route("/exports/citas-mes.csv")
@login_required
def export_month_appointments():
    year, month, start, end = month_range()
    appointments = (
        Appointment.query.filter(Appointment.fecha.between(start, end))
        .order_by(Appointment.fecha.asc(), Appointment.hora_inicio.asc())
        .all()
    )
    rows = [
        {
            "id": appointment.id,
            "fecha": appointment.fecha.isoformat(),
            "hora_inicio": appointment.hora_inicio,
            "cliente": appointment.client.nombre if appointment.client else "",
            "telefono": appointment.client.telefono if appointment.client else "",
            "servicio": appointment.service.nombre if appointment.service else "",
            "estado": appointment.estado,
            "precio_cobrado": appointment.precio_mostrado,
            "notas": appointment.notas or "",
        }
        for appointment in appointments
    ]
    path = export_path(f"citas_{year}_{month:02d}.csv")
    pd.DataFrame(rows).to_csv(path, index=False, encoding="utf-8-sig")
    return send_file(path, as_attachment=True, download_name=path.name)


@exports_bp.route("/exports/clientes.csv")
@login_required
def export_clients():
    rows = [
        {
            "id": client.id,
            "nombre": client.nombre,
            "telefono": client.telefono,
            "favorito": client.favorito,
            "fecha_registro": client.fecha_registro.isoformat(),
            "ultima_visita": client.ultima_visita.isoformat() if client.ultima_visita else "",
            "total_visitas": client.total_visitas,
            "etiqueta": client.etiqueta,
            "gasto_total": client.gasto_total,
            "notas": client.notas or "",
        }
        for client in Client.query.order_by(Client.nombre.asc()).all()
    ]
    path = export_path("clientes_historial.csv")
    pd.DataFrame(rows).to_csv(path, index=False, encoding="utf-8-sig")
    return send_file(path, as_attachment=True, download_name=path.name)


@exports_bp.route("/exports/reporte-mensual.pdf")
@login_required
def export_monthly_report():
    try:
        import matplotlib

        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    except Exception:
        flash("Instala matplotlib y reportlab para generar PDF.", "danger")
        return redirect(url_for("stats.dashboard"))

    year, month, start, end = month_range()
    appointments = Appointment.query.filter(Appointment.fecha.between(start, end)).all()
    completed = [appointment for appointment in appointments if appointment.estado == "completada"]
    income = sum(appointment.ingreso for appointment in completed)
    no_show = len([appointment for appointment in appointments if appointment.estado == "no-show"])

    daily_income = {}
    cursor = start
    while cursor <= end:
        daily_income[cursor] = 0
        cursor += timedelta(days=1)
    for appointment in completed:
        daily_income[appointment.fecha] += appointment.ingreso

    chart_path = export_path(f"reporte_{year}_{month:02d}_ingresos.png")
    plt.figure(figsize=(8, 3.2))
    plt.plot([day.day for day in daily_income.keys()], list(daily_income.values()), color="#2563eb", linewidth=2)
    plt.fill_between([day.day for day in daily_income.keys()], list(daily_income.values()), color="#93c5fd", alpha=0.35)
    plt.title("Ingresos diarios")
    plt.xlabel("Día")
    plt.ylabel("CLP")
    plt.tight_layout()
    plt.savefig(chart_path, dpi=150)
    plt.close()

    pdf_path = export_path(f"reporte_mensual_{year}_{month:02d}.pdf")
    styles = getSampleStyleSheet()
    doc = SimpleDocTemplate(str(pdf_path), pagesize=letter)
    story = [
        Paragraph(f"Reporte mensual JB Barbería - {month:02d}/{year}", styles["Title"]),
        Spacer(1, 12),
        Paragraph("Resumen operativo personal de José Basualto.", styles["BodyText"]),
        Spacer(1, 12),
        Table(
            [
                ["Métrica", "Valor"],
                ["Citas agendadas", len(appointments)],
                ["Cortes completados", len(completed)],
                ["Ingresos", f"${income:,.0f} CLP"],
                ["No-shows", no_show],
            ],
            hAlign="LEFT",
            style=[
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("PADDING", (0, 0), (-1, -1), 8),
            ],
        ),
        Spacer(1, 18),
        Image(str(chart_path), width=500, height=200),
    ]
    doc.build(story)
    return send_file(pdf_path, as_attachment=True, download_name=pdf_path.name)

