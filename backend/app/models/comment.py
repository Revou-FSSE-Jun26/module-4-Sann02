from app.extensions import db
from app.models.base import BaseModel


class Comment(BaseModel):
    __tablename__ = "comments"

    content = db.Column(db.Text, nullable=False)
    card_id = db.Column(db.Uuid, db.ForeignKey("cards.id"), nullable=False, index=True)
    author_id = db.Column(db.Uuid, db.ForeignKey("users.id"), nullable=False)

    card = db.relationship("Card", backref=db.backref("comments", lazy="select"), lazy="select")
    author = db.relationship("User", backref=db.backref("comments", lazy="select"), lazy="joined")
