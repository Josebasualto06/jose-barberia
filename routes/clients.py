from pathlib import Path
from uuid import uuid4

from flask import (
    Blueprint,
    current_app,
    flash,
    redirect,
    render_template,
    request,
    url_for,
)
from werkzeug.utils import secure_filename

from models import Appointment, Client, db, refresh_client_stats
from routes.auth import login_required


clients_bp = Blueprint("clients", __name__)
ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}


def save_photo(file_storage):
    if not file_storage or not file_storage.filename:
        return None

    filename = secure_filename(file_storage.filename)
    extension = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if extension not in ALLOWED_EXTENSIONS:
        flash("La foto debe ser PNG, JPG, JPEG o WEBP.", "warning")
        return None

    stored_name = f"clientes/{uuid4().hex}.{extension}"
    destination = Path(current_app.config["UPLOAD_FOLDER"]) / stored_name
    destination.parent.mkdir(parents=True, exist_ok=True)
    file_storage.save(destination)
    return stored_name.replace("\\", "/")


@clients_bp.route("/clientes")
@login_required
def clients():
    query_text = request.args.get("q", "").strip()
    query = Client.query
    if query_text:
        like_text = f"%{query_text}%"
        query = query.filter(
            db.or_(Client.nombre.ilike(like_text), Client.telefono.ilike(like_text))
        )

    clients_list = query.order_by(Client.favorito.desc(), Client.nombre.asc()).all()
    return render_template("clients.html", clients=clients_list, q=query_text)


@clients_bp.post("/clientes/crear")
@login_required
def create_client():
    nombre = request.form.get("nombre", "").strip()
    if not nombre:
        flash("El nombre del cliente es obligatorio.", "danger")
        return redirect(url_for("clients.clients"))

    client = Client(
        nombre=nombre,
        telefono=request.form.get("telefono", "").strip(),
        notas=request.form.get("notas", "").strip(),
        favorito=request.form.get("favorito") == "on",
        foto_path=save_photo(request.files.get("foto")),
    )
    db.session.add(client)
    db.session.commit()
    flash("Cliente creado.", "success")
    return redirect(url_for("clients.client_detail", client_id=client.id))


@clients_bp.route("/clientes/<int:client_id>")
@login_required
def client_detail(client_id):
    client = db.session.get(Client, client_id)
    if not client:
        flash("Cliente no encontrado.", "danger")
        return redirect(url_for("clients.clients"))

    refresh_client_stats(client)
    db.session.commit()
    history = (
        Appointment.query.filter_by(client_id=client.id)
        .order_by(Appointment.fecha.desc(), Appointment.hora_inicio.desc())
        .all()
    )
    return render_template("client_detail.html", client=client, history=history)


@clients_bp.post("/clientes/<int:client_id>/actualizar")
@login_required
def update_client(client_id):
    client = db.session.get(Client, client_id)
    if not client:
        flash("Cliente no encontrado.", "danger")
        return redirect(url_for("clients.clients"))

    nombre = request.form.get("nombre", "").strip()
    if not nombre:
        flash("El nombre no puede quedar vacío.", "danger")
        return redirect(url_for("clients.client_detail", client_id=client.id))

    photo_path = save_photo(request.files.get("foto"))
    client.nombre = nombre
    client.telefono = request.form.get("telefono", "").strip()
    client.notas = request.form.get("notas", "").strip()
    client.favorito = request.form.get("favorito") == "on"
    if photo_path:
        client.foto_path = photo_path
    db.session.commit()
    flash("Cliente actualizado.", "success")
    return redirect(url_for("clients.client_detail", client_id=client.id))


@clients_bp.post("/clientes/<int:client_id>/favorito")
@login_required
def toggle_favorite(client_id):
    client = db.session.get(Client, client_id)
    if not client:
        flash("Cliente no encontrado.", "danger")
        return redirect(url_for("clients.clients"))

    client.favorito = not client.favorito
    db.session.commit()
    flash("Favorito actualizado.", "success")
    return redirect(request.referrer or url_for("clients.clients"))


@clients_bp.post("/clientes/<int:client_id>/eliminar")
@login_required
def delete_client(client_id):
    client = db.session.get(Client, client_id)
    if not client:
        flash("Cliente no encontrado.", "danger")
        return redirect(url_for("clients.clients"))

    db.session.delete(client)
    db.session.commit()
    flash("Cliente eliminado junto con su historial.", "info")
    return redirect(url_for("clients.clients"))

