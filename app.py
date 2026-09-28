from pathlib import Path

from flask import Flask, redirect, send_from_directory, session, url_for
from sqlalchemy import inspect, text

from config import Config
from models import BusinessConfig, User, db, get_business_config, whatsapp_link


def _ensure_business_config_columns():
    """Instalaciones creadas antes de agregar whatsapp/instagram no tienen estas columnas."""
    inspector = inspect(db.engine)
    if "business_config" not in inspector.get_table_names():
        return

    existing = {column["name"] for column in inspector.get_columns("business_config")}
    statements = []
    if "whatsapp_numero" not in existing:
        statements.append("ALTER TABLE business_config ADD COLUMN whatsapp_numero VARCHAR(30) DEFAULT ''")
    if "instagram_usuario" not in existing:
        statements.append("ALTER TABLE business_config ADD COLUMN instagram_usuario VARCHAR(60) DEFAULT ''")

    if statements:
        with db.engine.begin() as connection:
            for statement in statements:
                connection.execute(text(statement))


def create_app(config_class=Config):
    app = Flask(__name__)
    app.config.from_object(config_class)

    Path(app.instance_path).mkdir(parents=True, exist_ok=True)
    Path(app.config["UPLOAD_FOLDER"]).mkdir(parents=True, exist_ok=True)
    Path(app.config["EXPORT_FOLDER"]).mkdir(parents=True, exist_ok=True)

    db.init_app(app)
    app.jinja_env.globals["whatsapp_link"] = whatsapp_link

    from routes.admin import admin_bp
    from routes.agenda import agenda_bp
    from routes.auth import auth_bp
    from routes.booking import booking_bp
    from routes.clients import clients_bp
    from routes.exports import exports_bp
    from routes.ml import ml_bp
    from routes.stats import stats_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(agenda_bp)
    app.register_blueprint(clients_bp)
    app.register_blueprint(stats_bp)
    app.register_blueprint(ml_bp)
    app.register_blueprint(exports_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(booking_bp)

    @app.context_processor
    def inject_layout_context():
        current_user = None
        if session.get("user_id"):
            current_user = db.session.get(User, session["user_id"])
        return {
            "current_user": current_user,
            "business_config": BusinessConfig.query.first(),
        }

    @app.route("/")
    def index():
        if session.get("user_id"):
            return redirect(url_for("agenda.hoy"))
        return redirect(url_for("auth.login"))

    @app.route("/uploads/<path:filename>")
    def uploaded_file(filename):
        return send_from_directory(app.config["UPLOAD_FOLDER"], filename)

        

    with app.app_context():
        db.create_all()
        _ensure_business_config_columns()
        get_business_config()

    return app


if __name__ == "__main__":
    app = create_app()
    if app.config["DEBUG"]:
        app.run(debug=True, use_reloader=False, host="127.0.0.1", port=5000)
    else:
        from waitress import serve

        print("JB Barbería corriendo en http://127.0.0.1:5000 (Ctrl+C para detener)")
        serve(app, host="127.0.0.1", port=5000)
