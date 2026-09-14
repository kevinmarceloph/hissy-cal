"""WSGI shim for the live Render start command.

The service still starts with the Django-era `gunicorn config.wsgi --chdir backend`
(the blueprint's start command doesn't sync — see DEPLOY.md), so the FastAPI (ASGI)
app is exposed as a WSGI callable via a2wsgi instead of switching to uvicorn workers.
Local dev should use uvicorn directly: `python backend/manage.py runserver`.

The bridge is created lazily PER WORKER PROCESS: a2wsgi's ASGIMiddleware starts its
event-loop thread in __init__, and threads don't survive fork — a module-level
instance built in a preloading gunicorn master leaves every worker scheduling onto a
loop that isn't running (requests hang until WORKER TIMEOUT → 500, as seen on Render).
"""
import os

from a2wsgi import ASGIMiddleware

from app.main import app

_bridge = None
_bridge_pid = None


def application(environ, start_response):
    global _bridge, _bridge_pid
    if _bridge is None or _bridge_pid != os.getpid():
        _bridge = ASGIMiddleware(app)
        _bridge_pid = os.getpid()
    return _bridge(environ, start_response)
