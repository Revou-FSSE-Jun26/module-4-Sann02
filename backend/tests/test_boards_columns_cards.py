def test_board_crud_and_nested_detail(client, auth_headers, board, columns, card):
    assert client.get("/api/boards", headers=auth_headers).get_json()["data"][0]["name"] == "Launch"
    detail = client.get(f"/api/boards/{board['id']}", headers=auth_headers).get_json()["data"]
    assert [c["name"] for c in detail["columns"]] == ["To Do", "Done"]
    assert detail["columns"][0]["cards"][0]["title"] == "Write copy"
    renamed = client.patch(f"/api/boards/{board['id']}", json={"name": "Renamed"}, headers=auth_headers)
    assert renamed.get_json()["data"]["name"] == "Renamed"


def test_board_name_required(client, auth_headers):
    assert client.post("/api/boards", json={"name": ""}, headers=auth_headers).status_code == 400


def test_board_hidden_from_other_user(client, other_headers, board):
    assert client.get(f"/api/boards/{board['id']}", headers=other_headers).status_code == 403
    assert client.get("/api/boards", headers=other_headers).get_json()["data"] == []


def test_delete_board_is_soft_and_hides_children(app, client, auth_headers, board, columns, card):
    assert client.delete(f"/api/boards/{board['id']}", headers=auth_headers).status_code == 200
    assert client.get(f"/api/boards/{board['id']}", headers=auth_headers).status_code == 404
    assert client.get("/api/cards", headers=auth_headers).get_json()["data"] == []
    from app.models import Board
    assert Board.query.one().deleted_at is not None


def test_boards_require_auth(client):
    assert client.get("/api/boards").status_code == 401


def test_columns_get_increasing_float_order(columns):
    assert columns[0]["order"] < columns[1]["order"]
    assert isinstance(columns[0]["order"], float)


def test_rename_and_delete_column(client, auth_headers, columns, card):
    res = client.patch(f"/api/columns/{columns[0]['id']}", json={"name": "Backlog"}, headers=auth_headers)
    assert res.get_json()["data"]["name"] == "Backlog"
    assert client.delete(f"/api/columns/{columns[0]['id']}", headers=auth_headers).status_code == 200
    assert client.get("/api/cards", headers=auth_headers).get_json()["data"] == []


def test_reorder_columns_with_float_midpoint(client, auth_headers, board, columns):
    midpoint = (columns[0]["order"] + 0) / 2  # place "Done" before "To Do"
    res = client.patch(f"/api/boards/{board['id']}/columns/reorder",
                       json={"column_id": columns[1]["id"], "order": midpoint}, headers=auth_headers)
    assert res.status_code == 200
    assert [c["name"] for c in res.get_json()["data"]] == ["Done", "To Do"]


def test_reorder_rejects_non_positive_order(client, auth_headers, board, columns):
    res = client.patch(f"/api/boards/{board['id']}/columns/reorder",
                       json={"column_id": columns[1]["id"], "order": 0}, headers=auth_headers)
    assert res.status_code == 400


def test_create_update_delete_card(client, auth_headers, columns, card):
    assert card["title"] == "Write copy" and card["order"] > 0
    res = client.patch(f"/api/cards/{card['id']}", json={"title": "New", "label": "copy", "due_date": "2026-12-01"},
                       headers=auth_headers)
    assert res.get_json()["data"]["due_date"] == "2026-12-01"
    assert client.delete(f"/api/cards/{card['id']}", headers=auth_headers).status_code == 200
    assert client.patch(f"/api/cards/{card['id']}", json={"title": "x"}, headers=auth_headers).status_code == 404


def test_card_title_required(client, auth_headers, columns):
    assert client.post(f"/api/columns/{columns[0]['id']}/cards", json={}, headers=auth_headers).status_code == 400


def test_card_position_moves_column_and_sets_completed(client, auth_headers, columns, card):
    res = client.patch(f"/api/cards/{card['id']}/position",
                       json={"column_id": columns[1]["id"], "order": 512.5}, headers=auth_headers)
    data = res.get_json()["data"]
    assert res.status_code == 200
    assert data["column_id"] == columns[1]["id"] and data["order"] == 512.5
    assert data["completed_at"] is not None
    back = client.patch(f"/api/cards/{card['id']}/position",
                        json={"column_id": columns[0]["id"], "order": 1.0}, headers=auth_headers)
    assert back.get_json()["data"]["completed_at"] is None


def test_card_position_validation(client, auth_headers, columns, card):
    for body in ({"column_id": "not-a-uuid", "order": 1}, {"column_id": columns[1]["id"], "order": -3}, {}):
        assert client.patch(f"/api/cards/{card['id']}/position", json=body, headers=auth_headers).status_code == 400


def test_card_cannot_move_to_other_users_column(client, auth_headers, other_headers, card):
    other_board = client.post("/api/boards", json={"name": "B"}, headers=other_headers).get_json()["data"]
    col = client.post(f"/api/boards/{other_board['id']}/columns", json={"name": "X"}, headers=other_headers).get_json()["data"]
    res = client.patch(f"/api/cards/{card['id']}/position", json={"column_id": col["id"], "order": 1}, headers=auth_headers)
    assert res.status_code == 403


def test_position_persists_after_reload(client, auth_headers, board, columns, card):
    client.patch(f"/api/cards/{card['id']}/position", json={"column_id": columns[1]["id"], "order": 5}, headers=auth_headers)
    detail = client.get(f"/api/boards/{board['id']}", headers=auth_headers).get_json()["data"]
    assert [c["title"] for c in detail["columns"][1]["cards"]] == ["Write copy"]


def test_my_tasks_search_and_filters(client, auth_headers, columns, card):
    client.post(f"/api/columns/{columns[0]['id']}/cards", json={"title": "Other task", "label": "bug"}, headers=auth_headers)
    mine = client.get("/api/cards?assignee=me", headers=auth_headers).get_json()["data"]
    assert len(mine) == 2 and mine[0]["board_name"] == "Launch"
    found = client.get("/api/cards?search=copy", headers=auth_headers).get_json()["data"]
    assert [c["title"] for c in found] == ["Write copy"]
    assert len(client.get("/api/cards?label=bug", headers=auth_headers).get_json()["data"]) == 1
    assert client.get("/api/cards?search=100%25", headers=auth_headers).get_json()["data"] == []


def test_cards_list_rejects_bad_assignee(client, auth_headers):
    assert client.get("/api/cards?assignee=bob", headers=auth_headers).status_code == 400


def test_missing_and_blank_card_title_say_title_is_required(client, auth_headers, columns):  # R5.2
    url = f"/api/columns/{columns[0]['id']}/cards"
    for body in ({}, {"title": "   "}):
        res = client.post(url, json=body, headers=auth_headers)
        assert res.status_code == 400
        assert res.get_json()["error"]["title"] == ["Title is required."]


def test_rename_board_to_empty_returns_400(client, auth_headers, board):  # R3.4
    res = client.patch(f"/api/boards/{board['id']}", json={"name": ""}, headers=auth_headers)
    assert res.status_code == 400
    assert "name" in res.get_json()["error"]
    detail = client.get(f"/api/boards/{board['id']}", headers=auth_headers).get_json()["data"]
    assert detail["name"] == "Launch"


def test_due_date_range_filters(client, auth_headers, columns):  # R8.2
    url = f"/api/columns/{columns[0]['id']}/cards"
    for title, due in (("early", "2026-12-01"), ("mid", "2026-12-15"), ("late", "2026-12-31")):
        client.post(url, json={"title": title, "due_date": due}, headers=auth_headers)

    def titles(query):
        return sorted(c["title"] for c in client.get(f"/api/cards?{query}", headers=auth_headers).get_json()["data"])

    assert titles("due_from=2026-12-10") == ["late", "mid"]
    assert titles("due_to=2026-12-10") == ["early"]
    assert titles("due_from=2026-12-10&due_to=2026-12-20") == ["mid"]
    assert client.get("/api/cards?due_from=not-a-date", headers=auth_headers).status_code == 400
