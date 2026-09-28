import os
import secrets
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent
INSTANCE_DIR = BASE_DIR / "instance"
DB_PATH = INSTANCE_DIR / "jose_barberia.db"
SECRET_KEY_PATH = INSTANCE_DIR / "secret.key"


def load_or_create_secret_key():
    """Cada instalación tiene su propia clave persistida en instance/, generada una sola vez."""
    env_key = os.environ.get("SECRET_KEY")
    if env_key:
        return env_key

    INSTANCE_DIR.mkdir(parents=True, exist_ok=True)
    if SECRET_KEY_PATH.exists():
        
        return SECRET_KEY_PATH.read_text(encoding="utf-8").strip()

    new_key = secrets.token_hex(32)
    SECRET_KEY_PATH.write_text(new_key, encoding="utf-8")
    return new_key


class Config:
    SECRET_KEY = load_or_create_secret_key()
    DEBUG = os.environ.get("FLASK_DEBUG", "0") == "1"
    SQLALCHEMY_DATABASE_URI = os.environ.get(
        "DATABASE_URL", f"sqlite:///{DB_PATH.as_posix()}"
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    UPLOAD_FOLDER = str(BASE_DIR / "uploads")
    EXPORT_FOLDER = str(BASE_DIR / "exports")
    MAX_CONTENT_LENGTH = 5 * 1024 * 1024
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"

