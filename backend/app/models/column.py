from app.extensions import db
from app.models.base import BaseModel


class BoardColumn(BaseModel):
    __tablename__ = "board_columns"

    name = db.Column(db.String(255), nullable=False)
    order = db.Column(db.Float, nullable=False)  # FLOAT order strategy
    board_id = db.Column(db.Uuid, db.ForeignKey("boards.id"), nullable=False, index=True)

    board = db.relationship(
        "Board",
        backref=db.backref("columns", lazy="select", order_by="BoardColumn.order"),
        lazy="select",
    )
