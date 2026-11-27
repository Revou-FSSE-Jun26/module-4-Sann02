from app.blueprints.notifications.schema import NotificationSchema
from app.exceptions import NotificationNotFoundException
from app.extensions import db
from app.models import Notification


def notify(user_id, message: str, card_id=None) -> None:
    """Queue a notification on the current session. The caller commits."""
    db.session.add(Notification(user_id=user_id, message=message[:500], card_id=card_id))


def list_notifications(user, page: int, per_page: int) -> dict:
    base = Notification.query.filter_by(user_id=user.id, deleted_at=None)
    total = base.count()
    unread = base.filter_by(is_read=False).count()
    rows = base.order_by(Notification.created_at.desc(), Notification.id).offset((page - 1) * per_page).limit(per_page).all()
    meta = {"page": page, "per_page": per_page, "total": total, "unread_count": unread}
    return {"items": NotificationSchema(many=True).dump(rows), "meta": meta}


def mark_read(user, notification_id) -> dict:
    row = db.session.get(Notification, notification_id)
    if row is None or row.user_id != user.id or row.deleted_at is not None:
        raise NotificationNotFoundException()
    row.is_read = True
    db.session.commit()
    return NotificationSchema().dump(row)
