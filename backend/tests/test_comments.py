"""comments_bp end-to-end tests: 201, 400, 401, 403 plus owner-only edit/delete."""


def test_create_comment_returns_201(client, auth_headers, card):
    res = client.post(f"/api/cards/{card['id']}/comments", json={"content": "Looks good"}, headers=auth_headers)
    assert res.status_code == 201
    body = res.get_json()["data"]
    assert body["content"] == "Looks good"
    assert body["author_name"] == "Ana"


def test_missing_content_returns_400(client, auth_headers, card):
    res = client.post(f"/api/cards/{card['id']}/comments", json={}, headers=auth_headers)
    assert res.status_code == 400
    assert "content" in res.get_json()["error"]


def test_blank_content_returns_400(client, auth_headers, card):
    res = client.post(f"/api/cards/{card['id']}/comments", json={"content": "   "}, headers=auth_headers)
    assert res.status_code == 400


def test_unauthenticated_returns_401(client, card):
    res = client.post(f"/api/cards/{card['id']}/comments", json={"content": "Hi"})
    assert res.status_code == 401
    assert res.get_json() == {"error": "Unauthorized"}


def test_card_of_another_user_returns_403(client, other_headers, card):
    res = client.post(f"/api/cards/{card['id']}/comments", json={"content": "Hi"}, headers=other_headers)
    assert res.status_code == 403


def test_unknown_card_returns_404(client, auth_headers):
    res = client.post("/api/cards/00000000-0000-0000-0000-000000000000/comments",
                      json={"content": "Hi"}, headers=auth_headers)
    assert res.status_code == 404


def test_list_comments_oldest_first(client, auth_headers, card):
    for text in ("one", "two"):
        client.post(f"/api/cards/{card['id']}/comments", json={"content": text}, headers=auth_headers)
    res = client.get(f"/api/cards/{card['id']}/comments", headers=auth_headers)
    assert [c["content"] for c in res.get_json()["data"]] == ["one", "two"]


def test_edit_comment_updates_content_and_timestamp(client, auth_headers, card):
    created = client.post(f"/api/cards/{card['id']}/comments", json={"content": "v1"}, headers=auth_headers).get_json()["data"]
    res = client.patch(f"/api/comments/{created['id']}", json={"content": "v2"}, headers=auth_headers)
    assert res.status_code == 200
    edited = res.get_json()["data"]
    assert edited["content"] == "v2"
    assert edited["updated_at"] >= created["updated_at"]


def test_non_owner_cannot_edit_or_delete(app, client, auth_headers, other_headers, card):
    created = client.post(f"/api/cards/{card['id']}/comments", json={"content": "mine"}, headers=auth_headers).get_json()["data"]
    assert client.patch(f"/api/comments/{created['id']}", json={"content": "x"}, headers=other_headers).status_code == 403
    assert client.delete(f"/api/comments/{created['id']}", headers=other_headers).status_code == 403


def test_owner_can_delete_comment(client, auth_headers, card):
    created = client.post(f"/api/cards/{card['id']}/comments", json={"content": "bye"}, headers=auth_headers).get_json()["data"]
    assert client.delete(f"/api/comments/{created['id']}", headers=auth_headers).status_code == 200
    assert client.get(f"/api/cards/{card['id']}/comments", headers=auth_headers).get_json()["data"] == []
