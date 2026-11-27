from marshmallow import Schema, ValidationError, fields, validate


def _not_blank(value: str) -> None:
    if not value.strip():
        raise ValidationError("Content is required.")


class CommentInputSchema(Schema):
    content = fields.String(required=True, validate=[validate.Length(min=1, max=2000), _not_blank])


class CommentSchema(Schema):
    id = fields.UUID(dump_only=True)
    card_id = fields.UUID()
    author_id = fields.UUID()
    author_name = fields.Method("get_author_name")
    content = fields.String()
    created_at = fields.DateTime()
    updated_at = fields.DateTime()

    def get_author_name(self, obj):
        return obj.author.name if obj.author else None
