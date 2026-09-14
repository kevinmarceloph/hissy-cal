from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.gzip import GZipMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import config, db
from .api import router as api_router


def _spa_index(dist):
    """SPA shells are served fresh (no-store) so a deploy switches everyone at once;
    the hashed assets under /static/ carry the long-lived caching instead."""
    path_on_disk = dist / "index.html"
    if not path_on_disk.exists():
        raise HTTPException(status_code=404, detail="index.html")
    return FileResponse(
        path_on_disk, media_type="text/html", headers={"Cache-Control": "no-store"}
    )


def create_app() -> FastAPI:
    if db.engine is None:
        db.configure()

    app = FastAPI(openapi_url=None, docs_url=None, redoc_url=None)
    app.add_middleware(GZipMiddleware, minimum_size=512)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=config.allowed_hosts())
    app.include_router(api_router)

    @app.middleware("http")
    async def static_cache_headers(request, call_next):
        # WhiteNoise's job, ported: Vite-hashed bundles cache forever, the rest briefly.
        response = await call_next(request)
        path = request.url.path
        if path.startswith("/static/") and response.status_code == 200:
            response.headers["Cache-Control"] = (
                "public, max-age=31536000, immutable" if "/assets/" in path
                else "public, max-age=60"
            )
        return response

    # Render's health checker probes HEAD / — Django served HEAD implicitly, FastAPI
    # needs it declared, hence api_route(GET, HEAD) on the page routes.
    @app.api_route("/sw.js", methods=["GET", "HEAD"])
    def service_worker():
        """Serve the service worker from the origin root.

        A service worker only controls URLs beneath its own path, so sw.js must live at
        /sw.js for its scope to cover the whole app. Since W4 this is the KILL-SWITCH
        worker shipped with the new app (web/public/sw.js → dist/sw.js): the retired
        frontend's offline shell would otherwise keep serving old cached pages to
        returning visitors. `no-cache` keeps browsers revalidating it.
        """
        path_on_disk = config.WEB_DIST / "sw.js"
        if not path_on_disk.exists():
            raise HTTPException(status_code=404, detail="sw.js")
        return FileResponse(
            path_on_disk,
            media_type="text/javascript",
            headers={"Service-Worker-Allowed": "/", "Cache-Control": "no-cache"},
        )

    # Each Vite build uses the matching `base`, so the two SPAs' assets never collide.
    app.mount("/static/app", StaticFiles(directory=config.WEB_DIST, check_dir=False))
    app.mount("/static/classic", StaticFiles(directory=config.FRONTEND_DIST, check_dir=False))

    @app.api_route("/{path:path}", methods=["GET", "HEAD"])
    def spa(path: str):
        """SPA fallback: any non-API, non-static route serves the primary app's shell;
        /classic serves the pre-reboot interface."""
        if path == "classic" or path.startswith("classic/"):
            return _spa_index(config.FRONTEND_DIST)
        if path.startswith(("api/", "static/", "classic")):
            raise HTTPException(status_code=404)
        return _spa_index(config.WEB_DIST)

    return app


app = create_app()
