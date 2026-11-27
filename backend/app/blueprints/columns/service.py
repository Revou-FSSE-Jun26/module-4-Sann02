from flask import current_app

from app.access import get_owned_board, get_owned_column, next_order
from app.blueprints.boards.schema import ColumnSchema
from app.exceptions import ColumnNotFoundException
from app.extensions import db
from app.models import BoardColumn
from app.models.base import utcnow


def _active_columns(board):
    return [c for c in board.columns if c.deleted_at is None]


def create_column(user, board_id, data: dict) -> dict:
    board = get_owned_board(user, board_id)
    order = next_order([c.order for c in _active_columns(board)], current_app.config["ORDER_STEP"])
    column = BoardColumn(board_id=board.id, name=data["name"].strip(), order=order)
    db.session.add(column)
    db.session.commit()
    return ColumnSchema().dump(column)


def rename_column(user, column_id, data: dict) -> dict:
    column = get_owned_column(user, column_id)
    column.name = data["name"].strip()
    db.session.commit()
    return ColumnSchema().dump(column)


def delete_column(user, column_id) -> dict:
    column = get_owned_column(user, column_id)
    now = utcnow()
    column.deleted_at = now
    for card in column.cards:
        card.deleted_at = card.deleted_at or now
    db.session.commit()
    return {"deleted": str(column_id)}


def reorder_columns(user, board_id, data: dict) -> list:
    board = get_owned_board(user, board_id)
    column = get_owned_column(user, data["column_id"])
    if column.board_id != board.id:
        raise ColumnNotFoundException()
    column.order = data["order"]
    db.session.commit()
    return ColumnSchema(many=True).dump(sorted(_active_columns(board), key=lambda c: c.order))
