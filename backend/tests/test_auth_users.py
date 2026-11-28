def test_health_ready_ok(client):
    res = client.get("/api/health/ready")

    assert res.status_code == 200
    assert res.get_json() == {"data": {"status": "ready"}}


def test_health_ready_returns_503_when_db_fails(client, monkeypatch):
    from app.extensions import db

    def boom(*args, **kwargs):
        raise RuntimeError("db down")

    monkeypatch.setattr(db.session, "execute", boom)
    res = client.get("/api/health/ready")

    assert res.status_code == 503
    assert res.get_json() == {"error": "Database unavailable"}


def test_version_uses_env_var(client, monkeypatch):
    monkeypatch.setenv("APP_COMMIT_SHA", "abc1234")

    assert client.get("/api/version").get_json() == {"data": {"commit": "abc1234"}}


def test_version_falls_back_without_env_var(client, monkeypatch):
    monkeypatch.delenv("APP_COMMIT_SHA", raising=False)
    res = client.get("/api/version")

    assert res.status_code == 200
    assert isinstance(res.get_json()["data"]["commit"], str) and res.get_json()["data"]["commit"]


def test_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.get_json() == {"data": {"status": "ok"}}


def test_register_hashes_password_and_hides_it(app, client):
    res = client.post("/api/auth/register", json={"name": "Ana", "email": "Ana@Example.com", "password": "Passw0rd!"})
    assert res.status_code == 201
    data = res.get_json()["data"]
    assert data["email"] == "ana@example.com"
    assert "password" not in data and "password_hash" not in data
    from app.models import User
    assert User.query.one().password_hash != "Passw0rd!"


def test_register_duplicate_email_conflict(client):
    payload = {"name": "Ana", "email": "ana@example.com", "password": "Passw0rd!"}
    client.post("/api/auth/register", json=payload)
    assert client.post("/api/auth/register", json=payload).status_code == 409


def test_register_validation(client):
    res = client.post("/api/auth/register", json={"name": "", "email": "nope", "password": "short"})
    assert res.status_code == 400
    assert set(res.get_json()["error"]) == {"name", "email", "password"}


def test_login_returns_jwt_with_expiry(client):
    client.post("/api/auth/register", json={"name": "Ana", "email": "ana@example.com", "password": "Passw0rd!"})
    res = client.post("/api/auth/login", json={"email": "ana@example.com", "password": "Passw0rd!"})
    data = res.get_json()["data"]
    assert res.status_code == 200
    assert data["token"].count(".") == 2
    assert data["expires_in"] == 12 * 3600


def test_login_wrong_password_401(client):
    client.post("/api/auth/register", json={"name": "Ana", "email": "ana@example.com", "password": "Passw0rd!"})
    res = client.post("/api/auth/login", json={"email": "ana@example.com", "password": "wrong-pass"})
    assert res.status_code == 401
    assert res.get_json() == {"error": "Invalid email or password"}


def test_me_requires_token(client):
    assert client.get("/api/users/me").status_code == 401


def test_me_profile_and_update(client, auth_headers):
    me = client.get("/api/users/me", headers=auth_headers).get_json()["data"]
    assert me["name"] == "Ana" and "password_hash" not in me
    res = client.patch("/api/users/me", json={"name": "Ana B", "email": "anab@example.com"}, headers=auth_headers)
    assert res.get_json()["data"]["email"] == "anab@example.com"


def test_me_rejects_password_change(client, auth_headers):
    res = client.patch("/api/users/me", json={"password": "NewPassw0rd!"}, headers=auth_headers)
    assert res.status_code == 400


def test_me_email_conflict(client, auth_headers, other_headers):
    res = client.patch("/api/users/me", json={"email": "bob@example.com"}, headers=auth_headers)
    assert res.status_code == 409


def test_garbage_token_401(client):
    res = client.get("/api/boards", headers={"Authorization": "Bearer not-a-jwt"})
    assert res.status_code == 401
