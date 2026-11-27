import pytest

from app import create_app
from app.config import TestConfig
from app.extensions import db


@pytest.fixture
def app():
    """Fresh in-memory database per test (test independence)."""
    app = create_app(TestConfig)
    with app.app_context():
        db.create_all()
        yield app
        db.session.remove()
        db.drop_all()


@pytest.fixture
def client(app):
    return app.test_client()


def register_and_login(client, email="ana@example.com", name="Ana", password="Passw0rd!"):
    client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    return {"Authorization": f"Bearer {res.get_json()['data']['token']}"}


@pytest.fixture
def auth_headers(client):
    return register_and_login(client)


@pytest.fixture
def other_headers(client):
    return register_and_login(client, email="bob@example.com", name="Bob")


@pytest.fixture
def board(client, auth_headers):
    res = client.post("/api/boards", json={"name": "Launch"}, headers=auth_headers)
    return res.get_json()["data"]


@pytest.fixture
def columns(client, auth_headers, board):
    out = []
    for name in ("To Do", "Done"):
        res = client.post(f"/api/boards/{board['id']}/columns", json={"name": name}, headers=auth_headers)
        out.append(res.get_json()["data"])
    return out


@pytest.fixture
def card(client, auth_headers, columns):
    res = client.post(f"/api/columns/{columns[0]['id']}/cards", json={"title": "Write copy"}, headers=auth_headers)
    return res.get_json()["data"]
