#!/usr/bin/env python
"""Django-era entry point, kept as a command shim after the B1 FastAPI port.

The live Render build command still runs `manage.py collectstatic` and
`manage.py migrate` (the blueprint sync is broken — see DEPLOY.md), and docs/habits
reference `manage.py test` and `runserver`. Supported commands:

  migrate        → create the state table if missing (SQLAlchemy create_all)
  collectstatic  → no-op (FastAPI serves the built SPAs straight from their dist dirs)
  test           → run the pytest suite in backend/tests
  runserver      → uvicorn with reload on :8000 (the web/ dev proxy's target)
"""
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND))


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "migrate":
        from app import db
        db.init_db()
        print("migrate: state table ensured")
    elif cmd == "collectstatic":
        print("collectstatic: no-op since B1 (SPAs served from web/dist + frontend/dist)")
    elif cmd == "test":
        sys.exit(subprocess.call(
            [sys.executable, "-m", "pytest", str(BACKEND / "tests"), *sys.argv[2:]],
            cwd=BACKEND,
        ))
    elif cmd == "runserver":
        sys.exit(subprocess.call(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--reload", "--port", "8000"],
            cwd=BACKEND,
        ))
    else:
        sys.exit(f"unknown command {cmd!r} (this shim supports: migrate, collectstatic, test, runserver)")


if __name__ == "__main__":
    main()
