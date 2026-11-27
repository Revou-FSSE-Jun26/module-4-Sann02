from app.extensions import db
from app.models.base import BaseModel


class Board(BaseModel):
    __tablename__ = "boards"

    name = db.Column(db.String(255), nullable=False)
    owner_id = db.Column(db.Uuid, db.ForeignKey("users.id"), nullable=False, index=True)

    owner = db.relationship("User", backref=db.backref("boards", lazy="select"), lazy="select")
