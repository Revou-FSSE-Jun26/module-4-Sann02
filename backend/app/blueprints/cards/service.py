from flask import current_app

from app.access import get_owned_card, get_owned_column, next_order
from app.blueprints.boards.schema import CardSchema
from app.blueprints.cards.schema import CardListItemSchema
from app.blueprints.notifications.service import notify
from app.exceptions import UnauthorizedBoardAccessError, UserNotFoundException
from app.extensions import db
from app.models import Board, BoardColumn, Card, User
from app.models.base import utcnow

DONE_COLUMN = "done"


def _check_assignee(assignee_id) -> None:
    if assignee_id is not None and db.session.get(User, assignee_id) is None:
        raise UserNotFoundException()


def _sync_completion(card: Card, column: BoardColumn) -> None:
    """A card is completed while it sits in a column named Done."""
    is_done = column.name.strip().lower() == DONE_COLUMN
    if is_done and card.completed_at is None:
        card.completed_at = utcnow()
    elif not is_done:
        card.completed_at = None


def _notify_assignment(card: Card, actor, previous_assignee_id) -> None:
    if card.assignee_id and card.assignee_id != previous_assignee_id and card.assignee_id != actor.id:
        notify(card.assignee_id, f"{actor.name} assigned you to '{card.title}'", card.id)


def create_card(user, column_id, data: dict) -> dict:
    column = get_owned_column(user, column_id)
    assignee_id = data.get("assignee_id", user.id)
    _check_assignee(assignee_id)
    orders = [c.order for c in column.cards if c.deleted_at is None]
    card = Card(column_id=column.id, creator_id=user.id, assignee_id=assignee_id,
                title=data["title"].strip(), description=data.get("description"),
                label=data.get("label"), due_date=data.get("due_date"),
                order=next_order(orders, current_app.config["ORDER_STEP"]))
    _sync_completion(card, column)
    db.session.add(card)
    db.session.flush()
    _notify_assignment(card, user, None)
    db.session.commit()
    return CardSchema().dump(card)


def update_card(user, card_id, data: dict) -> dict:
    card = get_owned_card(user, card_id)
    previous = card.assignee_id
    if "assignee_id" in data:
        _check_assignee(data["assignee_id"])
    for field, value in data.items():
        setattr(card, field, value.strip() if field == "title" else value)
    _notify_assignment(card, user, previous)
    db.session.commit()
    return CardSchema().dump(card)


def delete_card(user, card_id) -> dict:
    card = get_owned_card(user, card_id)
    card.deleted_at = utcnow()
    db.session.commit()
    return {"deleted": str(card_id)}


def reposition_card(user, card_id, data: dict) -> dict:
    card = get_owned_card(user, card_id)
    target = get_owned_column(user, data["column_id"])
    if target.board_id != card.column.board_id:
        raise UnauthorizedBoardAccessError("Cards cannot move between boards")
    card.column_id = target.id
    card.order = data["order"]
    _sync_completion(card, target)
    db.session.commit()
    return CardSchema().dump(card)


def list_cards(user, args: dict) -> list:
    query = (
        db.session.query(Card, BoardColumn, Board)
        .join(BoardColumn, Card.column_id == BoardColumn.id)
        .join(Board, BoardColumn.board_id == Board.id)
        .filter(Board.owner_id == user.id)
        .filter(Card.deleted_at.is_(None), BoardColumn.deleted_at.is_(None), Board.deleted_at.is_(None))
    )
    if args.get("assignee") == "me":
        query = query.filter(Card.assignee_id == user.id)
    if args.get("search"):
        term = args["search"].replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        query = query.filter(Card.title.ilike(f"%{term}%", escape="\\"))
    if args.get("label"):
        query = query.filter(Card.label == args["label"])
    if args.get("due_from"):
        query = query.filter(Card.due_date >= args["due_from"])
    if args.get("due_to"):
        query = query.filter(Card.due_date <= args["due_to"])
    rows = query.order_by(Board.name, BoardColumn.order, Card.order).all()
    return [_list_item(card, column, board) for card, column, board in rows]


def _list_item(card: Card, column: BoardColumn, board: Board) -> dict:
    """Card fields plus board/column context, shaped by CardListItemSchema."""
    data = CardListItemSchema().dump(card)
    data.update(board_id=str(board.id), board_name=board.name, column_name=column.name)
    return data
