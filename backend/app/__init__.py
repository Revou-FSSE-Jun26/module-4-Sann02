import os
import subprocess
from pathlib import Path

from flask import Flask
from sqlalchemy import text

from app.config import Config
from app.errors import register_error_handlers
from app.extensions import cors, db, jwt, migrate


def create_app(config_object=None) -> Flask:
    app = Flask(__name__)
    config_object = config_object or Config
    if hasattr(config_object, "validate"):
        config_object.validate()
    app.config.from_object(config_object)

    db.init_app(app)
    migrate.init_app(app, db)
    jwt.init_app(app)
    cors.init_app(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}})

    from app import models  # noqa: F401  (register models for migrations)
    from app.blueprints import register_blueprints

    register_blueprints(app)
    register_error_handlers(app)

    @app.get("/api/health")
    def health():
        return {"data": {"status": "ok"}}, 200

    @app.get("/api/health/ready")
    def health_ready():
        try:
            db.session.execute(text("SELECT 1"))
        except Exception:
            db.session.rollback()
            return {"error": "Database unavailable"}, 503
        return {"data": {"status": "ready"}}, 200

    @app.get("/api/version")
    def version():
        return {"data": {"commit": _commit_sha()}}, 200

    return app


def _commit_sha() -> str:
    """Deployed commit: APP_COMMIT_SHA env var, else git, else 'unknown'."""
    sha = os.environ.get("APP_COMMIT_SHA", "").strip()
    if sha:
        return sha
    try:
        out = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"],
            cwd=Path(__file__).resolve().parent,
            capture_output=True, text=True, timeout=2, check=True,
        )
        return out.stdout.strip() or "unknown"
    except (OSError, subprocess.SubprocessError):
        return "unknown"
