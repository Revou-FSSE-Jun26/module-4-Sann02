from datetime import timedelta

from sqlalchemy import func

from app.access import get_owned_board
from app.blueprints.analytics.schema import AnalyticsSchema
from app.extensions import db
from app.models import BoardColumn, Card, Comment, User
from app.models.base import utcnow


def _cards_per_column(board_id) -> list:
    rows = (
        db.session.query(BoardColumn.id, BoardColumn.name, func.count(Card.id))
        .outerjoin(Card, (Card.column_id == BoardColumn.id) & Card.deleted_at.is_(None))
        .filter(BoardColumn.board_id == board_id, BoardColumn.deleted_at.is_(None))
        .group_by(BoardColumn.id, BoardColumn.name, BoardColumn.order)
        .order_by(BoardColumn.order)
        .all()
    )
    return [{"column_id": r[0], "column_name": r[1], "card_count": r[2]} for r in rows]


def _completed_this_week(board_id) -> int:
    since = utcnow() - timedelta(days=7)
    return (
        db.session.query(func.count(Card.id))
        .join(BoardColumn, Card.column_id == BoardColumn.id)
        .filter(BoardColumn.board_id == board_id, Card.deleted_at.is_(None))
        .filter(Card.completed_at.isnot(None), Card.completed_at >= since)
        .scalar()
    )


def _member_activity(board_id) -> list:
    comments = dict(
        db.session.query(Comment.author_id, func.count(Comment.id))
        .join(Card, Comment.card_id == Card.id)
        .join(BoardColumn, Card.column_id == BoardColumn.id)
        .filter(BoardColumn.board_id == board_id, Comment.deleted_at.is_(None))
        .group_by(Comment.author_id).all()
    )
    created = dict(
        db.session.query(Card.creator_id, func.count(Card.id))
        .join(BoardColumn, Card.column_id == BoardColumn.id)
        .filter(BoardColumn.board_id == board_id, Card.deleted_at.is_(None))
        .group_by(Card.creator_id).all()
    )
    users = User.query.filter(User.id.in_(set(comments) | set(created))).all()
    return [{"user_id": u.id, "name": u.name, "comments": comments.get(u.id, 0),
             "cards_created": created.get(u.id, 0)} for u in users]


def board_analytics(user, board_id) -> dict:
    board = get_owned_board(user, board_id)
    per_column = _cards_per_column(board.id)
    payload = {
        "cards_per_column": per_column,
        "total_cards": sum(c["card_count"] for c in per_column),
        "completed_this_week": _completed_this_week(board.id),
        "member_activity": _member_activity(board.id),
    }
    return AnalyticsSchema().dump(payload)
