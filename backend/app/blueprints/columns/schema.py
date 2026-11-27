from marshmallow import Schema, fields, validate, validates, ValidationError


class ColumnInputSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=255))

    @validates("name")
    def not_blank(self, value, **kwargs):
        if not value.strip():
            raise ValidationError("Name is required.")


class ColumnReorderSchema(Schema):
    """FLOAT strategy: the client sends the new order value (e.g. midpoint of two neighbours)."""

    column_id = fields.UUID(required=True)
    order = fields.Float(required=True, validate=validate.Range(min=0, min_inclusive=False))
