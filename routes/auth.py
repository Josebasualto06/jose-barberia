from functools import wraps

from flask import Blueprint, flash, redirect, render_template, request, session, url_for
from werkzeug.security import check_password_hash, generate_password_hash

from models import BusinessConfig, User, db, default_user_config, get_business_config


auth_bp = Blueprint("auth", __name__)


def login_required(view_func):
    @wraps(view_func)
    def wrapped_view(**kwargs):
        if not session.get("user_id"):
            flash("Inicia sesión para continuar.", "warning")
            return redirect(url_for("auth.login"))
        return view_func(**kwargs)

    return wrapped_view


@auth_bp.route("/login", methods=["GET", "POST"])
def login():
    if session.get("user_id"):
        return redirect(url_for("agenda.hoy"))

    if User.query.first() is None:
        return redirect(url_for("auth.setup"))

    if request.method == "POST":
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        user = User.query.filter_by(username=username).first()

        if user and check_password_hash(user.password_hash, password):
            session.clear()
            session["user_id"] = user.id
            session["username"] = user.username
            flash(f"Bienvenido, {user.nombre}.", "success")
            return redirect(url_for("agenda.hoy"))

        flash("Usuario o contraseña incorrectos.", "danger")

    return render_template("login.html")


@auth_bp.route("/setup", methods=["GET", "POST"])
def setup():
    """Asistente de primer arranque: crea el único usuario dueño del negocio."""
    if User.query.first() is not None:
        return redirect(url_for("auth.login"))

    if request.method == "POST":
        nombre = request.form.get("nombre", "").strip()
        username = request.form.get("username", "").strip().lower()
        password = request.form.get("password", "")
        password_confirm = request.form.get("password_confirm", "")
        nombre_negocio = request.form.get("nombre_negocio", "").strip()
        ciudad = request.form.get("ciudad", "").strip()

        errors = []
        if not nombre or not username or not nombre_negocio:
            errors.append("Completa tu nombre, usuario y nombre del negocio.")
        if len(password) < 6:
            errors.append("La contraseña debe tener al menos 6 caracteres.")
        if password != password_confirm:
            errors.append("Las contraseñas no coinciden.")

        if errors:
            for error in errors:
                flash(error, "danger")
            return render_template("setup.html")

        user = User(
            nombre=nombre,
            username=username,
            password_hash=generate_password_hash(password),
            config_json=default_user_config(),
        )
        db.session.add(user)

        config = get_business_config()
        config.nombre_negocio = nombre_negocio or "Mi Barbería"
        config.ciudad = ciudad or config.ciudad
        db.session.add(config)
        db.session.commit()

        session.clear()
        session["user_id"] = user.id
        session["username"] = user.username
        flash(f"Cuenta creada. Bienvenido, {user.nombre}.", "success")
        return redirect(url_for("admin.admin"))

    return render_template("setup.html")


@auth_bp.route("/logout")
def logout():
    session.clear()
    flash("Sesión cerrada correctamente.", "info")
    return redirect(url_for("auth.login"))

