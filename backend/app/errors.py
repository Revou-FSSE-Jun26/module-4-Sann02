"""Global error handlers. Every failure is { "error": ... } JSON, never a traceback."""
import json
import logging

from flask import g, jsonify, request
from marshmallow import ValidationError
from werkzeug.exceptions import HTTPException

from app.exceptions import AppException
from app.extensions import jwt

logger = logging.getLogger("revotask")


def _log(error: Exception, status: int) -> None:
    logger.error(json.dumps({
        "level": "ERROR",
        "endpoint": f"{request.method} {request.path}",
        "error_type": type(error).__name__,
        "status": status,
        "user_id": str(getattr(getattr(g, "current_user", None), "id", "")) or None,
    }))


def register_error_handlers(app) -> None:
    @app.errorhandler(AppException)
    def handle_app_exception(err):
        _log(err, err.status_code)
        return jsonify({"error": err.message}), err.status_code

    @app.errorhandler(ValidationError)
    def handle_validation(err):
        return jsonify({"error": err.normalized_messages()}), 400

    @app.errorhandler(HTTPException)
    def handle_http(err):
        return jsonify({"error": err.description}), err.code

    @app.errorhandler(Exception)
    def handle_unexpected(err):
        _log(err, 500)
        return jsonify({"error": "Internal server error"}), 500

    @jwt.unauthorized_loader
    def missing_token(reason):
        return jsonify({"error": "Unauthorized"}), 401

    @jwt.invalid_token_loader
    def bad_token(reason):
        return jsonify({"error": "Unauthorized"}), 401

    @jwt.expired_token_loader
    def expired_token(header, payload):
        return jsonify({"error": "Session expired"}), 401
