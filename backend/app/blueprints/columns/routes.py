from flask import Blueprint, g, request

from app.blueprints.auth.decorators import token_required
from app.blueprints.columns import service
from app.blueprints.columns.schema import ColumnInputSchema, ColumnReorderSchema

columns_bp = Blueprint("columns", __name__)


@columns_bp.post("/api/boards/<uuid:board_id>/columns")
@token_required
def create_column(board_id):
    data = ColumnInputSchema().load(request.get_json(silent=True) or {})
    return {"data": service.create_column(g.current_user, board_id, data)}, 201


@columns_bp.patch("/api/columns/<uuid:column_id>")
@token_required
def rename_column(column_id):
    data = ColumnInputSchema().load(request.get_json(silent=True) or {})
    return {"data": service.rename_column(g.current_user, column_id, data)}, 200


@columns_bp.delete("/api/columns/<uuid:column_id>")
@token_required
def delete_column(column_id):
    return {"data": service.delete_column(g.current_user, column_id)}, 200


@columns_bp.patch("/api/boards/<uuid:board_id>/columns/reorder")
@token_required
def reorder_columns(board_id):
    data = ColumnReorderSchema().load(request.get_json(silent=True) or {})
    return {"data": service.reorder_columns(g.current_user, board_id, data)}, 200
