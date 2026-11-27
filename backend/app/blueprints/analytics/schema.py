from marshmallow import Schema, fields


class ColumnCountSchema(Schema):
    column_id = fields.UUID()
    column_name = fields.String()
    card_count = fields.Integer()


class MemberActivitySchema(Schema):
    user_id = fields.UUID()
    name = fields.String()
    comments = fields.Integer()
    cards_created = fields.Integer()


class AnalyticsSchema(Schema):
    cards_per_column = fields.Nested(ColumnCountSchema, many=True)
    total_cards = fields.Integer()
    completed_this_week = fields.Integer()
    member_activity = fields.Nested(MemberActivitySchema, many=True)
