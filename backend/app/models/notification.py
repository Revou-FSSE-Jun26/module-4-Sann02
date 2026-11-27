from app.extensions import db
from app.models.base import BaseModel


class Notification(BaseModel):
    __tablename__ = "notifications"

    message = db.Column(db.String(500), nullable=False)
    is_read = db.Column(db.Boolean, nullable=False, default=False)
    user_id = db.Column(db.Uuid, db.ForeignKey("users.id"), nullable=False, index=True)
    card_id = db.Column(db.Uuid, db.ForeignKey("cards.id"), nullable=True)

    user = db.relationship("User", backref=db.backref("notifications", lazy="select"), lazy="select")
