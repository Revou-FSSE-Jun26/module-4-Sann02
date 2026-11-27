from flask import Blueprint, request

from app.blueprints.auth import service
from app.blueprints.auth.schema import LoginSchema, RegisterSchema

auth_bp = Blueprint("auth", __name__)


@auth_bp.post("/api/auth/register")
def register():
    data = RegisterSchema().load(request.get_json(silent=True) or {})
    return {"data": service.register(data)}, 201


@auth_bp.post("/api/auth/login")
def login():
    data = LoginSchema().load(request.get_json(silent=True) or {})
    return {"data": service.login(data)}, 200
