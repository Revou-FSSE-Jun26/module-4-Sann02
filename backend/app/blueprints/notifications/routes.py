from flask import Blueprint, g, request

from app.blueprints.auth.decorators import token_required
from app.blueprints.notifications import service
from app.blueprints.notifications.schema import PaginationSchema

notifications_bp = Blueprint("notifications", __name__)


@notifications_bp.get("/api/notifications")
@token_required
def list_notifications():
    params = PaginationSchema().load(request.args)
    result = service.list_notifications(g.current_user, params["page"], params["per_page"])
    return {"data": result["items"], "meta": result["meta"]}, 200


@notifications_bp.patch("/api/notifications/<uuid:notification_id>/read")
@token_required
def mark_read(notification_id):
    return {"data": service.mark_read(g.current_user, notification_id)}, 200
