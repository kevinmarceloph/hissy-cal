import os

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

    def test_put_is_last_write_wins_single_row(self):
        self.auth()
        self.client.put("/api/state", {"data": {"v": 1}}, format="json")
        self.client.put("/api/state", {"data": {"v": 2}}, format="json")
        self.assertEqual(self.client.get("/api/state").data["data"], {"v": 2})

    def test_x_api_key_header_is_accepted(self):
        self.client.credentials(HTTP_X_API_KEY=TOKEN)
        self.assertEqual(self.client.get("/api/state").status_code, 200)
