from flask import Blueprint, g

from app.blueprints.analytics import service
from app.blueprints.auth.decorators import token_required

analytics_bp = Blueprint("analytics", __name__)


@analytics_bp.get("/api/boards/<uuid:board_id>/analytics")
@token_required
def board_analytics(board_id):
    return {"data": service.board_analytics(g.current_user, board_id)}, 200
