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


class ServiceWorkerRouteTests(TestCase):
    """The offline app-shell SW must be served from the origin root (/sw.js), not /static/,
    so its control scope covers the whole app — and without auth, since the browser fetches
    it unauthenticated."""

    def test_serves_sw_from_root_with_js_mime_and_scope_header(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "sw.js").write_text("// sw\n")
            with override_settings(FRONTEND_DIST=Path(d)):
                res = self.client.get("/sw.js")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res["Content-Type"], "text/javascript")
        self.assertEqual(res["Service-Worker-Allowed"], "/")
        self.assertEqual(b"".join(res.streaming_content), b"// sw\n")

    def test_missing_sw_is_404_not_spa_shell(self):
        # The route must not fall through to the SPA catch-all (which would 200 the HTML shell
        # under a JS content-type and break SW registration).
        with tempfile.TemporaryDirectory() as d:
            with override_settings(FRONTEND_DIST=Path(d)):
                res = self.client.get("/sw.js")
        self.assertEqual(res.status_code, 404)
