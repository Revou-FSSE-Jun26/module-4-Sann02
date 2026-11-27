from flask import Blueprint, g, request

from app.blueprints.auth.decorators import token_required
from app.blueprints.cards import service
from app.blueprints.cards.schema import (
    CardCreateSchema,
    CardPositionSchema,
    CardQuerySchema,
    CardUpdateSchema,
)

cards_bp = Blueprint("cards", __name__)


@cards_bp.post("/api/columns/<uuid:column_id>/cards")
@token_required
def create_card(column_id):
    data = CardCreateSchema().load(request.get_json(silent=True) or {})
    return {"data": service.create_card(g.current_user, column_id, data)}, 201


@cards_bp.get("/api/cards")
@token_required
def list_cards():
    args = CardQuerySchema().load(request.args)
    return {"data": service.list_cards(g.current_user, args)}, 200


@cards_bp.patch("/api/cards/<uuid:card_id>")
@token_required
def update_card(card_id):
    data = CardUpdateSchema().load(request.get_json(silent=True) or {})
    return {"data": service.update_card(g.current_user, card_id, data)}, 200


@cards_bp.delete("/api/cards/<uuid:card_id>")
@token_required
def delete_card(card_id):
    return {"data": service.delete_card(g.current_user, card_id)}, 200


@cards_bp.patch("/api/cards/<uuid:card_id>/position")
@token_required
def move_card(card_id):
    data = CardPositionSchema().load(request.get_json(silent=True) or {})
    return {"data": service.reposition_card(g.current_user, card_id, data)}, 200
