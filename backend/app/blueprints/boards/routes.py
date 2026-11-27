from flask import Blueprint, g, request

from app.blueprints.auth.decorators import token_required
from app.blueprints.boards import service
from app.blueprints.boards.schema import BoardInputSchema

boards_bp = Blueprint("boards", __name__)


@boards_bp.post("/api/boards")
@token_required
def create_board():
    data = BoardInputSchema().load(request.get_json(silent=True) or {})
    return {"data": service.create_board(g.current_user, data)}, 201


@boards_bp.get("/api/boards")
@token_required
def list_boards():
    return {"data": service.list_boards(g.current_user)}, 200


@boards_bp.get("/api/boards/<uuid:board_id>")
@token_required
def get_board(board_id):
    return {"data": service.get_board_detail(g.current_user, board_id)}, 200


@boards_bp.patch("/api/boards/<uuid:board_id>")
@token_required
def rename_board(board_id):
    data = BoardInputSchema().load(request.get_json(silent=True) or {})
    return {"data": service.rename_board(g.current_user, board_id, data)}, 200


@boards_bp.delete("/api/boards/<uuid:board_id>")
@token_required
def delete_board(board_id):
    return {"data": service.delete_board(g.current_user, board_id)}, 200
