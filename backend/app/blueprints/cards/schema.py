from marshmallow import Schema, fields, validate, validates, ValidationError

from app.blueprints.boards.schema import CardSchema


def _not_blank(value: str) -> None:
    if not value.strip():
        raise ValidationError("Title is required.")


class CardCreateSchema(Schema):
    title = fields.String(required=True, validate=[validate.Length(min=1, max=255), _not_blank],
                          error_messages={"required": "Title is required."})
    description = fields.String(allow_none=True, validate=validate.Length(max=5000))
    label = fields.String(allow_none=True, validate=validate.Length(max=50))
    due_date = fields.Date(allow_none=True)
    assignee_id = fields.UUID(allow_none=True)


class CardUpdateSchema(Schema):
    title = fields.String(validate=[validate.Length(min=1, max=255), _not_blank])
    description = fields.String(allow_none=True, validate=validate.Length(max=5000))
    label = fields.String(allow_none=True, validate=validate.Length(max=50))
    due_date = fields.Date(allow_none=True)
    assignee_id = fields.UUID(allow_none=True)


class CardPositionSchema(Schema):
    """Drag-and-drop target: a column UUID and a positive FLOAT order."""

    column_id = fields.UUID(required=True)
    order = fields.Float(required=True, validate=validate.Range(min=0, min_inclusive=False))


class CardQuerySchema(Schema):
    assignee = fields.String(validate=validate.OneOf(["me"]))
    search = fields.String(validate=validate.Length(max=100))
    label = fields.String(validate=validate.Length(max=50))
    due_from = fields.Date()
    due_to = fields.Date()


class CardListItemSchema(CardSchema):
    board_id = fields.UUID()
    board_name = fields.String()
    column_name = fields.String()
