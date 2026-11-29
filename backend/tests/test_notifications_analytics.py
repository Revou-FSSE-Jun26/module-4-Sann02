def test_welcome_notification_unread(client, auth_headers):
    res = client.get("/api/notifications", headers=auth_headers)
    body = res.get_json()
    assert res.status_code == 200
    assert body["meta"]["unread_count"] == 1
    assert "Welcome" in body["data"][0]["message"]


def test_mark_notification_read(client, auth_headers):
    nid = client.get("/api/notifications", headers=auth_headers).get_json()["data"][0]["id"]
    assert client.patch(f"/api/notifications/{nid}/read", headers=auth_headers).get_json()["data"]["is_read"] is True
    assert client.get("/api/notifications", headers=auth_headers).get_json()["meta"]["unread_count"] == 0


def test_cannot_read_other_users_notification(client, auth_headers, other_headers):
    nid = client.get("/api/notifications", headers=auth_headers).get_json()["data"][0]["id"]
    assert client.patch(f"/api/notifications/{nid}/read", headers=other_headers).status_code == 404


def test_pagination(app, client, auth_headers):
    from app.blueprints.notifications.service import notify
    from app.extensions import db
    from app.models import User
    user = User.query.one()
    for i in range(4):
        notify(user.id, f"n{i}")
    db.session.commit()
    page = client.get("/api/notifications?page=2&per_page=2", headers=auth_headers).get_json()
    assert len(page["data"]) == 2
    assert page["meta"] == {"page": 2, "per_page": 2, "total": 5, "unread_count": 5}
    assert client.get("/api/notifications?per_page=0", headers=auth_headers).status_code == 400
    assert client.get("/api/notifications").status_code == 401


def test_assignment_notifies_assignee(client, auth_headers, other_headers, columns, card):
    from app.models import User
    bob = User.query.filter_by(email="bob@example.com").one()
    client.patch(f"/api/cards/{card['id']}", json={"assignee_id": str(bob.id)}, headers=auth_headers)
    messages = [n["message"] for n in client.get("/api/notifications", headers=other_headers).get_json()["data"]]
    assert any("assigned you" in m for m in messages)


def test_analytics(client, auth_headers, board, columns, card):
    client.patch(f"/api/cards/{card['id']}/position", json={"column_id": columns[1]["id"], "order": 1}, headers=auth_headers)
    client.post(f"/api/cards/{card['id']}/comments", json={"content": "done!"}, headers=auth_headers)
    res = client.get(f"/api/boards/{board['id']}/analytics", headers=auth_headers)
    data = res.get_json()["data"]
    assert res.status_code == 200
    assert {c["column_name"]: c["card_count"] for c in data["cards_per_column"]} == {"To Do": 0, "Done": 1}
    assert data["total_cards"] == 1 and data["completed_this_week"] == 1
    assert data["member_activity"][0]["comments"] == 1 and data["member_activity"][0]["cards_created"] == 1


def test_analytics_forbidden_for_other_user(client, other_headers, board):
    assert client.get(f"/api/boards/{board['id']}/analytics", headers=other_headers).status_code == 403


def test_comment_notifies_assignee_but_not_self(client, auth_headers, other_headers, card):  # R7.1
    from app.models import User
    bob = User.query.filter_by(email="bob@example.com").one()
    client.patch(f"/api/cards/{card['id']}", json={"assignee_id": str(bob.id)}, headers=auth_headers)
    client.post(f"/api/cards/{card['id']}/comments", json={"content": "please review"}, headers=auth_headers)
    bob_messages = [n["message"] for n in client.get("/api/notifications", headers=other_headers).get_json()["data"]]
    assert any("Ana commented on 'Write copy'" in m for m in bob_messages)
    ana_messages = [n["message"] for n in client.get("/api/notifications", headers=auth_headers).get_json()["data"]]
    assert not any("commented on" in m for m in ana_messages)
