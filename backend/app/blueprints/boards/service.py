from app.access import get_owned_board
from app.blueprints.boards.schema import BoardDetailSchema, BoardSchema
from app.extensions import db
from app.models import Board
from app.models.base import utcnow


def create_board(user, data: dict) -> dict:
    board = Board(name=data["name"].strip(), owner_id=user.id)
    db.session.add(board)
    db.session.commit()
    return BoardSchema().dump(board)


def list_boards(user) -> list:
    rows = Board.query.filter_by(owner_id=user.id, deleted_at=None).order_by(Board.created_at.desc()).all()
    return BoardSchema(many=True).dump(rows)


def get_board_detail(user, board_id) -> dict:
    board = get_owned_board(user, board_id)
    columns = [
        {"id": c.id, "board_id": c.board_id, "name": c.name, "order": c.order,
         "cards": [card for card in c.cards if card.deleted_at is None]}
        for c in board.columns if c.deleted_at is None
    ]
    payload = {"id": board.id, "name": board.name, "owner_id": board.owner_id,
               "created_at": board.created_at, "updated_at": board.updated_at, "columns": columns}
    return BoardDetailSchema().dump(payload)


def rename_board(user, board_id, data: dict) -> dict:
    board = get_owned_board(user, board_id)
    board.name = data["name"].strip()
    db.session.commit()
    return BoardSchema().dump(board)


def delete_board(user, board_id) -> dict:
    board = get_owned_board(user, board_id)
    now = utcnow()
    board.deleted_at = now
    for column in board.columns:
        column.deleted_at = column.deleted_at or now
        for card in column.cards:
            card.deleted_at = card.deleted_at or now
    db.session.commit()
    return {"deleted": str(board_id)}
