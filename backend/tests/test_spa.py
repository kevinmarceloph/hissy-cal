"""/sw.js + SPA-shell routing (W4 contract), ported to the FastAPI app (Phase B1)."""


def _dists(tmp_path):
    web = tmp_path / "web-dist"
    classic = tmp_path / "classic-dist"
    web.mkdir()
    classic.mkdir()
    (web / "index.html").write_text("<html>NEW APP</html>")
    (classic / "index.html").write_text("<html>CLASSIC</html>")
    return web, classic


# ── /sw.js: served from the origin root (scope covers the whole app), no auth ──

def test_serves_sw_from_root_with_js_mime_and_scope_header(tmp_path, make_app):
    web, classic = _dists(tmp_path)
    (web / "sw.js").write_text("// kill-switch\n")
    client = make_app(web_dist=web, frontend_dist=classic)
    res = client.get("/sw.js")
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/javascript")
    assert res.headers["service-worker-allowed"] == "/"
    assert res.headers["cache-control"] == "no-cache"
    assert res.text == "// kill-switch\n"


def test_missing_sw_is_404_not_spa_shell(tmp_path, make_app):
    # The route must not fall through to the SPA catch-all (which would 200 the HTML
    # shell under a JS content-type and break SW registration).
    web, classic = _dists(tmp_path)
    client = make_app(web_dist=web, frontend_dist=classic)
    assert client.get("/sw.js").status_code == 404


# ── SPA shells: primary app at / and deep links, classic at /classic ──────────

def test_root_and_deep_links_serve_the_new_app(tmp_path, make_app):
    web, classic = _dists(tmp_path)
    client = make_app(web_dist=web, frontend_dist=classic)
    for url in ("/", "/some/deep/link"):
        res = client.get(url)
        assert res.status_code == 200, url
        assert "NEW APP" in res.text
        assert res.headers["cache-control"] == "no-store"


def test_classic_serves_the_old_interface(tmp_path, make_app):
    web, classic = _dists(tmp_path)
    client = make_app(web_dist=web, frontend_dist=classic)
    for url in ("/classic", "/classic/", "/classic/anything"):
        res = client.get(url)
        assert res.status_code == 200, url
        assert "CLASSIC" in res.text


def test_api_and_static_do_not_fall_through_to_the_shell(tmp_path, make_app):
    web, classic = _dists(tmp_path)
    client = make_app(web_dist=web, frontend_dist=classic)
    assert client.get("/api/state").status_code == 401  # auth, not HTML
    assert client.get("/api/unknown").status_code == 404
    assert client.get("/static/nope/x.js").status_code == 404


# ── static assets: served from the dist dirs with WhiteNoise-style caching ────

def test_static_assets_served_with_cache_headers(tmp_path, make_app):
    web, classic = _dists(tmp_path)
    assets = web / "assets"
    assets.mkdir()
    (assets / "index-Abc123.js").write_text("console.log(1)")
    (web / "manifest.webmanifest").write_text("{}")
    client = make_app(web_dist=web, frontend_dist=classic)

    hashed = client.get("/static/app/assets/index-Abc123.js")
    assert hashed.status_code == 200
    assert hashed.headers["cache-control"] == "public, max-age=31536000, immutable"

    manifest = client.get("/static/app/manifest.webmanifest")
    assert manifest.status_code == 200
    assert manifest.headers["content-type"].startswith("application/manifest+json")
    assert manifest.headers["cache-control"] == "public, max-age=60"
