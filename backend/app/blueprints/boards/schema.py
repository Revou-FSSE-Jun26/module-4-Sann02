from marshmallow import Schema, fields, validate, validates, ValidationError


class CardSchema(Schema):
    id = fields.UUID(dump_only=True)
    column_id = fields.UUID(dump_only=True)
    title = fields.String()
    description = fields.String(allow_none=True)
    order = fields.Float()
    label = fields.String(allow_none=True)
    due_date = fields.Date(allow_none=True)
    assignee_id = fields.UUID(allow_none=True)
    completed_at = fields.DateTime(allow_none=True)
    created_at = fields.DateTime()
    updated_at = fields.DateTime()


class ColumnSchema(Schema):
    id = fields.UUID(dump_only=True)
    board_id = fields.UUID(dump_only=True)
    name = fields.String()
    order = fields.Float()


class ColumnWithCardsSchema(ColumnSchema):
    cards = fields.Nested(CardSchema, many=True)


class BoardSchema(Schema):
    id = fields.UUID(dump_only=True)
    name = fields.String()
    owner_id = fields.UUID(dump_only=True)
    created_at = fields.DateTime()
    updated_at = fields.DateTime()


class BoardDetailSchema(BoardSchema):
    columns = fields.Nested(ColumnWithCardsSchema, many=True)


class BoardInputSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=255))

    @validates("name")
    def not_blank(self, value, **kwargs):
        if not value.strip():
            raise ValidationError("Name is required.")
