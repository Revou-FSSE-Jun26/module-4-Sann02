from app.extensions import db
from app.models.base import BaseModel


class Card(BaseModel):
    __tablename__ = "cards"

    title = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text)
    order = db.Column(db.Float, nullable=False)  # FLOAT order: insert between neighbours without renumbering
    label = db.Column(db.String(50))
    due_date = db.Column(db.Date)
    completed_at = db.Column(db.DateTime)
    column_id = db.Column(db.Uuid, db.ForeignKey("board_columns.id"), nullable=False, index=True)
    creator_id = db.Column(db.Uuid, db.ForeignKey("users.id"), nullable=False)
    assignee_id = db.Column(db.Uuid, db.ForeignKey("users.id"), nullable=True, index=True)

    column = db.relationship(
        "BoardColumn",
        backref=db.backref("cards", lazy="select", order_by="Card.order"),
        lazy="joined",
    )
    creator = db.relationship("User", foreign_keys=[creator_id], lazy="select")
    assignee = db.relationship("User", foreign_keys=[assignee_id], lazy="select")
