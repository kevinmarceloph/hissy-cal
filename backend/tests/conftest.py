import os

import pytest
from fastapi.testclient import TestClient

os.environ["API_TOKEN"] = "test-token"


@pytest.fixture()
def make_app(tmp_path, monkeypatch):
    """A fresh app on a fresh sqlite file; optionally point the SPA dists at tmp dirs."""
    def make(web_dist=None, frontend_dist=None):
        from app import config, db
        if web_dist is not None:
            monkeypatch.setattr(config, "WEB_DIST", web_dist)
        if frontend_dist is not None:
            monkeypatch.setattr(config, "FRONTEND_DIST", frontend_dist)
        db.configure(f"sqlite:///{tmp_path / 'test.db'}")
        db.init_db()
        from app.main import create_app
        return TestClient(create_app())

    return make


@pytest.fixture()
def client(make_app):
    return make_app()
