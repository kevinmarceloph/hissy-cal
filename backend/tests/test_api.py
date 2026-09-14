"""Port of the Django-era state + scoped endpoint tests (Phase B1) — the API contract
must survive the framework swap byte-for-byte where clients can observe it."""

AUTH = {"Authorization": "Token test-token"}

SAMPLE = {
    "days": {"2026-05-30": {"items": [{"id": "a", "type": "task", "text": "hi", "children": []}]}},
    "holdingItems": [],
    "selectedDate": "2026-05-30",
}


# ── /api/state ─────────────────────────────────────────────────────────────────

def test_get_without_token_is_401(client):
    assert client.get("/api/state").status_code == 401


def test_get_with_wrong_token_is_401(client):
    assert client.get("/api/state", headers={"Authorization": "Token nope"}).status_code == 401


def test_get_empty_returns_nulls(client):
    res = client.get("/api/state", headers=AUTH)
    assert res.status_code == 200
    assert res.json() == {"data": None, "updated_at": None}


def test_put_then_get_round_trips_blob(client):
    put = client.put("/api/state", json={"data": SAMPLE}, headers=AUTH)
    assert put.status_code == 200
    assert "updated_at" in put.json()
    got = client.get("/api/state", headers=AUTH)
    assert got.json()["data"] == SAMPLE


def test_first_put_on_empty_succeeds_without_base(client):
    # No row yet → nothing to conflict with, so a base-less PUT is allowed.
    res = client.put("/api/state", json={"data": {"v": 1}}, headers=AUTH)
    assert res.status_code == 200


def test_put_with_matching_base_succeeds(client):
    first = client.put("/api/state", json={"data": {"v": 1}}, headers=AUTH)
    base = first.json()["updated_at"]
    second = client.put(
        "/api/state", json={"data": {"v": 2}, "base_updated_at": base}, headers=AUTH
    )
    assert second.status_code == 200
    assert client.get("/api/state", headers=AUTH).json()["data"] == {"v": 2}


def test_stale_put_is_409_and_returns_current_state(client):
    first = client.put("/api/state", json={"data": {"v": 1}}, headers=AUTH)
    stale_base = first.json()["updated_at"]
    # Another device advances the row past stale_base.
    client.put("/api/state", json={"data": {"v": 2}, "base_updated_at": stale_base}, headers=AUTH)
    # The first device, still on stale_base, must be rejected — not clobber {"v": 2}.
    res = client.put(
        "/api/state", json={"data": {"v": 3}, "base_updated_at": stale_base}, headers=AUTH
    )
    assert res.status_code == 409
    assert res.json()["data"] == {"v": 2}
    assert client.get("/api/state", headers=AUTH).json()["data"] == {"v": 2}


def test_baseless_put_when_row_exists_is_409(client):
    client.put("/api/state", json={"data": {"v": 1}}, headers=AUTH)
    # A client that never synced (no base) must not stomp existing server state.
    res = client.put("/api/state", json={"data": {"v": 2}}, headers=AUTH)
    assert res.status_code == 409


def test_force_put_overwrites_despite_stale_base(client):
    first = client.put("/api/state", json={"data": {"v": 1}}, headers=AUTH)
    stale_base = first.json()["updated_at"]
    client.put("/api/state", json={"data": {"v": 2}, "base_updated_at": stale_base}, headers=AUTH)
    # "Keep mine": force bypasses the check and overwrites.
    res = client.put(
        "/api/state",
        json={"data": {"v": 3}, "base_updated_at": stale_base, "force": True},
        headers=AUTH,
    )
    assert res.status_code == 200
    assert client.get("/api/state", headers=AUTH).json()["data"] == {"v": 3}


def test_x_api_key_header_is_accepted(client):
    assert client.get("/api/state", headers={"X-API-Key": "test-token"}).status_code == 200


# ── Scoped endpoints (Phase M0) ────────────────────────────────────────────────

NESTED = {
    "days": {
        "2026-09-09": {"items": [
            {"id": "blk", "type": "block", "text": "Deep work", "division": "morning",
             "startTime": "09:00", "endTime": "12:00", "state": "todo", "priority": 0,
             "children": [
                 {"id": "child", "type": "task", "text": "Spec", "state": "todo", "priority": 2,
                  "children": [
                      {"id": "grandchild", "type": "task", "text": "Deep spec", "state": "done",
                       "priority": 0, "children": []},
                  ]},
             ]},
            {"id": "loose", "type": "task", "text": "Loose", "state": "cancelled", "priority": 0,
             "children": []},
        ]},
        "2026-09-10": {"items": [
            {"id": "other-day", "type": "task", "text": "Elsewhere", "state": "todo",
             "priority": 0, "children": []},
        ]},
    },
    "inboxes": [
        {"id": "inbox-default", "name": "Inbox", "items": [
            {"id": "inb", "type": "task", "text": "Waiting", "state": "todo", "priority": 0,
             "children": []},
        ]},
    ],
    "settings": {"divisions": [], "categories": [], "dayStartHour": 6},
}


def seed(client, data=None):
    client.put("/api/state", json={"data": data or NESTED, "force": True}, headers=AUTH)


def test_scoped_endpoints_require_token(client):
    assert client.get("/api/today").status_code == 401
    assert client.post("/api/items", json={"text": "x"}).status_code == 401
    assert client.patch("/api/items/a", json={"done": True}).status_code == 401


def test_today_on_empty_state(client):
    res = client.get("/api/today?date=2026-09-09", headers=AUTH)
    assert res.status_code == 200
    body = res.json()
    assert body["date"] == "2026-09-09"
    assert body["items"] == []
    assert body["inboxCount"] == 0
    assert body["updated_at"] is None


def test_today_flattens_requested_day_with_tree_position(client):
    seed(client)
    res = client.get("/api/today?date=2026-09-09", headers=AUTH)
    items = res.json()["items"]
    assert [i["id"] for i in items] == ["blk", "child", "grandchild", "loose"]
    by_id = {i["id"]: i for i in items}
    assert by_id["child"] == {
        "id": "child", "text": "Spec", "type": "task", "state": "todo", "done": False,
        "priority": 2, "startTime": None, "endTime": None, "division": None,
        "parentId": "blk", "depth": 1,
    }
    assert by_id["grandchild"]["done"]          # done state → done
    assert by_id["loose"]["done"]               # cancelled also reads as done
    assert by_id["blk"]["startTime"] == "09:00"
    assert res.json()["inboxCount"] == 1
    assert "other-day" not in by_id


def test_today_without_date_uses_server_default(client):
    import re
    seed(client)
    res = client.get("/api/today", headers=AUTH)
    assert res.status_code == 200
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", res.json()["date"])


def test_today_counts_legacy_holding_items_as_inbox(client):
    seed(client, {"days": {}, "holdingItems": [{"id": "h1", "type": "task", "text": "old",
                                                "state": "todo", "priority": 0, "children": []}]})
    res = client.get("/api/today?date=2026-09-09", headers=AUTH)
    assert res.json()["inboxCount"] == 1


def test_post_creates_state_row_from_nothing(client):
    res = client.post("/api/items", json={"text": "first ever", "date": "2026-09-09"}, headers=AUTH)
    assert res.status_code == 201
    assert res.json()["id"].startswith("item-")
    blob = client.get("/api/state", headers=AUTH).json()["data"]
    items = blob["days"]["2026-09-09"]["items"]
    assert len(items) == 1
    assert items[0]["text"] == "first ever"
    assert items[0]["state"] == "todo"
    assert items[0]["children"] == []
    assert items[0]["history"][0]["type"] == "created"
    assert "expanded" not in items[0]


def test_post_appends_to_existing_day_and_sets_fields(client):
    seed(client)
    res = client.post("/api/items", json={
        "text": "Call plumber", "date": "2026-09-09", "division": "afternoon",
        "startTime": "15:00", "priority": 1, "type": "task",
    }, headers=AUTH)
    assert res.status_code == 201
    items = client.get("/api/state", headers=AUTH).json()["data"]["days"]["2026-09-09"]["items"]
    assert items[-1]["id"] == res.json()["id"]
    assert items[-1]["division"] == "afternoon"
    assert items[-1]["startTime"] == "15:00"
    assert items[-1]["priority"] == 1
    # existing content untouched
    assert items[0]["id"] == "blk"


def test_post_into_inbox(client):
    seed(client)
    res = client.post("/api/items", json={"text": "for later", "inbox": True}, headers=AUTH)
    assert res.status_code == 201
    inboxes = client.get("/api/state", headers=AUTH).json()["data"]["inboxes"]
    assert inboxes[0]["items"][-1]["text"] == "for later"


def test_post_into_legacy_holding_blob_normalizes_to_inboxes(client):
    seed(client, {"days": {}, "holdingItems": [{"id": "h1", "type": "task", "text": "old",
                                                "state": "todo", "priority": 0, "children": []}]})
    client.post("/api/items", json={"text": "new", "inbox": True}, headers=AUTH)
    blob = client.get("/api/state", headers=AUTH).json()["data"]
    assert "holdingItems" not in blob
    assert [i["text"] for i in blob["inboxes"][0]["items"]] == ["old", "new"]
    assert blob["inboxes"][0]["id"] == "inbox-default"


def test_post_without_text_is_400(client):
    assert client.post("/api/items", json={"text": "  "}, headers=AUTH).status_code == 400
    assert client.post("/api/items", json={}, headers=AUTH).status_code == 400


def test_patch_done_reaches_deep_nested_item(client):
    seed(client)
    res = client.patch("/api/items/grandchild", json={"done": False}, headers=AUTH)
    assert res.status_code == 200
    blob = client.get("/api/state", headers=AUTH).json()["data"]
    gc = blob["days"]["2026-09-09"]["items"][0]["children"][0]["children"][0]
    assert gc["state"] == "todo"


def test_patch_done_true_and_explicit_state_priority(client):
    seed(client)
    client.patch("/api/items/child", json={"done": True}, headers=AUTH)
    client.patch("/api/items/loose", json={"state": "doing", "priority": 3}, headers=AUTH)
    day = client.get("/api/state", headers=AUTH).json()["data"]["days"]["2026-09-09"]["items"]
    assert day[0]["children"][0]["state"] == "done"
    assert day[1]["state"] == "doing"
    assert day[1]["priority"] == 3


def test_patch_text_and_time_clear(client):
    seed(client)
    res = client.patch("/api/items/blk", json={
        "text": "Deeper work", "startTime": "10:00", "endTime": None,
    }, headers=AUTH)
    assert res.status_code == 200
    blk = client.get("/api/state", headers=AUTH).json()["data"]["days"]["2026-09-09"]["items"][0]
    assert blk["text"] == "Deeper work"
    assert blk["startTime"] == "10:00"
    assert "endTime" not in blk


def test_patch_reaches_inbox_items(client):
    seed(client)
    client.patch("/api/items/inb", json={"done": True}, headers=AUTH)
    inboxes = client.get("/api/state", headers=AUTH).json()["data"]["inboxes"]
    assert inboxes[0]["items"][0]["state"] == "done"


def test_patch_unknown_id_is_404(client):
    seed(client)
    assert client.patch("/api/items/nope", json={"done": True}, headers=AUTH).status_code == 404


def test_scoped_write_advances_updated_at_so_stale_full_put_conflicts(client):
    first = client.put("/api/state", json={"data": NESTED, "force": True}, headers=AUTH)
    base = first.json()["updated_at"]
    client.post("/api/items", json={"text": "from widget", "date": "2026-09-09"}, headers=AUTH)
    # A full-blob client still holding the pre-widget base must get a 409 (Load
    # latest), not silently clobber the widget's item.
    res = client.put("/api/state", json={"data": {"v": "stale"}, "base_updated_at": base}, headers=AUTH)
    assert res.status_code == 409
    texts = [i["text"] for i in res.json()["data"]["days"]["2026-09-09"]["items"]]
    assert "from widget" in texts
