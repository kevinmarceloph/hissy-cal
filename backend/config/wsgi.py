"""WSGI shim for the live Render start command.

The service still starts with the Django-era `gunicorn config.wsgi --chdir backend`
(the blueprint's start command doesn't sync — see DEPLOY.md), so the FastAPI (ASGI)
app is exposed as a WSGI callable via a2wsgi instead of switching to uvicorn workers.
Local dev should use uvicorn directly: `python backend/manage.py runserver`.
"""
from a2wsgi import ASGIMiddleware

from app.main import app

application = ASGIMiddleware(app)
