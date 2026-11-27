from flask import Blueprint, g, request

from app.blueprints.auth.decorators import token_required
from app.blueprints.users import service
from app.blueprints.users.schema import UserUpdateSchema

users_bp = Blueprint("users", __name__)


@users_bp.get("/api/users/me")
@token_required
def get_me():
    return {"data": service.get_profile(g.current_user)}, 200


@users_bp.patch("/api/users/me")
@token_required
def update_me():
    data = UserUpdateSchema().load(request.get_json(silent=True) or {})
    return {"data": service.update_profile(g.current_user, data)}, 200
