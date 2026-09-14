# HissyCal

A calendar interface that doesn't suck.

The core idea: scheduling your day should feel as fluid as writing a bulleted list, not like fighting a grid of boxes. HissyCal layers a Workflowy-style nested bullet list on top of a vertical timeline, with division bands, context blocks, drag-and-drop nesting, and keyboard-first editing.

## Running the frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. State auto-saves to localStorage. Use **Export day** / **Import day** to move a day's items between instances (e.g. local → prod).

```bash
npm run test:run   # run test suite
npm run build      # type-check (tsc -b) + production build
```

## Running the backend (optional)

A FastAPI backend (`backend/`, SQLAlchemy; Django until Phase B1) persists state server-side. The frontend is local-only unless `VITE_API_URL` is set.

```bash
cd backend
python3.12 -m venv .venv && source .venv/bin/activate   # 3.12+
pip install -r requirements-dev.txt
API_TOKEN=dev python manage.py migrate      # create the state table (sqlite locally)
API_TOKEN=dev python manage.py runserver    # uvicorn with reload on :8000

# then, against it:
cd ../frontend && VITE_API_URL=http://localhost:8000/ npm run dev
```

(`manage.py` is a thin command shim kept from the Django era — `migrate` / `collectstatic` / `test` / `runserver` — because the deployed build command still calls it; see [DEPLOY.md](DEPLOY.md).)

Enter the token (`dev`) in the ⚙ settings panel. `GET/PUT /api/state` stores the whole state blob (last-write-wins), gated by a shared `API_TOKEN`.

## Deploying (Render, single service)

`render.yaml` defines one web service (the backend serves the built SPA + `/api`) plus managed Postgres. Connect the repo on Render and apply the blueprint; `SECRET_KEY`/`API_TOKEN` are generated. Then open the URL, enter the token in ⚙, and import a day.

See [DEPLOY.md](DEPLOY.md) for the step-by-step checklist.

## Docs

| File | Contents |
|---|---|
| [SPEC.md](SPEC.md) | Product model: core concepts, data model, key architecture decisions |
| [PLAN.md](PLAN.md) | Implementation phases, roadmap, vision, open questions |
| [TESTING.md](TESTING.md) | Use cases with acceptance criteria, testing strategy |
| [CLAUDE.md](CLAUDE.md) | Dev instructions: component tree, code style, workflow rules |

## Project structure

```
hissy-cal/
  README.md
  SPEC.md
  PLAN.md
  TESTING.md
  CLAUDE.md
  frontend/         ← Vite + React + TypeScript
    src/
      types.ts      ← data model
      store.ts      ← all state + actions
      utils.ts      ← time math, division config
      App.tsx       ← root layout + drag context
      components/   ← UI components
```

## Status

Frontend POC — keyboard-first editing, drag-and-drop nesting, time entry, division bands, holding area, test suite. Backend (FastAPI since Phase B1; originally Django/DRF) + day export/import landed in Phase 9 and is **deployed live at https://hissycal.onrender.com** (Render single-service); backend sync is feature-flagged via `VITE_API_URL`. See [DEPLOY.md](DEPLOY.md).
