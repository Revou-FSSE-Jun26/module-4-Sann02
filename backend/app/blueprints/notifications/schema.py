from marshmallow import Schema, fields, validate


class NotificationSchema(Schema):
    id = fields.UUID(dump_only=True)
    message = fields.String()
    is_read = fields.Boolean()
    card_id = fields.UUID(allow_none=True)
    created_at = fields.DateTime()


class PaginationSchema(Schema):
    page = fields.Integer(load_default=1, validate=validate.Range(min=1))
    per_page = fields.Integer(load_default=20, validate=validate.Range(min=1, max=100))
