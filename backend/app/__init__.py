from flask import Flask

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

    return app
