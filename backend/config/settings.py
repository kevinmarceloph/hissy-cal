import os
from pathlib import Path

import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent
# Vite build output; Django serves it as the SPA shell + static assets in prod.
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"   # the classic interface (W4: at /classic)
WEB_DIST = BASE_DIR.parent / "web" / "dist"             # the primary app (W4: at /)

# SECRET_KEY is overridden in prod via env; the fallback only keeps local/test runnable.
SECRET_KEY = os.environ.get("SECRET_KEY", "dev-insecure-key-do-not-use-in-prod")
DEBUG = os.environ.get("DEBUG", "false").lower() == "true"

ALLOWED_HOSTS = [h for h in os.environ.get("ALLOWED_HOSTS", "").split(",") if h]
ALLOWED_HOSTS += ["localhost", "127.0.0.1"]
# Render injects the external hostname at runtime.
RENDER_HOST = os.environ.get("RENDER_EXTERNAL_HOSTNAME")
if RENDER_HOST:
    ALLOWED_HOSTS.append(RENDER_HOST)

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "django.contrib.staticfiles",
    "rest_framework",
    "state",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        # Serve the built index.html as the SPA shell when it exists (prod build).
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {"context_processors": []},
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# Postgres in prod via DATABASE_URL; sqlite locally (frontend usually runs against vite).
DATABASES = {
    "default": dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
        conn_max_age=600,
    )
}

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["state.auth.SharedTokenAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
}

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
# WhiteNoise doesn't know the PWA manifest extension; serve it with the spec MIME so browsers
# honor the install metadata (otherwise it's application/octet-stream → rejected by some).
WHITENOISE_MIMETYPES = {".webmanifest": "application/manifest+json"}
# Collect both built SPAs into STATIC_ROOT for WhiteNoise, namespaced so their files
# never collide: the primary app under /static/app/, the classic one under
# /static/classic/ (each Vite build uses the matching `base`).
STATICFILES_DIRS = [
    *([("app", WEB_DIST)] if WEB_DIST.exists() else []),
    *([("classic", FRONTEND_DIST)] if FRONTEND_DIST.exists() else []),
]
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
