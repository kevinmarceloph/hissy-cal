# Deploying HissyCal to Render

> **Already deployed & live:** https://hissycal.onrender.com — service `srv-d8d3edcm0tmc73dgj37g`, auto-deploys on push to `main`. The checklist below is the from-scratch reference; for day-to-day use [`scripts/render.sh`](scripts/render.sh) (`status` / `deploy` / `logs` / `token`).

A single Render web service runs Django, which serves both the built SPA (via WhiteNoise) and the `/api` endpoints, backed by managed Postgres. One origin, no CORS, one deploy. Everything is described by [`render.yaml`](render.yaml) — you mostly click "Apply".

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
The build command runs automatically, in this order (order matters — the SPA must be built before `collectstatic` gathers it):
1. `cd frontend && npm install && VITE_API_URL=/ npm run build`  *(`npm install`, not `npm ci`, so a drifting transitive optional dep doesn't fail the build)*
2. `pip install -r backend/requirements.txt`
3. `python backend/manage.py collectstatic --noinput`
4. `python backend/manage.py migrate`

Then it starts: `gunicorn config.wsgi --chdir backend --bind 0.0.0.0:$PORT`.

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

## Managing via the Render API (optional)

For driving deploys/logs/env from the terminal instead of the dashboard.

- [ ] Render → avatar → **Account Settings** → **API Keys** → **Create API Key** → copy it.
- [ ] Export it where your shell will load it. Use **`~/.zshenv`** (sourced by *all* zsh shells, including non-interactive ones) rather than `~/.zshrc` (interactive only):
  ```bash
  echo 'export RENDER_API_KEY=rnd_xxxxxxxx' >> ~/.zshenv
  ```
- [ ] Use the wrapper [`scripts/render.sh`](scripts/render.sh):
  ```bash
  ./scripts/render.sh status     # latest deploy status + live URL
  ./scripts/render.sh deploy     # trigger a deploy
  ./scripts/render.sh logs 100   # recent log lines
  ./scripts/render.sh token      # print the API_TOKEN (to paste into ⚙)
  ./scripts/render.sh url|open|env
  ```
  Override the service name with `RENDER_SERVICE=...` if you rename it. Raw API: `https://api.render.com/v1/`, `Authorization: Bearer $RENDER_API_KEY`.

## Good to know (free tier)
- **Cold starts:** the free web service spins down after ~15 min idle; the first request after that takes ~30–60s. Upgrade the service plan to keep it warm.
- **Free Postgres expires** ~90 days after creation (Render policy). Upgrade the DB plan before then, or you'll lose data. Your **Export day** files are a manual backup in the meantime.
- **The token is a single shared secret.** Anyone with the URL *and* token can read/write your calendar. Fine for solo dogfooding. To rotate it: change `API_TOKEN` in Render's Environment tab (no rebuild needed — it's not in the bundle), then re-enter it in ⚙ on each device. Real multi-user auth is the deferred Stage 2 (see [PLAN.md → Collaboration & sync evolution](PLAN.md)).
- **Prefs stay local:** theme, divisions, and day-start hour live in each device's `localStorage` and are not synced.
