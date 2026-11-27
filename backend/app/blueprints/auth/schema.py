from marshmallow import Schema, fields, validate, validates, ValidationError


class RegisterSchema(Schema):
    name = fields.String(required=True, validate=validate.Length(min=1, max=100))
    email = fields.Email(required=True, validate=validate.Length(max=255))
    password = fields.String(required=True, load_only=True, validate=validate.Length(min=8, max=128))

    @validates("name")
    def not_blank(self, value, **kwargs):
        if not value.strip():
            raise ValidationError("Name is required.")


class LoginSchema(Schema):
    email = fields.Email(required=True)
    password = fields.String(required=True, load_only=True)
