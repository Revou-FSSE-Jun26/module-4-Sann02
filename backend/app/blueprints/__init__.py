"""Blueprint registry: one Blueprint per feature (routes.py, service.py, schema.py)."""


def register_blueprints(app) -> None:
    from app.blueprints.analytics.routes import analytics_bp
    from app.blueprints.auth.routes import auth_bp
    from app.blueprints.boards.routes import boards_bp
    from app.blueprints.cards.routes import cards_bp
    from app.blueprints.columns.routes import columns_bp
    from app.blueprints.comments.routes import comments_bp
    from app.blueprints.notifications.routes import notifications_bp
    from app.blueprints.users.routes import users_bp

    for blueprint in (auth_bp, boards_bp, columns_bp, cards_bp, comments_bp,
                      notifications_bp, analytics_bp, users_bp):
        app.register_blueprint(blueprint)
