"""Static checks that enforce guidelines/backend.md and guidelines/database.md.

Each test is a mechanical pass/fail version of a written rule, so a violation in
AI-generated code fails the build instead of waiting for a human reviewer.
"""
import ast
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parents[1] / "app"
BLUEPRINTS = APP / "blueprints"
FEATURES = ["auth", "boards", "columns", "cards", "comments", "notifications", "analytics", "users"]
PUBLIC_ROUTES = {"register", "login"}  # backend.md: Authentication
HTTP_METHODS = {"get", "post", "patch", "put", "delete"}


def _route_functions(path: Path):
    tree = ast.parse(path.read_text(encoding="utf-8"))
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef):
            decorators = [d for d in node.decorator_list]
            is_route = any(
                isinstance(d, ast.Call) and isinstance(d.func, ast.Attribute) and d.func.attr in HTTP_METHODS
                for d in decorators
            )
            if is_route:
                yield node, decorators


@pytest.mark.parametrize("feature", FEATURES)
def test_blueprint_has_three_files(feature):  # backend.md: Blueprint structure
    for name in ("routes.py", "service.py", "schema.py"):
        assert (BLUEPRINTS / feature / name).is_file(), f"{feature}/{name} missing"


@pytest.mark.parametrize("feature", FEATURES)
def test_every_route_is_token_required_except_public(feature):  # backend.md: Authentication
    for fn, decorators in _route_functions(BLUEPRINTS / feature / "routes.py"):
        names = {d.id for d in decorators if isinstance(d, ast.Name)}
        if fn.name in PUBLIC_ROUTES and feature == "auth":
            assert "token_required" not in names
        else:
            assert "token_required" in names, f"{feature}.{fn.name} lacks @token_required"


@pytest.mark.parametrize("feature", FEATURES)
def test_route_handlers_are_thin(feature):  # backend.md: handlers <= 5 body lines, no db access
    for fn, _ in _route_functions(BLUEPRINTS / feature / "routes.py"):
        body = fn.body
        lines = body[-1].end_lineno - body[0].lineno + 1
        assert lines <= 5, f"{feature}.{fn.name} has {lines} lines"
        source = ast.unparse(fn)
        assert "db.session" not in source and "query" not in source.replace("request.args", ""), \
            f"{feature}.{fn.name} touches the database"


@pytest.mark.parametrize("feature", FEATURES)
def test_responses_use_envelope(feature):  # backend.md: Response envelope
    for fn, _ in _route_functions(BLUEPRINTS / feature / "routes.py"):
        returns = [n for n in ast.walk(fn) if isinstance(n, ast.Return)]
        for ret in returns:
            first = ret.value.elts[0] if isinstance(ret.value, ast.Tuple) else ret.value
            assert isinstance(first, ast.Dict) and ast.literal_eval(first.keys[0]) == "data", \
                f"{feature}.{fn.name} must return {{'data': ...}}"


def test_models_have_required_columns_and_plural_tables():  # database.md
    from app.models import Board, BoardColumn, Card, Comment, Notification, User

    for model in (Board, BoardColumn, Card, Comment, Notification, User):
        columns = model.__table__.columns
        for required in ("id", "created_at", "updated_at", "deleted_at"):
            assert required in columns, f"{model.__name__}.{required} missing"
        assert model.__tablename__.endswith("s") and model.__tablename__ == model.__tablename__.lower()
        assert columns["id"].primary_key and columns["deleted_at"].nullable


def test_order_columns_are_float():  # database.md: Data types
    from sqlalchemy import Float
    from app.models import BoardColumn, Card

    assert isinstance(Card.__table__.columns["order"].type, Float)
    assert isinstance(BoardColumn.__table__.columns["order"].type, Float)


def test_user_stores_hash_only():  # database.md: passwords
    from app.models import User

    assert "password" not in User.__table__.columns
    assert "password_hash" in User.__table__.columns
