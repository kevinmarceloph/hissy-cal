import mimetypes
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # backend/
# Vite build output; the app serves these as the SPA shells + static assets in prod.
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"  # the classic interface (W4: at /classic)
WEB_DIST = BASE_DIR.parent / "web" / "dist"            # the primary app (W4: at /)

# Python's mimetypes doesn't know the PWA manifest extension; browsers reject install
# metadata served as application/octet-stream.
mimetypes.add_type("application/manifest+json", ".webmanifest")


def database_url() -> str:
    """Postgres in prod via DATABASE_URL; sqlite locally."""
    url = os.environ.get("DATABASE_URL") or f"sqlite:///{BASE_DIR / 'db.sqlite3'}"
    # Render hands out postgres:// — SQLAlchemy wants the dialect+driver form.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def allowed_hosts() -> list[str]:
    """Host-header validation, mirroring Django's ALLOWED_HOSTS (".onrender.com" in prod).
    Starlette spells suffix wildcards "*.domain" instead of Django's ".domain"."""
    hosts = ["localhost", "127.0.0.1", "testserver"]
    for h in os.environ.get("ALLOWED_HOSTS", "").split(","):
        h = h.strip()
        if h:
            hosts.append("*" + h if h.startswith(".") else h)
    render_host = os.environ.get("RENDER_EXTERNAL_HOSTNAME")
    if render_host:
        hosts.append(render_host)
    return hosts
