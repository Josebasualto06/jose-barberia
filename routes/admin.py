import zipfile
from datetime import datetime
from pathlib import Path

from flask import (
    Blueprint,
    current_app,
    flash,
    redirect,
    render_template,
    request,
    send_file,
    session,
    url_for,
)

from config import DB_PATH
from models import (
    BusinessConfig,
    Service,
    User,
    WEEKDAY_NAMES,
    db,
    default_user_config,
    get_business_config,
)
from routes.auth import login_required


admin_bp = Blueprint("admin", __name__)


def owner():
    return db.session.get(User, session["user_id"])


@admin_bp.route("/admin")
@login_required
def admin():
    user = owner()
    user_config = default_user_config()
    if user.config_json:
        user_config.update(user.config_json)

    return render_template(
        "admin.html",
        config=get_business_config(),
        user_config=user_config,
        services=Service.query.order_by(Service.activo.desc(), Service.nombre.asc()).all(),
        weekdays=list(enumerate(WEEKDAY_NAMES)),
    )


@admin_bp.post("/admin/config")
@login_required
def update_config():
    config = get_business_config()
    user = owner()
    horarios = {
        "weekday": {
            "inicio": request.form.get("weekday_inicio", "14:00"),
            "fin": request.form.get("weekday_fin", "20:00"),
        },
        "weekend": {
            "inicio": request.form.get("weekend_inicio", "10:00"),
            "fin": request.form.get("weekend_fin", "18:00"),
        },
    }
    dias_trabajo = [int(day) for day in request.form.getlist("dias_trabajo")]

    config.nombre_negocio = request.form.get("nombre_negocio", "JB Barbería").strip()
    config.ciudad = request.form.get("ciudad", "Casablanca, Chile").strip()
    config.moneda = request.form.get("moneda", "CLP").strip() or "CLP"
    config.horario_inicio = horarios["weekday"]["inicio"]
    config.horario_fin = horarios["weekday"]["fin"]
    config.dias_trabajo = dias_trabajo or [0, 1, 2, 3, 4, 5, 6]
    config.whatsapp_numero = (
        request.form.get("whatsapp_numero", "").strip().replace(" ", "").replace("+", "")
    )
    config.instagram_usuario = request.form.get("instagram_usuario", "").strip().lstrip("@")

    base_config = user.config_json or default_user_config()
    base_config["horarios"] = horarios
    base_config["nombre_negocio"] = config.nombre_negocio
    user.config_json = base_config
    db.session.commit()
    flash("Configuración actualizada.", "success")
    return redirect(url_for("admin.admin"))


@admin_bp.post("/admin/servicios")
@login_required
def create_service():
    nombre = request.form.get("nombre", "").strip()
    try:
        precio = int(request.form.get("precio", 0))
        duracion = int(request.form.get("duracion_min", 60))
    except ValueError:
        flash("Precio y duración deben ser números.", "danger")
        return redirect(url_for("admin.admin"))

    if not nombre:
        flash("El servicio necesita un nombre.", "danger")
        return redirect(url_for("admin.admin"))

    db.session.add(Service(nombre=nombre, precio=max(precio, 0), duracion_min=max(duracion, 15)))
    db.session.commit()
    flash("Servicio creado.", "success")
    return redirect(url_for("admin.admin"))


@admin_bp.post("/admin/servicios/<int:service_id>/actualizar")
@login_required
def update_service(service_id):
    service = db.session.get(Service, service_id)
    if not service:
        flash("Servicio no encontrado.", "danger")
        return redirect(url_for("admin.admin"))

    try:
        service.precio = max(int(request.form.get("precio", service.precio)), 0)
        service.duracion_min = max(int(request.form.get("duracion_min", service.duracion_min)), 15)
    except ValueError:
        flash("Precio y duración deben ser números.", "danger")
        return redirect(url_for("admin.admin"))

    service.nombre = request.form.get("nombre", service.nombre).strip() or service.nombre
    service.activo = request.form.get("activo") == "on"
    db.session.commit()
    flash("Servicio actualizado.", "success")
    return redirect(url_for("admin.admin"))


@admin_bp.post("/admin/servicios/<int:service_id>/toggle")
@login_required
def toggle_service(service_id):
    service = db.session.get(Service, service_id)
    if not service:
        flash("Servicio no encontrado.", "danger")
        return redirect(url_for("admin.admin"))

    service.activo = not service.activo
    db.session.commit()
    flash("Estado del servicio actualizado.", "success")
    return redirect(url_for("admin.admin"))


@admin_bp.post("/admin/servicios/<int:service_id>/eliminar")
@login_required
def delete_service(service_id):
    service = db.session.get(Service, service_id)
    if not service:
        flash("Servicio no encontrado.", "danger")
        return redirect(url_for("admin.admin"))

    if service.appointments:
        service.activo = False
        flash("El servicio tiene citas históricas; se dejó inactivo.", "warning")
    else:
        db.session.delete(service)
        flash("Servicio eliminado.", "info")
    db.session.commit()
    return redirect(url_for("admin.admin"))


@admin_bp.route("/admin/backup")
@login_required
def download_backup():
    """Genera un .zip con la base de datos y las fotos de clientes para respaldo local."""
    db.session.commit()

    backups_dir = Path(current_app.root_path) / "backups"
    backups_dir.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    zip_path = backups_dir / f"backup_{timestamp}.zip"

    upload_folder = Path(current_app.config["UPLOAD_FOLDER"])
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as archive:
        if DB_PATH.exists():
            archive.write(DB_PATH, arcname="jose_barberia.db")
        if upload_folder.exists():
            for file_path in upload_folder.rglob("*"):
                if file_path.is_file():
                    archive.write(file_path, arcname=Path("uploads") / file_path.relative_to(upload_folder))

    return send_file(zip_path, as_attachment=True, download_name=zip_path.name)

