from app.access import get_owned_card
from app.blueprints.comments.schema import CommentSchema
from app.blueprints.notifications.service import notify
from app.exceptions import CommentNotFoundException, NotOwnerError
from app.extensions import db
from app.models import Comment
from app.models.base import utcnow


def _get_own_comment(user, comment_id) -> Comment:
    comment = db.session.get(Comment, comment_id)
    if comment is None or comment.deleted_at is not None:
        raise CommentNotFoundException()
    get_owned_card(user, comment.card_id)  # board access first
    if comment.author_id != user.id:
        raise NotOwnerError("Only the author can change this comment")
    return comment


def create_comment(user, card_id, data: dict) -> dict:
    card = get_owned_card(user, card_id)
    comment = Comment(card_id=card.id, author_id=user.id, content=data["content"].strip())
    db.session.add(comment)
    if card.assignee_id and card.assignee_id != user.id:
        notify(card.assignee_id, f"{user.name} commented on '{card.title}'", card.id)
    db.session.commit()
    return CommentSchema().dump(comment)


def list_comments(user, card_id) -> list:
    card = get_owned_card(user, card_id)
    rows = [c for c in card.comments if c.deleted_at is None]
    return CommentSchema(many=True).dump(sorted(rows, key=lambda c: c.created_at))


def edit_comment(user, comment_id, data: dict) -> dict:
    comment = _get_own_comment(user, comment_id)
    comment.content = data["content"].strip()
    comment.updated_at = utcnow()
    db.session.commit()
    return CommentSchema().dump(comment)


def delete_comment(user, comment_id) -> dict:
    comment = _get_own_comment(user, comment_id)
    comment.deleted_at = utcnow()
    db.session.commit()
    return {"deleted": str(comment_id)}
