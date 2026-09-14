# Deploying HissyCal to Render

> **Already deployed & live:** https://hissycal.onrender.com — service `srv-d8d3edcm0tmc73dgj37g`, auto-deploys on push to `main`. The checklist below is the from-scratch reference; for day-to-day use the **Render CLI** (`render` — see [Day-to-day ops](#day-to-day-ops) below and [CLAUDE.md](CLAUDE.md#deployment--ops)).

A single Render web service runs the FastAPI backend (Django until Phase B1), which serves both the built SPAs (straight from their `dist/` dirs) and the `/api` endpoints, backed by managed Postgres. One origin, no CORS, one deploy. Everything is described by [`render.yaml`](render.yaml) — you mostly click "Apply".

> **B1 compatibility shims:** the service's live build/start commands are frozen at their Django-era values (the blueprint sync isn't applying — see the callout under [Updating](#updating)). The port therefore keeps both entry points alive: `backend/manage.py` is a command shim (`migrate` → SQLAlchemy `create_all`; `collectstatic` → no-op since the SPAs are served from `dist/` directly) and `backend/config/wsgi.py` exposes the ASGI app as a WSGI callable via `a2wsgi`, so `gunicorn config.wsgi` still boots it. Local dev uses uvicorn (`manage.py runserver`).

## 0. Prerequisites
- [ ] Code is on GitHub (`kevinmarceloph/hissy-cal`, branch `main`) — already pushed.
- [ ] A [Render](https://render.com) account, with GitHub connected (Account → GitHub).
- [ ] (Optional but recommended) Confirm it builds locally first: `cd frontend && VITE_API_URL=/ npm run build` then `cd ../backend && python manage.py test` — both should pass.

## 1. Create the Blueprint
- [ ] Render Dashboard → **New** → **Blueprint**.
- [ ] Select the `hissy-cal` repo. Render detects `render.yaml`.
- [ ] Review the plan it shows: one web service **`hissycal`** + one Postgres **`hissycal-db`** (both free tier). Click **Apply**.
- [ ] Render auto-provisions and sets these env vars for you: `SECRET_KEY` (generated), `API_TOKEN` (generated), `DATABASE_URL` (from the DB), `DEBUG=false`, `ALLOWED_HOSTS=.onrender.com`, `PYTHON_VERSION=3.12`.

## 2. First deploy
The build command runs automatically, in this order:
1. `cd frontend && npm install && VITE_API_URL=/ npm run build`  *(`npm install`, not `npm ci`, so a drifting transitive optional dep doesn't fail the build; frontend's npm `prebuild` hook builds `web/` first)*
2. `pip install -r backend/requirements.txt`
3. `python backend/manage.py collectstatic --noinput`  *(no-op shim since B1 — SPAs are served from `dist/`)*
4. `python backend/manage.py migrate`  *(shim → SQLAlchemy `create_all`, no-op once the table exists)*

Then it starts: `gunicorn config.wsgi --chdir backend --bind 0.0.0.0:$PORT` (a2wsgi-wrapped FastAPI since B1).

- [ ] Watch the deploy logs until you see gunicorn boot ("Listening at …") with no errors.
- [ ] Note the service URL: `https://hissycal-XXXX.onrender.com` (or your custom name).

> If `migrate` ever fails during build (some setups don't expose the DB at build time), move it out of `buildCommand` into the service's **Pre-Deploy Command** field in the Render dashboard. Not needed for the standard blueprint flow.

## 3. Get the token and connect the app
- [ ] In Render → the `hissycal` service → **Environment** → copy the generated **`API_TOKEN`** value.
- [ ] Open the service URL in your browser. The app loads (empty — no `sampleData` in prod).
- [ ] Click the **⚙** button → paste the token into **Sync token** → **Save & reload**. (The token is stored in this device's `localStorage`, never baked into the JS bundle.)

## 4. Smoke test
- [ ] Create an item. Wait ~1s (debounced save), then in DevTools run `localStorage.clear()` and reload → the item **comes back** (proves it loaded from the server, not the cache).
- [ ] From a terminal:
  ```bash
  curl -H "Authorization: Token <API_TOKEN>" https://<your-host>/api/state   # → your blob
  curl -i https://<your-host>/api/state                                       # → 401 (no token)
  ```
- [ ] **Migrate your real data in:** on your local instance click **Export day** for a day worth keeping, then on the deployed app navigate to the target day and **Import day** that file. Items append with fresh ids.

## Updating
- [ ] Push to `main` → Render auto-deploys (build + migrate + restart). No manual step.

> **Blueprint sync is broken for this service:** edits to `render.yaml`'s `buildCommand`/`startCommand` don't reach the live service (and `render services update --build-command` silently no-ops on the yaml-owned field), so the live commands are frozen at their pre-W4/Django-era values. That's why `manage.py` and `config.wsgi` live on as shims (see the callout at the top). If the sync is ever fixed in the dashboard, the yaml commands are kept shim-compatible.

## Day-to-day ops

Drive deploys/logs from the terminal with the official **Render CLI** instead of the dashboard.

- [ ] Install: `brew install render-oss/render/render` (or see https://render.com/docs/cli).
- [ ] Authenticate once: `render login` (browser device flow), then set the workspace: `render workspace set tea-d8d3cte8bjmc739o3clg --confirm` ("K's workspace").
- [ ] **Always pass `-o text` (or `json`) and `--confirm`** — without a TTY the CLI panics trying to start interactive mode. Common commands (service `srv-d8d3edcm0tmc73dgj37g`):
  ```bash
  render deploys list srv-d8d3edcm0tmc73dgj37g -o text --confirm | head   # status of recent deploys
  render logs -r srv-d8d3edcm0tmc73dgj37g --limit 100 -o text --confirm   # recent logs
  render deploys create srv-d8d3edcm0tmc73dgj37g --wait --confirm -o text # manual deploy + wait (normally just push to main)
  ```
  See [CLAUDE.md → Deployment & ops](CLAUDE.md#deployment--ops) for a watch-until-live poll loop. Inspecting/setting service env vars (e.g. `API_TOKEN`) is dashboard- or raw-API-only (`https://api.render.com/v1/`, `Authorization: Bearer <key>`).

## Good to know (free tier)
- **Cold starts:** the free web service spins down after ~15 min idle; the first request after that takes ~30–60s. Upgrade the service plan to keep it warm.
- **Free Postgres expires** ~90 days after creation (Render policy). Upgrade the DB plan before then, or you'll lose data. Your **Export day** files are a manual backup in the meantime.
- **The token is a single shared secret.** Anyone with the URL *and* token can read/write your calendar. Fine for solo dogfooding. To rotate it: change `API_TOKEN` in Render's Environment tab (no rebuild needed — it's not in the bundle), then re-enter it in ⚙ on each device. Real multi-user auth is the deferred Stage 2 (see [PLAN.md → Collaboration & sync evolution](PLAN.md)).
- **Prefs stay local:** theme, divisions, and day-start hour live in each device's `localStorage` and are not synced.
