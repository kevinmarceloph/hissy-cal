# HissyCal — Claude Code Instructions

## Project Overview

HissyCal is a local-first calendar: the **deployed web app lives in `web/`** (React + TS + Vite on `hissycal-shared` — the Phase W reboot), with the pre-reboot interface (`frontend/`, Tailwind + dnd-kit) kept reachable at `/classic`. A FastAPI backend (`backend/`, Django until Phase B1) syncs the state blob; native mobile apps + widgets + watch live in `mobile/`.

- [`SPEC.md`](SPEC.md) — product model (core concepts, data model, architecture decisions)
- [`PLAN.md`](PLAN.md) — implementation phases, roadmap, future items, vision
- [`TESTING.md`](TESTING.md) — use cases with acceptance criteria, testing strategy

## Working Directory

Frontend work lives in `frontend/`. Type-check + build with `npm run build` (`tsc -b && vite build`) — prefer this over `npx tsc --noEmit`, which uses the lenient root config and misses `noUnusedLocals` errors that fail the real build/deploy. Run tests with `npm run test:run`.

The FastAPI backend lives in `backend/` (Phase 9, ported from Django in B1). It's optional for frontend work: the app is local-only (localStorage + `sampleData`) unless `VITE_API_URL` is set. Backend deps install into `backend/.venv` (Python 3.12+, `pip install -r backend/requirements-dev.txt`); run its tests with `python backend/manage.py test` (a shim around pytest — plain `pytest` from `backend/` works too). See [README.md](README.md) for running both together and the Render deploy.

## Deployment & ops

Deployed live at **https://hissycal.onrender.com** — Render single service (the backend serves the `web/` SPA at `/`, the classic `frontend/` at `/classic`, `/api`, + Postgres), service `srv-d8d3edcm0tmc73dgj37g`, **auto-deploys on push to `main`**. Config in [`render.yaml`](render.yaml); full guide in [DEPLOY.md](DEPLOY.md).

- Manage with the official **Render CLI** (`render`, installed via Homebrew). Auth is a one-time `render login` (device flow); the active workspace is **K's workspace** (`tea-d8d3cte8bjmc739o3clg`). **Always pass `-o text` (or `json`) and `--confirm`** — bare commands panic without a TTY (they default to interactive mode).
  - **Deploy status:** `render deploys list srv-d8d3edcm0tmc73dgj37g -o text --confirm | head`
  - **Watch the in-flight deploy until it goes live** (push to `main` auto-triggers the deploy; this polls it):
    ```sh
    while :; do s=$(render deploys list srv-d8d3edcm0tmc73dgj37g -o json --confirm \
      | python3 -c "import sys,json;print(json.load(sys.stdin)[0]['status'])"); echo "$s"; \
      [ "$s" = live ] && break; case "$s" in *failed|canceled|deactivated) break;; esac; sleep 10; done
    ```
  - **Logs:** `render logs -r srv-d8d3edcm0tmc73dgj37g --limit 100 -o text --confirm`
  - **Manual deploy + wait** (rarely needed — normally just push to `main`): `render deploys create srv-d8d3edcm0tmc73dgj37g --wait --confirm -o text`. Inspecting/setting service env vars is dashboard- or raw-API-only (`https://api.render.com/v1/`).
- The render build uses `npm install` (not `npm ci`) to tolerate transitive optional-dep lock drift.
- **The service's live build command is the pre-W4 one** (render.yaml's blueprint sync isn't applying, and `render services update --build-command` silently no-ops on the yaml-owned field). The `web/` build therefore rides frontend's npm **`prebuild` hook** (frontend/package.json), which the old command's `npm run build` triggers. If the blueprint sync is ever fixed in the dashboard, web builds twice (idempotent) — the hook can then be dropped.

## Architecture

### Component structure

```
src/
  types.ts              ← CalendarItem, DayData, AppState, Division, DayTemplate
  utils.ts              ← time math, parse*, DEFAULT_DIVISIONS, divisionBg, flatDayOrder, newId, clone/strip/view-state helpers
  sampleData.ts         ← demo state (local-only fallback; not used when backend-enabled)
  api/
    state.ts            ← backend client: isBackendEnabled, fetchState/saveState, token (Phase 9)
  store.ts              ← useCalendarStore: all state + all actions; backend hydrate + debounced PUT
  hooks/
    useTheme.ts         ← theme pref (default/dark/soft); shared hissycal-prefs-v1 blob
    useSettings.ts      ← user division config + day-start hour; same prefs blob
    usePullToRefresh.ts ← touch pull-to-refresh on a scroll container (DayView + FlowView)
  context/
    ItemCallbacks.tsx   ← React context: callbacks + drag state (avoids prop drilling)
  App.tsx               ← DndContext, drag handlers, ItemCallbacks provider, layout shell, sidebar resize
  components/
    DayView.tsx         ← division grouping, scroll-to-now / day-start scroll, now-zone detection
    FlowView.tsx        ← Phase 18 "Flow": continuous scroll of days from today onwards; sticky day headers, growing window, interaction retargets selectedDate
    Division.tsx        ← band wrapper (user-configured), color-derived bg, always visible, drop target; optional per-day id suffix (Flow)
    SettingsPanel.tsx   ← ⚙ modal: edit divisions (add/remove/reorder/rename/recolor/times) + day-start hour
    RescheduleModal.tsx ← ⋯-menu "Re-schedule": today's divisions (past = striped) + calendar/text date + optional division; portaled to body
    CalendarItem.tsx    ← drag shell for ALL types: block accent line/droppable/data-blockid, duration lines, children loop
    ItemRow.tsx         ← header row for ALL types: bullet (block = spacer), time gutter, text/inline-edit, priority badge, expand toggle
    RowQuickActions.tsx ← hover buttons at the row's right edge: Move to Inbox/Today, Re-schedule
    SplitDropZone.tsx   ← shared "beside / inside" dual-target drop zone
    DurationLine.tsx    ← never rendered directly; only BULLET_SIZE/LINE_WIDTH constants imported
    HoldingArea.tsx     ← holding panel, SortableContext, CalendarItemComponent + SplitDropZone
    TimeField.tsx       ← combined time input (start-end or start-only); Left/Right nav
    ItemMenu.tsx        ← context menu (type picker, complete, re-schedule)
    AddItemRow.tsx      ← "add item" row
```

Shared core (M1b, `packages/shared/`) — platform-neutral TS source (no build step), consumed via
`file:` dependencies by `frontend/` and `mobile/`:

```
packages/shared/src/
  types.ts     ← the data model (CalendarItem, DayData, AppState, …) — moved verbatim from frontend
  utils.ts     ← time math, prefix/time parsers, tree + visual-order helpers, newId (Hermes-safe), view-state eviction, setDayStartHourProvider seam
  api.ts       ← createStateApi({baseUrl, token}) — the blob-sync client + SyncDocument/SaveConflictError
  bandLogic.ts ← the band drag engine (flatten/span/compact, resolveDrop, applyBandsDrop) — worklet-safe, all clients share it
  bands.ts     ← day/inbox ↔ band mapping (Anytime band ALWAYS emitted — drop-commit layout invariant)
  parse.ts     ← quick-add/edit prefix pipeline (type/priority/time in either order)
```

`frontend/src/types.ts` and `frontend/src/utils.ts` are re-export shims (web-only CSS/localStorage
helpers stay there), so component imports never changed.

Mobile app (M1b, `mobile/`) — Expo/React Native client, dark-first, reduced surface:

```
mobile/src/
  drag/DragList.tsx   ← worklet drag UI over the shared band engine (M1a spike productionized: hysteresis, generation guard, post-render retirement)
  store.ts            ← useCalendarStore: AsyncStorage-first + blob sync (hydrate → debounced PUT → 409 banner)
  components/         ← Sheet, ItemSheet (edit), AddSheet (quick add + hissycal://add), SettingsSheet (URL/token)
  snapshot.ts         ← pure builder of the compact today-document (matches GET /api/today rows)
  native/widgetSnapshot.ts ← JSON-stringifies the snapshot into the native widget bridge
modules/hissycal-widget/  ← local Expo module (Android + iOS): snapshot bridge (SharedPreferences / App Group + WidgetCenter reload) +
                            RemoteViews home-screen widget (list + ＋ → hissycal://add) +
                            requestPinWidget; JS shim no-ops in Expo Go/iOS. Survives prebuild —
                            the generated mobile/android/ stays gitignored.
```

Run `npm run test` (vitest) and `npx tsc --noEmit` in `mobile/`; dev-run with `npx expo start`
(Expo Go). `EXPO_PUBLIC_API_URL` / `EXPO_PUBLIC_API_TOKEN` set dev-time sync defaults.
iOS native builds: `npx expo run:ios` (needs `LANG=en_US.UTF-8` for pod install in
non-interactive shells). The WidgetKit widget lives in `mobile/targets/widget/`, the watch app in `mobile/targets/watch/`
and its complication in `mobile/targets/watch-widget/` (all via `@bacons/apple-targets`; the
phone pushes {snapshot, config} to the watch over WCSession); `mobile/patches/` + `plugins/withXcode26Fixes.js` carry the Xcode 26.2
compatibility fixes for expo-modules-jsi — drop when Expo catches up.

Web reboot (Phase W, `web/`) — fresh Vite + React + TS client on `hissycal-shared`, dark-first,
no Tailwind/themes, fresh storage keys, no legacy migrations. **W1–W3 shipped**: pure ops in
web/src/ops.ts (vitest: `npm run test`), sync store, inline editing + keyboard suite, desktop
edit sheet, hover actions, pointer drag on the shared band engine (drag/useBandDrag.ts),
settings tree (SettingsPanel.tsx: divisions/categories/day-start), Vacuum review modal
(VacuumModal.tsx). **W4: `web/` is the deployed app** (built with base /static/app/); classic
stays at /classic (base /static/classic/); /sw.js is the kill-switch worker in web/public/; Dev: `npm run dev` in `web/` ("web dev" in launch.json; `/api` proxies to a
local backend on :8000).

Backend (Phase 9, FastAPI since B1, `backend/`):

```
backend/
  app/
    main.py             ← create_app: middleware (gzip, trusted-host, static cache headers),
                          /sw.js, /static mounts (served straight from web/dist + frontend/dist),
                          SPA catch-all (/ → web, /classic → frontend)
    api.py              ← /api/state GET/PUT (409 optimistic concurrency) + M0 scoped endpoints:
                          GET /api/today, POST /api/items, PATCH /api/items/<id> — server-side
                          merge into the blob under SELECT…FOR UPDATE
    db.py               ← SQLAlchemy engine + CalendarState (Django-era table name kept:
                          state_calendarstate), DRF-compatible Z-suffix timestamp helpers
    auth.py             ← shared-token dependency (Authorization: Token … / X-API-Key)
    blob.py             ← pure blob helpers (normalize/flatten/find/new_item)
    config.py           ← env-driven paths, DATABASE_URL normalization, allowed hosts
  config/wsgi.py        ← a2wsgi shim: the live start command is still `gunicorn config.wsgi`
  manage.py             ← command shim (migrate/collectstatic/test/runserver) — the live build
                          command still calls it; blueprint sync is broken (see DEPLOY.md)
  tests/                ← pytest suite (run via manage.py test, or pytest from backend/)
  requirements.txt      ← prod deps; requirements-dev.txt adds pytest + httpx
render.yaml             ← Render single-service blueprint (backend serves built SPAs + API + Postgres)
```

### Key design rationales

**`ItemCallbacks` context** eliminates prop drilling through the layout stack. New item actions require only two changes: `store.ts` (new action) and the component that triggers it.

**`CalendarItem.tsx` / `ItemRow.tsx` split** keeps `CalendarItem` focused on structural concerns (drag shell, gutter, children loop) while `ItemRow` owns the visual header row.

**`utils.ts`** is the single source of truth for time math and division config. No duplication across components.

### Data model

- Items are `CalendarItem` with `type: 'task' | 'note' | 'block'`. Everything is a node in a tree.
- `DayData.items[]` holds top-level day items (blocks + loose tasks). Blocks contain children.
- All items are "loose" — `startTime`, `endTime`, and `division` are display metadata, not location locks.
- `startTime` and `endTime` are shared by all item types (tasks, notes, and blocks).
- `division` is visual band placement only — coexists with `startTime`, never cleared by structural moves.
- Items in `holdingItems` have neither `startTime` nor `division` (cleared by `moveItemToHolding`).
- `localStorage` key: `hissycal-state-v8`. On load, always resets `selectedDate` to today.

## Code Style

- No unnecessary abstractions. Three similar lines > a premature helper.
- No error handling for impossible states.
- Tailwind for layout/color; inline `style` for dynamic values.
- `useCallback` on store actions, local state for UI-only concerns.

## Development Workflow

Any bug fix or new functionality must include:
1. **Tests** — add or update tests in `src/utils.test.ts`, `src/store.test.ts`, or the relevant component test file. Run `npm run test:run` to confirm all pass.
2. **SPEC update** — update `SPEC.md` to reflect the change (data model, use cases, invariants, or roadmap).
3. **Verification section** — add an E2E verification checklist to the relevant phase in `PLAN.md` (while in progress) or promote it to a Use Case in `TESTING.md` (when the phase is complete).
4. **Git commit and push** — commit both the code and the docs together, then push. Do not leave uncommitted or unpushed changes. This applies to every change, no matter how minor — including doc-only or Future-list additions.
5. **Merge to `main`** — once the task is complete and verified (build + tests green), merge the branch to `main` and push it. Pushing `main` auto-deploys to Render, so only merge a finished, working change. Confirm the committed snapshot builds before merging (see Concurrent sessions for shared-tree caveats).

When the user mentions "in the future" or "eventually" or describes a feature not being built now, add it to the **Future** section at the end of `PLAN.md` — not inline in the current work. Do not implement it; just record it there for later review.

## Concurrent sessions

Multiple Claude Code sessions may run in this repo at once. **Parallel work uses git worktrees** — one worktree + branch per task — so sessions never share (or clobber) a working tree.

- **Spin up a worktree** with [`scripts/worktree.sh`](scripts/worktree.sh): `new <task>` creates `../hissy-cal-<task>` on branch `feat/<task>` and runs `npm install` (deps aren't shared across worktrees); `list` / `rm <task>` manage them. Start the session by `cd`-ing into that directory.
- **Branch-per-task → merge to main to deploy.** Do the work on `feat/<task>`, push the branch, then merge to `main` — **push to `main` is what auto-deploys to Render**, so a feature branch can't half-build `main`. Solo (non-parallel) work can still happen directly on `main`.
- **Two dev servers collide on `:5173`** — the preview MCP tools handle this automatically: `.claude/launch.json` sets `autoPort: true`, so a second concurrent `preview_start` gets a free port (Vite reads `PORT` in `vite.config.ts`). For a manual `npm run dev` (outside the preview tool), pass `PORT=5174 npm run dev` or `-- --port 5174`. All worktrees share the same origin/`localStorage`/backend: worktrees isolate *code*, not *runtime state*.

If you do end up sharing a tree with another session (no worktree), assume it isn't clean and you didn't author every change:

- **Stage explicitly.** Commit only the files you changed: `git add <specific paths>`. Never `git add -A`, `git add .`, or `git commit -a`.
- **Don't touch files you didn't edit** — no stashing, reverting, or "fixing" them, even to make a build pass. If `npm run build` / `npm run test:run` fails outside your change, it's likely another session's WIP: report it and verify your own change in isolation (e.g. temporarily `git stash push -- <their-file>`, build, then `git stash pop`).
- **Before pushing `main`,** confirm the committed snapshot (HEAD + your staged files, excluding others' WIP) builds — not just your working tree.
