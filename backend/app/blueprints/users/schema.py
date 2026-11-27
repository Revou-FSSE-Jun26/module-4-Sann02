from marshmallow import Schema, fields, validate


class UserSchema(Schema):
    """Output schema. password_hash is never declared, so it can never leak."""

    id = fields.UUID(dump_only=True)
    name = fields.String()
    email = fields.Email()
    created_at = fields.DateTime(dump_only=True)


class UserUpdateSchema(Schema):
    """Only name and email. A password key is an unknown field and is rejected with 400."""

    name = fields.String(validate=validate.Length(min=1, max=100))
    email = fields.Email(validate=validate.Length(max=255))
