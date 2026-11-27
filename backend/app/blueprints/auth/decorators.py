import uuid
from functools import wraps

from flask import g
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request

from app.exceptions import InvalidCredentialsError
from app.extensions import db
from app.models import User


def token_required(view):
    """Verify the JWT, load the user into g.current_user, else respond 401."""

    @wraps(view)
    def wrapper(*args, **kwargs):
        verify_jwt_in_request()
        user = db.session.get(User, uuid.UUID(get_jwt_identity()))
        if user is None or user.deleted_at is not None:
            raise InvalidCredentialsError("Unauthorized")
        g.current_user = user
        return view(*args, **kwargs)

    return wrapper
