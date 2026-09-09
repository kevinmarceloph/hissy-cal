import os
import tempfile
from pathlib import Path

from django.test import TestCase, override_settings
from rest_framework.test import APITestCase

TOKEN = "test-token"

SAMPLE = {
    "days": {"2026-05-30": {"items": [{"id": "a", "type": "task", "text": "hi", "children": []}]}},
    "holdingItems": [],
    "selectedDate": "2026-05-30",
}


class StateApiTests(APITestCase):
    def setUp(self):
        os.environ["API_TOKEN"] = TOKEN

    def auth(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {TOKEN}")

    def test_get_without_token_is_401(self):
        self.assertEqual(self.client.get("/api/state").status_code, 401)

    def test_get_with_wrong_token_is_401(self):
        self.client.credentials(HTTP_AUTHORIZATION="Token nope")
        self.assertEqual(self.client.get("/api/state").status_code, 401)

    def test_get_empty_returns_nulls(self):
        self.auth()
        res = self.client.get("/api/state")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data, {"data": None, "updated_at": None})

    def test_put_then_get_round_trips_blob(self):
        self.auth()
        put = self.client.put("/api/state", {"data": SAMPLE}, format="json")
        self.assertEqual(put.status_code, 200)
        self.assertIn("updated_at", put.data)
        got = self.client.get("/api/state")
        self.assertEqual(got.data["data"], SAMPLE)

    def test_first_put_on_empty_succeeds_without_base(self):
        self.auth()
        # No row yet → nothing to conflict with, so a base-less PUT is allowed.
        res = self.client.put("/api/state", {"data": {"v": 1}}, format="json")
        self.assertEqual(res.status_code, 200)

    def test_put_with_matching_base_succeeds(self):
        self.auth()
        first = self.client.put("/api/state", {"data": {"v": 1}}, format="json")
        base = first.data["updated_at"]
        second = self.client.put(
            "/api/state", {"data": {"v": 2}, "base_updated_at": base}, format="json"
        )
        self.assertEqual(second.status_code, 200)
        self.assertEqual(self.client.get("/api/state").data["data"], {"v": 2})

    def test_stale_put_is_409_and_returns_current_state(self):
        self.auth()
        first = self.client.put("/api/state", {"data": {"v": 1}}, format="json")
        stale_base = first.data["updated_at"]
        # Another device advances the row past stale_base.
        self.client.put(
            "/api/state", {"data": {"v": 2}, "base_updated_at": stale_base}, format="json"
        )
        # The first device, still on stale_base, must be rejected — not clobber {"v": 2}.
        res = self.client.put(
            "/api/state", {"data": {"v": 3}, "base_updated_at": stale_base}, format="json"
        )
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.data["data"], {"v": 2})
        self.assertEqual(self.client.get("/api/state").data["data"], {"v": 2})

    def test_baseless_put_when_row_exists_is_409(self):
        self.auth()
        self.client.put("/api/state", {"data": {"v": 1}}, format="json")
        # A client that never synced (no base) must not stomp existing server state.
        res = self.client.put("/api/state", {"data": {"v": 2}}, format="json")
        self.assertEqual(res.status_code, 409)

    def test_force_put_overwrites_despite_stale_base(self):
        self.auth()
        first = self.client.put("/api/state", {"data": {"v": 1}}, format="json")
        stale_base = first.data["updated_at"]
        self.client.put(
            "/api/state", {"data": {"v": 2}, "base_updated_at": stale_base}, format="json"
        )
        # "Keep mine": force bypasses the check and overwrites.
        res = self.client.put(
            "/api/state",
            {"data": {"v": 3}, "base_updated_at": stale_base, "force": True},
            format="json",
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.client.get("/api/state").data["data"], {"v": 3})

    def test_x_api_key_header_is_accepted(self):
        self.client.credentials(HTTP_X_API_KEY=TOKEN)
        self.assertEqual(self.client.get("/api/state").status_code, 200)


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


class ScopedApiTests(APITestCase):
    """Phase M0: GET /api/today, POST /api/items, PATCH /api/items/<id> — server-side
    small-op merge into the blob, no base_updated_at required."""

    def setUp(self):
        os.environ["API_TOKEN"] = TOKEN

    def auth(self):
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {TOKEN}")

    def seed(self, data=None):
        self.auth()
        self.client.put("/api/state", {"data": data or NESTED, "force": True}, format="json")

    # ── auth ──
    def test_scoped_endpoints_require_token(self):
        self.assertEqual(self.client.get("/api/today").status_code, 401)
        self.assertEqual(self.client.post("/api/items", {"text": "x"}, format="json").status_code, 401)
        self.assertEqual(self.client.patch("/api/items/a", {"done": True}, format="json").status_code, 401)

    # ── GET /api/today ──
    def test_today_on_empty_state(self):
        self.auth()
        res = self.client.get("/api/today?date=2026-09-09")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["date"], "2026-09-09")
        self.assertEqual(res.data["items"], [])
        self.assertEqual(res.data["inboxCount"], 0)
        self.assertIsNone(res.data["updated_at"])

    def test_today_flattens_requested_day_with_tree_position(self):
        self.seed()
        res = self.client.get("/api/today?date=2026-09-09")
        ids = [i["id"] for i in res.data["items"]]
        self.assertEqual(ids, ["blk", "child", "grandchild", "loose"])
        by_id = {i["id"]: i for i in res.data["items"]}
        self.assertEqual(by_id["child"], {
            "id": "child", "text": "Spec", "type": "task", "state": "todo", "done": False,
            "priority": 2, "startTime": None, "endTime": None, "division": None,
            "parentId": "blk", "depth": 1,
        })
        self.assertTrue(by_id["grandchild"]["done"])          # done state → done
        self.assertTrue(by_id["loose"]["done"])               # cancelled also reads as done
        self.assertEqual(by_id["blk"]["startTime"], "09:00")
        self.assertEqual(res.data["inboxCount"], 1)
        self.assertNotIn("other-day", ids)

    def test_today_without_date_uses_server_default(self):
        self.seed()
        res = self.client.get("/api/today")
        self.assertEqual(res.status_code, 200)
        self.assertRegex(res.data["date"], r"^\d{4}-\d{2}-\d{2}$")

    def test_today_counts_legacy_holding_items_as_inbox(self):
        self.seed({"days": {}, "holdingItems": [{"id": "h1", "type": "task", "text": "old",
                                                 "state": "todo", "priority": 0, "children": []}]})
        res = self.client.get("/api/today?date=2026-09-09")
        self.assertEqual(res.data["inboxCount"], 1)

    # ── POST /api/items ──
    def test_post_creates_state_row_from_nothing(self):
        self.auth()
        res = self.client.post("/api/items", {"text": "first ever", "date": "2026-09-09"}, format="json")
        self.assertEqual(res.status_code, 201)
        self.assertTrue(res.data["id"].startswith("item-"))
        blob = self.client.get("/api/state").data["data"]
        items = blob["days"]["2026-09-09"]["items"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["text"], "first ever")
        self.assertEqual(items[0]["state"], "todo")
        self.assertEqual(items[0]["children"], [])
        self.assertEqual(items[0]["history"][0]["type"], "created")
        self.assertNotIn("expanded", items[0])

    def test_post_appends_to_existing_day_and_sets_fields(self):
        self.seed()
        res = self.client.post("/api/items", {
            "text": "Call plumber", "date": "2026-09-09", "division": "afternoon",
            "startTime": "15:00", "priority": 1, "type": "task",
        }, format="json")
        self.assertEqual(res.status_code, 201)
        items = self.client.get("/api/state").data["data"]["days"]["2026-09-09"]["items"]
        self.assertEqual(items[-1]["id"], res.data["id"])
        self.assertEqual(items[-1]["division"], "afternoon")
        self.assertEqual(items[-1]["startTime"], "15:00")
        self.assertEqual(items[-1]["priority"], 1)
        # existing content untouched
        self.assertEqual(items[0]["id"], "blk")

    def test_post_into_inbox(self):
        self.seed()
        res = self.client.post("/api/items", {"text": "for later", "inbox": True}, format="json")
        self.assertEqual(res.status_code, 201)
        inboxes = self.client.get("/api/state").data["data"]["inboxes"]
        self.assertEqual(inboxes[0]["items"][-1]["text"], "for later")

    def test_post_into_legacy_holding_blob_normalizes_to_inboxes(self):
        self.seed({"days": {}, "holdingItems": [{"id": "h1", "type": "task", "text": "old",
                                                 "state": "todo", "priority": 0, "children": []}]})
        self.client.post("/api/items", {"text": "new", "inbox": True}, format="json")
        blob = self.client.get("/api/state").data["data"]
        self.assertNotIn("holdingItems", blob)
        self.assertEqual([i["text"] for i in blob["inboxes"][0]["items"]], ["old", "new"])
        self.assertEqual(blob["inboxes"][0]["id"], "inbox-default")

    def test_post_without_text_is_400(self):
        self.auth()
        self.assertEqual(self.client.post("/api/items", {"text": "  "}, format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/items", {}, format="json").status_code, 400)

    # ── PATCH /api/items/<id> ──
    def test_patch_done_reaches_deep_nested_item(self):
        self.seed()
        res = self.client.patch("/api/items/grandchild", {"done": False}, format="json")
        self.assertEqual(res.status_code, 200)
        blob = self.client.get("/api/state").data["data"]
        gc = blob["days"]["2026-09-09"]["items"][0]["children"][0]["children"][0]
        self.assertEqual(gc["state"], "todo")

    def test_patch_done_true_and_explicit_state_priority(self):
        self.seed()
        self.client.patch("/api/items/child", {"done": True}, format="json")
        self.client.patch("/api/items/loose", {"state": "doing", "priority": 3}, format="json")
        blob = self.client.get("/api/state").data["data"]
        day = blob["days"]["2026-09-09"]["items"]
        self.assertEqual(day[0]["children"][0]["state"], "done")
        self.assertEqual(day[1]["state"], "doing")
        self.assertEqual(day[1]["priority"], 3)

    def test_patch_text_and_time_clear(self):
        self.seed()
        res = self.client.patch("/api/items/blk", {
            "text": "Deeper work", "startTime": "10:00", "endTime": None,
        }, format="json")
        self.assertEqual(res.status_code, 200)
        blk = self.client.get("/api/state").data["data"]["days"]["2026-09-09"]["items"][0]
        self.assertEqual(blk["text"], "Deeper work")
        self.assertEqual(blk["startTime"], "10:00")
        self.assertNotIn("endTime", blk)

    def test_patch_reaches_inbox_items(self):
        self.seed()
        self.client.patch("/api/items/inb", {"done": True}, format="json")
        inboxes = self.client.get("/api/state").data["data"]["inboxes"]
        self.assertEqual(inboxes[0]["items"][0]["state"], "done")

    def test_patch_unknown_id_is_404(self):
        self.seed()
        self.assertEqual(self.client.patch("/api/items/nope", {"done": True}, format="json").status_code, 404)

    # ── interaction with the full-blob contract ──
    def test_scoped_write_advances_updated_at_so_stale_full_put_conflicts(self):
        self.auth()
        first = self.client.put("/api/state", {"data": NESTED, "force": True}, format="json")
        base = first.data["updated_at"]
        self.client.post("/api/items", {"text": "from widget", "date": "2026-09-09"}, format="json")
        # A full-blob client still holding the pre-widget base must get a 409 (Load
        # latest), not silently clobber the widget's item.
        res = self.client.put("/api/state", {"data": {"v": "stale"}, "base_updated_at": base}, format="json")
        self.assertEqual(res.status_code, 409)
        texts = [i["text"] for i in res.data["data"]["days"]["2026-09-09"]["items"]]
        self.assertIn("from widget", texts)


class ServiceWorkerRouteTests(TestCase):
    """/sw.js must be served from the origin root (scope covers the whole app), without
    auth, and — since W4 — from the NEW app's dist (it's the kill-switch worker that
    retires the classic offline shell)."""

    def test_serves_sw_from_root_with_js_mime_and_scope_header(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "sw.js").write_text("// kill-switch\n")
            with override_settings(WEB_DIST=Path(d)):
                res = self.client.get("/sw.js")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res["Content-Type"], "text/javascript")
        self.assertEqual(res["Service-Worker-Allowed"], "/")
        self.assertEqual(b"".join(res.streaming_content), b"// kill-switch\n")

    def test_missing_sw_is_404_not_spa_shell(self):
        # The route must not fall through to the SPA catch-all (which would 200 the HTML shell
        # under a JS content-type and break SW registration).
        with tempfile.TemporaryDirectory() as d:
            with override_settings(WEB_DIST=Path(d)):
                res = self.client.get("/sw.js")
        self.assertEqual(res.status_code, 404)


class SpaRoutingTests(TestCase):
    """W4: the primary app serves at / (and any non-API deep link); the classic
    interface stays reachable at /classic. Shells are no-store so deploys switch
    everyone immediately."""

    def _dists(self):
        d = tempfile.TemporaryDirectory()
        web = Path(d.name) / "web"
        classic = Path(d.name) / "classic"
        web.mkdir()
        classic.mkdir()
        (web / "index.html").write_text("<html>NEW APP</html>")
        (classic / "index.html").write_text("<html>CLASSIC</html>")
        return d, web, classic

    def test_root_and_deep_links_serve_the_new_app(self):
        d, web, classic = self._dists()
        with d, override_settings(WEB_DIST=web, FRONTEND_DIST=classic):
            for url in ("/", "/some/deep/link"):
                res = self.client.get(url)
                self.assertEqual(res.status_code, 200, url)
                self.assertIn(b"NEW APP", b"".join(res.streaming_content))
                self.assertEqual(res["Cache-Control"], "no-store")

    def test_classic_serves_the_old_interface(self):
        d, web, classic = self._dists()
        with d, override_settings(WEB_DIST=web, FRONTEND_DIST=classic):
            for url in ("/classic", "/classic/", "/classic/anything"):
                res = self.client.get(url)
                self.assertEqual(res.status_code, 200, url)
                self.assertIn(b"CLASSIC", b"".join(res.streaming_content))

    def test_api_and_static_do_not_fall_through_to_the_shell(self):
        d, web, classic = self._dists()
        with d, override_settings(WEB_DIST=web, FRONTEND_DIST=classic):
            self.assertEqual(self.client.get("/api/state").status_code, 401)  # auth, not HTML
