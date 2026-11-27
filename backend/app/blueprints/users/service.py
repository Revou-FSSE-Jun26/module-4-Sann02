from app.blueprints.users.schema import UserSchema
from app.exceptions import ConflictError
from app.extensions import db
from app.models import User


def get_profile(user: User) -> dict:
    return UserSchema().dump(user)


def update_profile(user: User, data: dict) -> dict:
    if "email" in data:
        email = data["email"].strip().lower()
        taken = User.query.filter(User.email == email, User.id != user.id).first()
        if taken:
            raise ConflictError("Email already in use")
        user.email = email
    if "name" in data:
        user.name = data["name"].strip()
    db.session.commit()
    return UserSchema().dump(user)
