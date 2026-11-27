from flask import Blueprint, g, request

from app.blueprints.auth.decorators import token_required
from app.blueprints.comments import service
from app.blueprints.comments.schema import CommentInputSchema

comments_bp = Blueprint("comments", __name__)


@comments_bp.post("/api/cards/<uuid:card_id>/comments")
@token_required
def create_comment(card_id):
    data = CommentInputSchema().load(request.get_json(silent=True) or {})
    return {"data": service.create_comment(g.current_user, card_id, data)}, 201


@comments_bp.get("/api/cards/<uuid:card_id>/comments")
@token_required
def list_comments(card_id):
    return {"data": service.list_comments(g.current_user, card_id)}, 200


@comments_bp.patch("/api/comments/<uuid:comment_id>")
@token_required
def edit_comment(comment_id):
    data = CommentInputSchema().load(request.get_json(silent=True) or {})
    return {"data": service.edit_comment(g.current_user, comment_id, data)}, 200


@comments_bp.delete("/api/comments/<uuid:comment_id>")
@token_required
def delete_comment(comment_id):
    return {"data": service.delete_comment(g.current_user, comment_id)}, 200
