"""Ownership lookups shared by every service. Boards are owned by one administrator."""
from app.exceptions import (
    BoardNotFoundException,
    CardNotFoundException,
    ColumnNotFoundException,
    UnauthorizedBoardAccessError,
)
from app.extensions import db
from app.models import Board, BoardColumn, Card


def _check_owner(board: Board, user) -> None:
    if board.owner_id != user.id:
        raise UnauthorizedBoardAccessError()


def get_owned_board(user, board_id) -> Board:
    board = db.session.get(Board, board_id)
    if board is None or board.deleted_at is not None:
        raise BoardNotFoundException()
    _check_owner(board, user)
    return board


def get_owned_column(user, column_id) -> BoardColumn:
    column = db.session.get(BoardColumn, column_id)
    if column is None or column.deleted_at is not None or column.board.deleted_at is not None:
        raise ColumnNotFoundException()
    _check_owner(column.board, user)
    return column


def get_owned_card(user, card_id) -> Card:
    card = db.session.get(Card, card_id)
    if card is None or card.deleted_at is not None or card.column.deleted_at is not None:
        raise CardNotFoundException()
    if card.column.board.deleted_at is not None:
        raise CardNotFoundException()
    _check_owner(card.column.board, user)
    return card


def next_order(existing_orders, step: float) -> float:
    """Order for an item appended at the end of a list (FLOAT strategy)."""
    return (max(existing_orders) if existing_orders else 0.0) + step
