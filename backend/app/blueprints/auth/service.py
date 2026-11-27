from flask import current_app
from flask_jwt_extended import create_access_token

from app.blueprints.notifications.service import notify
from app.blueprints.users.schema import UserSchema
from app.exceptions import ConflictError, InvalidCredentialsError
from app.extensions import db
from app.models import User


def register(data: dict) -> dict:
    email = data["email"].strip().lower()
    if User.query.filter_by(email=email).first():
        raise ConflictError("Email already registered")
    user = User(email=email, name=data["name"].strip())
    user.set_password(data["password"])
    db.session.add(user)
    db.session.flush()
    notify(user.id, "Welcome to RevoTask! Create your first board to get started.")
    db.session.commit()
    return UserSchema().dump(user)


def login(data: dict) -> dict:
    user = User.query.filter_by(email=data["email"].strip().lower()).first()
    if user is None or user.deleted_at is not None or not user.check_password(data["password"]):
        raise InvalidCredentialsError()
    token = create_access_token(identity=str(user.id))
    expires = int(current_app.config["JWT_ACCESS_TOKEN_EXPIRES"].total_seconds())
    return {"token": token, "token_type": "Bearer", "expires_in": expires, "user": UserSchema().dump(user)}
