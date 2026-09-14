# HissyCal — Implementation Plan

> Last updated: 2026-07-13

## Completed Phases

| Phase | Date | Summary |
|---|---|---|
| Phase 0 | 2026-04-08 | Zone body droppable; holding→zone drops work |
| Phase 1 | 2026-04-08 | Frontend POC: day view, drag between slots, holding area, nested bullets, item state, priority, now-line, localStorage |
| Phase 1b | 2026-04-08 | POC revamp: duration lines, bulleted-list-first layout, flat nesting, multi-day |
| Phase 1c | 2026-04-08 | Visual/UX polish: duration lines span full height, scroll-to-now, end-time labels |
| Phase 1d | 2026-04-10 | D&D unification: blocks as `type:'block'` items, unified `SplitDropZone` in holding |
| Phase 2 | 2026-04-10 | Block as item type — `Zone` interface retired |
| Phase 3 | 2026-04-10 | Conflict detection: child `startTime` outside parent block range → red time + ⚠ |
| Phase 4 | 2026-04-15 | Keyboard nav + editing (Workflowy-style): Enter/Tab/Backspace/↑↓/Cmd+Enter |
| Phase 5 | 2026-04-18 | Time entry: inline prefix parsing (`3pm `, `3pm-9pm `), combined TimeField, Left/Right nav |
| Phase 2c | 2026-04-20 | Test suite: Vitest infra, utils/store/ItemRow tests, 84 passing |
| Phase 2d | 2026-04-20 | `durationMinutes` abolished: `endTime` shared by all types, dead resize code removed, storage key v8 |
| Phase 6 | 2026-04-23 | Day-calendar feel (stages 6a–6d): left timeline column + per-depth indent, vertical connector line / block accent bar spanning full rendered height, current division/block/item highlight + past-division stripes, extended `24:00`–`30:00` division times, Workflowy layout polish, theme selector (default/dark/soft) |
| Phase 7 | 2026-05-30 | User-specified divisions: `useSettings` prefs store, runtime division list, color-derived band backgrounds, `parseDivisionTime`, `clearDivisionEverywhere`, settings panel + day-start hour |
| Phase 9 | 2026-05-30 | Backend (Django/DRF state-document + shared-token auth), feature-flagged sync (content-only payload, UUID ids, view-state device-local), day export/import; **deployed live** on Render single-service at https://hissycal.onrender.com |
| Phase B1 | 2026-09-15 | Backend ported Django→FastAPI at 1:1 parity (SQLAlchemy, same endpoints/409 contract/table/timestamp format; `manage.py` + `config.wsgi` kept as shims for the frozen Render commands); groundwork for real auth in B2 — see [Backend Track](#backend-track-phases-b1b3--started-2026-09-15) |

---

## Phase 0b — Document Consolidation *(active)*

### Goal
Process NOTES and FEEDBACK files alongside ongoing doc maintenance. Keep SPEC.md, PLAN.md, CLAUDE.md, and TESTING.md current and consistent.

### Tasks
- ✅ **Process NOTES + FEEDBACK files (2026-05-30):** reviewed all seven April 8–9 legacy files against current SPEC/PLAN. Bulk was already implemented (Phases 1–9) or already captured (Tags, backfill, multi-day, item lock, multiple holding areas, "why quit Workflowy"). Six uncaptured ideas folded into Future #20–25 (fuzzy end times, prep/recovery time, actual-end tracking, deadlines, context-list resurfacing, mark-end button); Future #17 (item lock) updated to "movable + locked styling + confirm before move/delete." Three superseded contradictions noted as resolved by design evolution (fixed non-movable outer time categories → user-specified divisions; now-line-replaced-by-highlight → inline now-line kept; zones-bounded-within-division → all-items-loose). All seven legacy files deleted (preserved in git history).
- Ensure all four core docs reflect current codebase state
- Audit codebase against SPEC.md to verify all stated invariants and behaviors are actually implemented
- ✅ **Fold Phase 6 into docs (2026-05-30):** confirmed via git history that Phase 6 shipped in stages 6a–6d (2026-04-23) — timeline column + duration lines, current division/block/item highlight + past stripes, themes, Workflowy layout polish, extended division times. Added a Phase 6 row to Completed Phases; rewrote the Phase 6 section into Shipped vs. Remaining (duration-proportional height floor + stacked lines still unbuilt); moved the Visual Design Principles + UX Invariants out of the phase body back into SPEC.md (where they originated); fixed stale SPEC lines (inline now-line → current-division highlight; block-level now/past now shipped).
- ✅ **Document keyboard actions in SPEC.md (2026-05-30):** added a dedicated **Keyboard Actions** section to [SPEC.md](SPEC.md) covering navigation (`↑↓`, `←` to time field, `→` back to text), creation/structure (`Enter`, `Tab`/`Shift+Tab` with the cross-band indent block, `Cmd+Shift+↑↓` sibling move), deletion/merge (`Backspace` empty-delete + merge-with-prev, `Cmd+Delete`/`Cmd+Backspace`), `Cmd+Enter`/`Escape`, the full inline prefix set (type `# - * [ ] [x]`, priority `! !! !!! 0!`, time `3pm`/`3pm-5pm`/`- 5pm`), the TimeField commit/cancel/clear keys, and the block-header differences — plus an **Item-Menu parity** table making explicit which actions are dual-surfaced vs. keyboard-only. *Audit fixes folded in:* corrected the `priority` data-model row to `0..3` (code supports `!!!`=3 and `0!`-clear; SPEC said `0..2`), and noted `[x] `/`[ ] ` done-marking in the Item Types prefix line. *Drift handed off:* the SPEC's `createBefore` claim (Enter at the very start of a non-empty item) describes behavior the code doesn't implement — **another session is actively reworking that behavior**, so that paragraph was left untouched.
- ✅ **Keyboard TESTING use cases + suite alignment (2026-05-30):** added [TESTING.md](TESTING.md) UC-15 (priority via keyboard + `0!` clear), UC-16 (clear item time), UC-17 (keyboard sibling move); audited UC-9/10/11 and corrected stale test-type notes that claimed `ItemRow.test.tsx`/`BlockItem.test.tsx` exist (they don't — now marked **planned**, with the actual `SettingsPanel.test.tsx`/`useSettings.test.ts` listed and a coverage note explaining keyboard logic is verified at the parser + store-action levels meanwhile). Closed real store-test gaps: added `setPriority`, `clearItemTime`, and `moveItemSibling` (same-band + holding + child-swap) tests to `store.test.ts`. **Full suite green: 176 passed.**

---

## Phase 6 — Day-Calendar Feel

### Goal
Restore the vertical time dimension that makes this feel like a calendar, not just a to-do list. The simplification work in Phase 3 removed some of this; this phase brought it back in a principled way. *(The Visual Design Principles and UX Invariants that were parked here for a pre-sprint review now live permanently in [SPEC.md](SPEC.md).)*

### Shipped (stages 6a–6d, 2026-04-23)

- **6a + 6b — Timeline column + duration lines** ✅
  - Left fixed-width timeline column (`TIME_COL_WIDTH`) showing each item's start/end time; per-nesting-level indent (`DEPTH_INDENT`).
  - Vertical **connector line** drawn for any item with expanded children (in `CalendarItem.tsx`) and a **block accent bar** (since Phase 12 both in `CalendarItem.tsx`), each spanning the full rendered height of the item + its children. Done/past lines dim to gray. Color comes from the parent block's `blockColor` or the division color.
  - Holding area collapse.
- **6c — Time-of-day indicators** ✅
  - Each division carries a start/end window. The **current** division highlights and shows the live clock time on its label; **past** divisions get a diagonal stripe background (`past-stripes` + `past-division` class). The current **block** and current **item** also highlight (background tint) when `now` falls inside their `startTime`–`endTime`.
- **6d — Themes + layout polish** ✅
  - default / dark / soft theme selector (`useTheme`, `themes.css`, `ThemePicker`) with per-theme past-division effects and the `--division-bg-alpha` band tint.
  - Workflowy-style layout polish: menu in the time column, expand / add-child controls left of the bullet, deeper child indent, icon alignment.
  - Extended `24:00`–`30:00` division times for past-midnight bands (later formalized as `parseDivisionTime` in Phase 7).

> **Design resolution — the "now" indicator.** The original vision (below) called for a red horizontal **now-line** inserted inline at the exact clock time. In practice that double-displayed when many items shared a time, so it was replaced by **in-place highlighting** of the current division / block / item, with the live time shown on the active division's label. The inline now-line is **retired, not deferred** — don't reinstate it.

### Remaining / deferred — the full Duration-Line vision

The duration line shipped as a **content-height** bar (height = item + children), not a **time-proportional** one. Still unbuilt:

- **Duration-proportional height floor.** A long item (`startTime`→`endTime` > ~1 hr) should occupy a minimum of ~two rows of height even with no children, so that duration reads as vertical space ("an item that takes two hours should take more space than a 15-minute one"). Today height is driven only by content + children. *Intended resolution (unchanged): duration contributes a minimum floor, never a fixed pixel-per-minute grid — this preserves the bullet-list feel rather than reverting to a fixed-height time grid.*
- **Stacked lines for same-`startTime` items.** When several items share a `startTime`, their lines should fan left-to-right with visible spacing instead of overlapping. The `offsetIndex` / `LINE_STRIDE` scaffolding (and end-of-line start/end labels, and a resize handle) lives in `DurationLine.tsx`, but **that component is not currently rendered** — the bar is drawn inline in `CalendarItem`. Wiring this up (or deleting the dead scaffolding) is the open work.
- See also Future #10 (Phase 6b — left-column cleanup), #20 (fuzzy end times), and #21 (prep/recovery time).

---

## Phase 7 — User-Specified Divisions

### Goal
The division list (morning/noon/afternoon/twilight/evening/midnight/graveyard) is currently hardcoded. This phase makes it fully user-configurable.

### Config fields per division
- `id: string` — stable identifier
- `name: string` — display label
- `color: string` — accent color
- `bgClass: string` — background CSS
- `startTime?: string` — start of this division's time window (for now line + past stripe)
- `endTime?: string` — end of this division's time window

### Use case: graveyard-shift worker
A user who wakes up at 2 PM might configure:
- Divisions ordered: Afternoon → Twilight → Evening → Midnight → Graveyard → Morning
- `startTime` for "Morning" set to `"06:00"`, `endTime` `"14:00"` (their sleep window)
- Day-start-hour setting: `"14:00"` so the view opens at 2 PM

### Day-start-hour setting
A global setting for what time the day "begins" for scrolling and display purposes. Doesn't affect data — items at any time are still visible.

### Implementation progress *(active)*

Config + day-start-hour are stored as **global preferences** (`hissycal-prefs-v1`, alongside theme) via a new `useSettings` hook — not in day data (per-day versioning deferred, see Future #9).

- **7-A — Settings data model + `useSettings` hook** ✅
  - Renamed `DIVISIONS` → `DEFAULT_DIVISIONS` (fallback + test fixture); `flatDayOrder(items, divisions?)` now takes the active list.
  - `useSettings` exposes `{ divisions, dayStartHour, setDivisions, setDayStartHour }`, read/merged into the shared prefs blob; defaults `DEFAULT_DIVISIONS` + `dayStartHour: 6`.
  - *Verify:* `useSettings` round-trips divisions/dayStartHour, coexists with a persisted `theme`, falls back on malformed data; `flatDayOrder` follows a passed custom order. (`useSettings.test.ts`, `utils.test.ts`.)
- **7-B — Runtime divisions into store/App/rendering** ✅
  - Store reads active divisions via `useSettings` + a ref; `BAND_ORDER` derived at call time inside `moveItemSibling`. App derives `DIVISION_IDS` (useMemo) and passes `divisions` to `flatDayOrder`/`DayView`/`Division`.
  - Band backgrounds switched to color-derived inline `color-mix` (`divisionBg`) scaled by `--division-bg-alpha` (default 0.08 / dark 0.14 / soft 0.05); removed per-color theme rules and the `bg` config field.
  - *Verify:* cross-band keyboard move follows a custom division order and the default order (`store.test.ts`); browser-confirmed band tints render in default (0.08) and dark (0.14) themes.
- **7-C — Orphaned-division-on-delete handling** ✅
  - `clearDivisionEverywhere(id)` store action strips a division id from all day + holding items (recursively); DayView treats unknown division ids as unplaced (Anytime) as a safety net.
  - *Verify:* `clearDivisionEverywhere` clears nested + holding matches and leaves other divisions intact (`store.test.ts`).
- **7-D — Extended-hour time parsing (`parseDivisionTime`)** ✅
  - `parseDivisionTime` accepts 24-hour `HH:MM` (HH 00–30) → minutes, incl. extended `24:00`→1440 / `30:00`→1800; kept strict and separate from `parseTimeString`.
  - *Verify:* parses 06:00/24:00/30:00/bare-hour, round-trips with `minutesToTime`, rejects >1800, am/pm, and bad minutes (`utils.test.ts`).
- **7-E — Settings panel UI + gear button + day-start scroll** ✅
  - `SettingsPanel.tsx` (modal): per-division reorder arrows, color, name, start/end time fields (revert on invalid), delete, "Add division", and a day-start-hour select. Opened from a ⚙ header button. Deleting a division wires `setDivisions` + `clearDivisionEverywhere`.
  - DayView's mount scroll: today's current block first, else the division containing `dayStartHour` (fallback first division); `data-divid` added to each band.
  - *Verify:* `SettingsPanel.test.tsx` (render/reorder/rename/recolor/time-commit+revert/add/delete/day-start/backdrop); browser-confirmed live rename, persistence, and clean reload.

Phase 7 complete — see [Completed Phases](#completed-phases) and TESTING.md UC-12.

---

## Phase 8 — Tags *(superseded by Phase 11)*

> **Not built as designed.** Phase 11 (Categories) ships a simpler, prefix-only take: a
> user-configured shortcode at the *start* of an item renders as a colored pill, with **no**
> `segments` data-model change (the shortcode stays literal in `text`). The richer
> inline-anywhere `segments` design below is retained as a future option, not the shipped path.

### Goal

Inline tags embedded within item text: typed via keyboard shortcuts, displayed as styled pills, navigable with the cursor.

### Tag entry (keyboard transforms during editing)

Two trigger patterns detected in `onChange` as the user types:

| Typed | Trigger | Result |
|---|---|---|
| `#tag-name ` | trailing space after `#…` (no intervening space) | tag pill inserted; `#tag-name ` removed from input |
| `[tag-name]` | closing `]` | tag pill inserted; `[tag-name]` removed from input; spaces within brackets become hyphens |

Tags can appear anywhere within item text.

### Data model

Add to `types.ts`:
```typescript
export interface TextSegment { kind: 'text'; value: string }
export interface TagSegment  { kind: 'tag';  name: string }
export type Segment = TextSegment | TagSegment
```

Add `segments: Segment[]` to `CalendarItem`. Keep `text: string` in sync (plain text join of all segments) so all existing consumers (store actions, drag code, search) work unchanged.

**Migration:** in `loadState()`, walk every item; if `segments` absent, set `segments = [{ kind: 'text', value: item.text }]`. No storage key bump required.

### Editor approach

- **View mode:** replace `<span>{item.text}</span>` in `ItemRow` and `BlockItem` with a `SegmentDisplay` component that renders `<TagPill>` for tag segments and plain `<span>` for text segments.
- **Edit mode:** keep the existing `<input>`. Tags are not present in the input (removed when created). On edit start the input is populated from `text` (plain string). Tag detection runs in `onChange` via a `parseTagTransforms(value, cursorPos)` helper in `utils.ts`.
- Tags are immutable once created; to rename, delete the text and retype.

### Tag display

`TagPill`: `inline-block` pill with rounded corners and a background color. No `#` prefix shown. Color assigned deterministically from tag name hash against a fixed 5-color palette (`tagColor(name)` in `utils.ts`).

### Sub-steps

- **8-A:** Types + data model + migration + `makeNewItem` update + `setSegments` store action + context wire-up
- **8-B:** `parseTagTransforms` utility + detection in `ItemRow.onChange` + `BlockItem.onChange`; unit tests
- **8-C:** `TagPill.tsx` + `SegmentDisplay.tsx` + swap into `ItemRow` and `BlockItem` view-mode spans
- **8-D:** Edit-mode re-population verification; confirm `text` sync is correct through all commit paths
- **8-E:** `tagColor(name)` deterministic palette + `TagPill` styling

### Verification

1. Type `#work ` mid-sentence in a task — pill appears after blur, no `#` shown
2. Type `[deep focus]` — brackets removed, spaces become hyphens in the pill
3. Type `#notfinished` (no space) — no transform fires
4. Reload page — pills persist (segments saved to localStorage)
5. Old saved data (items without `segments`) loads without errors
6. Block title items get the same tag behavior as tasks/notes
7. Two items with the same tag name get the same pill color

---

## Phase 9 — Backend, Online Deploy & Day Export/Import *(shipped & deployed live)*

> **Live:** https://hissycal.onrender.com — Render service `srv-d8d3edcm0tmc73dgj37g`, auto-deploys on push to `main`. Manage with the **Render CLI** (`render`; `render login` once, then `render deploys list … -o text --confirm`). See [DEPLOY.md](DEPLOY.md) and [CLAUDE.md](CLAUDE.md#deployment--ops).

### Goal
Stand up a backend and deploy online so HissyCal can be dogfooded for real (data persists server-side, reachable anywhere), and add a day export/import feature to migrate real data into the deployed app — weaning off `sampleData.ts`.

### Decisions
- **Django + DRF**; new `backend/` at repo root. **State-document** model: one row holding the whole `AppState` JSON (`JSONField`) — mirrors the localStorage blob, no table normalization.
- **Auth:** single shared token in an env var; frontend sends `Authorization: Token <secret>`. Token entered once in the UI → `localStorage['hissycal-api-token']` (NOT baked into the bundle).
- **Hosting:** Render, single service — Django serves the built SPA (WhiteNoise) + `/api/...` on one origin + managed Postgres.
- **Import:** append imported items (fresh ids) into the currently-selected day.

### Implementation progress

- **9-A — `cloneItemsWithNewIds` helper** ✅ — deep-clone + regenerate every id (incl. children) as `import-<uuid>`; pure, no mutation. (`utils.ts`)
- **9-B — Day export/import** ✅ — `DayTemplate` type; `parseDayTemplate` validator; `exportDay` / `importDayItems` store actions (append into current day, ids regenerated); header **Export day** / **Import day** buttons + hidden file input.
  - *Verify:* `cloneItemsWithNewIds` (unique ids at depth, fields preserved, no mutation), `parseDayTemplate` (accept/reject shapes), `importDayItems` (append, create-day, no id collision) — all in `utils.test.ts`/`store.test.ts`; browser-confirmed an imported file renders + persists with a regenerated id.
- **9-C — Django + DRF backend scaffold** ✅
  - `backend/` Django project (`config/`) + `state` app: `CalendarState` (key/data/updated_at) singleton; `StateView` GET/PUT `/api/state`; `SharedTokenAuthentication` (env `API_TOKEN`, `Authorization: Token`/`X-API-Key`, `hmac.compare_digest`) + `IsAuthenticated`; env-driven settings (dj-database-url → Postgres prod/sqlite dev, WhiteNoise, dist→static/template when built); SPA catch-all.
  - Runs on Python 3.14 / Django 5.2 locally (venv); root `.gitignore` updated.
  - *Verify:* 10 `state` tests (no/wrong token→401, empty→nulls, PUT→GET round-trip, `X-API-Key`, + optimistic concurrency: first-PUT-no-base, matching-base, stale→409, baseless-row→409, force-overwrite) pass; live `runserver` smoke: 401 without token, PUT returns `updated_at`, GET round-trips the blob.
- **9-D — Frontend sync wiring (feature-flagged)** ✅
  - `api/state.ts` (`isBackendEnabled`/`fetchState`/`saveState`/`getApiToken`/`setApiToken`, env read at call time) + `vite-env.d.ts`. Store hydrates from GET on mount (keeps cache on failure/null, never seeds sampleData when backend-enabled) and debounce-PUTs changes once a `hydratedRef` gate clears. Token-entry field added to SettingsPanel (backend-only).
  - *Verify:* 5 mocked-fetch tests (GET hydrates w/ today reset; null→empty no-sampleData; debounced PUT + localStorage write; no PUT before GET resolves; GET-reject→cache) — full suite 155 green; `vite build` clean; preview confirms local-only mode unaffected. Live backend round-trip is exercised by the 9-E single-service smoke test.
- **9-F — Forward-compat for collaboration (cheap moves)** ✅
  - Globally-unique UUID ids: `newId(prefix)` in `utils.ts`; `createItem`/`addItemToDivision`/`addHoldingItem`/`cloneItemsWithNewIds` all use it (no more `Date.now()`).
  - View-state evicted from the synced doc: `stripViewState` (drops `expanded` + `selectedDate`) makes the PUT payload content-only; PUTs are skipped on view-only changes; `collectExpanded`/`applyExpanded` re-apply device-local expand state on hydrate. Items unknown locally (fresh session/device) **default to expanded** so hydrated content is shown, not hidden.
  - *Verify:* `newId` (prefix + uniqueness), `stripViewState`/`collectExpanded`/`applyExpanded` incl. fresh-session expand default (utils.test), and store tests (toggling expanded does NOT PUT; hydrate re-applies local expanded) — 164 green.
  - *Rationale & roadmap:* see [Collaboration & sync evolution](#collaboration--sync-evolution) below.
- **9-G — On-demand refresh (PWA reopen + pull-to-refresh)** ✅
  - `store.refresh()` + `refreshing` flag: flush any pending debounced PUT, then `GET` and re-apply via the shared `applyServerData` (keeps the currently-viewed date; mount hydrate still resets to today). No-op when backend disabled.
  - Auto-refresh on `visibilitychange→visible` (app returns to foreground). Pull-to-refresh in `DayView`: native non-passive touch listeners on the scroll container, downward pull from the top past ~60px (damped), skipped during a dnd drag; an indicator row leads the pull and shows a spinner while refreshing.
  - *Why:* iOS standalone PWAs (added to home screen) have no browser chrome → no native pull-to-refresh and no address-bar reload; previously only a full app close/relaunch re-hydrated.
  - *Verify:* store tests (refresh re-fetches + preserves viewed date; flushes pending PUT before fetch; no-op when backend disabled; visibilitychange triggers re-fetch) — full suite **168 green**; `vite build` clean. Pull gesture is touch-only and refresh requires `VITE_API_URL`, so it's exercised live on the deployed Render service, not the local (backendless, desktop) preview.
- **9-E — Render single-service deploy** ✅ *(live)*
  - `render.yaml` blueprint: one web service (build frontend with `VITE_API_URL=/` → `pip install` → `collectstatic` → `migrate`; `gunicorn config.wsgi --chdir backend`) + free Postgres; generated `SECRET_KEY`/`API_TOKEN`, `DEBUG=false`, `ALLOWED_HOSTS=.onrender.com`, `PYTHON_VERSION=3.12`. Frontend install uses `npm install` (not `npm ci`) so a drifting transitive optional dep doesn't fail the build.
  - Vite `base` → `/static/` on build (so Django/WhiteNoise serves hashed assets); `/` in dev. Cleaned latent dead code so `npm run build` (`tsc -b`) is green.
  - *Verified in prod (via the Render API):* `GET /` serves the SPA (200, `/static/` assets); `/api/state` → 401 without token; authed PUT→GET round-trips through Postgres; prod reset to empty. Auto-deploys on every push to `main`.
  - Render access: the official **Render CLI** (`render login`; `render deploys list`/`logs`/`deploys create --wait`, always with `-o text|json --confirm`). See [CLAUDE.md](CLAUDE.md#deployment--ops).

---

## Phase 10 — Multi-select & Bulk Move *(shipped)*

### Goal
Select several items at once and act on all of them in one go — starting with the bulk counterpart to the item menu's "Move to Inbox" / "Move to Today" action.

### Decisions
- **Mode is implicit:** multi-select mode is active iff the selection set is non-empty. It starts from the menu's "Select multiple" (selects that item) or a modifier-click, and ends on its own when the last item is unselected or a bulk action consumes the selection — no separate "unselect all" button.
- **Selection is view-state**, not document state: a `Set<string>` in `App.tsx` exposed through `ItemCallbacks`; never persisted or synced. Ids that leave the visible trees (deleted, day navigated away) are pruned so the mode can't get stuck on invisible items.
- **Two entry methods:** (mobile) item menu → "Select multiple", then bullets toggle selection instead of done; (desktop) while editing an item, **Shift-click** another item's text selects the range between them (flat visual order, day then Inbox), **Ctrl/Cmd-click** selects the pair. Handled at `pointerdown` — before the editing input blurs — and `preventDefault` keeps the edit alive on the anchor item.
- **Bulk action lives in the normal item menu:** when the menu's item is part of the selection, "Move to Inbox" / "Move to Today" becomes "Move N items to …" and consumes the whole selection (no separate selection toolbar).
- **Blocks are not selectable** (no bullet to toggle with): "Select multiple" is hidden for blocks and range selection skips them.

### Implementation

- **10-A — Store bulk actions** ✅ — `moveItemsToHolding(ids)` / `rescheduleItems(ids, date, division?)`: single state transition, ids processed in the given (visual) order so a selected parent is extracted before its selected children — the children travel with it.
  - *Verify:* store tests — order preserved, startTime/division cleared (holding) or division applied (reschedule), child-inside-selected-parent not duplicated, unknown ids skipped (state-identity no-op).
- **10-B — Selection state & wiring** ✅ — `selectedItemIds` + `onToggleSelected` / `onModifierSelect` / `onMoveSelectedToHolding` / `onMoveSelectedToToday` in `App.tsx` via `ItemCallbacks`; `rangeBetween` helper in `utils.ts`; prune effect.
  - *Verify:* `rangeBetween` in utils.test (direction-agnostic, inclusive, missing-anchor fallback).
- **10-C — UI surfaces** ✅ — `ItemMenu`: "Select multiple" row (hidden for blocks / already-selected items), bulk-aware move labels; `ItemRow`: bullets toggle selection in mode (indigo check + row highlight), modifier-click selection on text `pointerdown`. The ⋯ menu button now also renders on gutter-less rows (the Inbox) — previously top-level Inbox items had no menu at all, making "Move to Today" unreachable there.
  - *Verify:* ItemMenu.test (Select-multiple visibility, bulk labels + routing), ItemRow.test (bullet toggles done vs selection by mode, Shift→range / Ctrl→pair, no-anchor falls back to edit). Browser-confirmed end-to-end: menu entry → bullet toggles → "Move 3 items to Inbox" → order + cleared times; Inbox menu → "Move 2 items to Today" → Anytime; Shift-click range and Ctrl-click pair while editing; mode exits after last unselect.

Phase 10 complete — see TESTING.md UC-21.

---

## Phase 11 — Categories *(shipped)*

### Goal
User-defined **categories** (prefix tags) managed like day divisions. A category has a
**shortcode** (e.g. `HC`), a **name** (`HissyCal`), and a **color**. When an item's text
*starts* with `shortcode + space`, the shortcode renders as a colored pill — extending the
app's existing prefix magic (`# `, `! `, `[x] `, time prefixes) to user content.

### Decisions
- **Pure display transform — no data-model change.** The shortcode stays literal in `item.text`
  (navigable/editable/deletable like any text); `CalendarItem` is untouched and there are no new
  store actions. The pill is derived at render time from `text` + the category list. (This is the
  key simplification over the unbuilt Phase 8 `segments` design.)
- **Config lives in the prefs blob**, alongside divisions — device/user settings, **not** synced
  item content. Read via `useSettings`; empty list is allowed and persists (deleting all categories
  sticks). **No defaults are seeded** — `DEFAULT_CATEGORIES` is empty: the deployed app is
  shared/public-facing, so a seed would appear for every visitor. Categories are opt-in, added per user.
- **Display-only pill.** Shown in read mode; while editing, the `<input>` holds the raw shortcode
  as plain text — keeps all existing cursor-nav / prefix-detection / iOS keyboard handling untouched.
- **Case-sensitive exact prefix match**, consistent with the other exact prefixes; first match wins.
- **Applies to all item types** — tasks, notes, and block headers.
- Deleting a category needs no item mutation (unlike `onDeleteDivision`): its pill just stops
  rendering; the literal text remains.

### Implementation
- **`utils.ts`** — `CategoryConfig` type, `DEFAULT_CATEGORIES` seed, `matchCategoryPrefix(text, categories)`
  helper. Pill background reuses `divisionBg(color)` (theme-aware tint) with `color` as the pill text.
- **`hooks/useSettings.ts`** — `categories` + `setCategories` (empty-array-allowed read), shared prefs blob.
- **`components/CategoryText.tsx`** — renders the leading shortcode as a pill + the rest as text; plain text when no match.
- **`context/ItemCallbacks.tsx` + `App.tsx`** — `categories` threaded through the context from App's single
  `useSettings()` instance (so pills update live; per-row `useSettings()` would not stay in sync). `SettingsPanel`
  gets a **Categories** section (color / shortcode / name, reorder, add, delete) mirroring the divisions UI.
- Swapped the view-mode `{item.text}` spans in `ItemRow.tsx` and `BlockItem.tsx` for `<CategoryText>`.

### Verification
1. `npm run test:run` (249 passing) + `npm run build` — green.
2. `matchCategoryPrefix` unit tests (case-sensitivity, trailing-space requirement, mid-string non-match,
   first-match, empty text / empty list, empty-rest). SettingsPanel tests (render/edit/reorder/add/delete
   categories). ItemRow tests (pill on match, plain on non-match, raw shortcode in input while editing).
3. Browser-confirmed: `HC ` task / note / block header all render a yellow `HC` pill + remaining text;
   `hc ` (lowercase) stays plain; clicking an item shows the raw `HC ship the feature` in the input (no pill);
   Settings shows the Categories section (empty by default; add an `HC` category to see pills). No console errors.

Phase 11 complete — see TESTING.md UC-24.

---

## Phase 11-B — Sync settings across devices *(shipped)*

### Goal
Make the Settings panel config (**divisions, categories, day-start hour**) sync across devices
like item content. Previously these lived only in the device-local prefs blob, so categories set
on a laptop never reached the phone. **Theme stays device-local** (dark on phone / light on desktop).

### Decisions
- **Frontend-only.** The backend stores the synced blob as an opaque `JSONField` and the
  optimistic-concurrency guard only inspects `updated_at`, so folding a `settings` block into the
  document needs **no DB migration and no API change**.
- **Settings ride inside the existing document.** `SyncDocument = { days, holdingItems, settings? }`
  (`api/state.ts`). `settings` is optional for back-compat: a pre-11-B server blob has none → the
  client keeps local settings and pushes them up on the next PUT (no data loss).
- **Bridge the two hooks by passing settings into the store.** `App.tsx` holds the single
  `useSettings()` instance and passes it to `useCalendarStore(settings)` — which reads
  divisions/categories/dayStartHour for the PUT payload, watches them to fire the debounced PUT, and
  applies incoming server settings via the setters (read through a ref so `applyServerData` stays
  stable). This also removed the store's redundant second `useSettings()` instance.
- **Conflict model unchanged** — settings live in the same blob, so a settings edit participates in
  the existing 409 "Load latest / Keep mine" flow.

### Implementation
- `api/state.ts` — `SyncedSettings` + `SyncDocument` types; `fetchState`/`saveState`/`SaveConflictError` retyped.
- `store.ts` — `useCalendarStore(settings)`, `payloadOf(state)` helper, `settingsRef`/`settersRef`,
  PUT effect watches `[state, divisions, categories, dayStartHour]`, `applyServerData` adopts server
  settings + migration-aware `lastSyncedRef`. Split the localStorage-cache and PUT effects; the PUT
  effect now clears its debounce timer on unmount.
- `App.tsx` — call `useSettings()` first, pass it to `useCalendarStore(settings)`.

### Verification
1. `npm run test:run` (258 passing) + `npm run build` — green. New `store.test.ts` cases: PUT body
   includes the `settings` block; mount adopts server settings into the prefs blob; no echo PUT after
   adopting; a settings-less server blob keeps local settings and pushes them up; a settings change fires a PUT.
2. Backend isn't wired into the local preview (`VITE_API_URL` unset), so sync is covered by store unit
   tests; browser sanity-checked that the Settings panel + categories still work after the App/store refactor.
3. Manual cross-device check against the live deploy: set a category/division/day-start on one device,
   confirm a PUT fires, load a second device with the same token → the config appears.

Phase 11-B complete — see TESTING.md UC-13 (extended) / UC-24.

---

## Phase 11-C — Category pill contrast & preview swatch *(shipped)*

### Goal
Make category pills legible for **any** color (the original tint-bg + colored-text style broke
for near-black/near-white) and turn the Settings color box into a true WYSIWYG preview.

### Decisions
- **Soft, theme-aware fill (`categoryPillStyle`).** Replaced the original `divisionBg` tint +
  colored-text pill (which was illegible for near-black/near-white) with a **soft fill** — the color
  mixed ~30% into `--bg-surface` — and the theme ink (`--text-1`) for text, which stays legible on the
  soft fill for any color, black/white included. (Briefly shipped a fully-solid + black/white
  luminance-text version first; the user preferred the lighter fill, so `contrastText` was dropped.)
  A 1px inset hairline = the color pushed 30% toward the ink, so a near-white pill on a light surface
  (or near-black on dark) keeps a visible edge. All CSS `color-mix` + theme vars → adapts across
  default/dark/soft with no JS color math. One helper drives both item pill and Settings swatch.
- **Settings color box → live preview.** The category color "swatch" now *is* the pill (showing the
  shortcode); a transparent `<input type="color">` overlays it so clicking still opens the native picker.
  Divisions keep their plain swatch (no shortcode).

### Implementation
- `utils.ts` — `categoryPillStyle(color)` (CSS `color-mix` over `--bg-surface` / `--text-1`).
- `CategoryText.tsx` — use `categoryPillStyle` (dropped `divisionBg`).
- `SettingsPanel.tsx` — category rows render the preview pill + transparent color input overlay.

### Verification
1. `npm run test:run` (275 passing) + `npm run build` — green. `utils.test.ts` asserts the
   `categoryPillStyle` formula (fill / ink text / color hairline).
2. Browser-verified with the user's real category set (incl. black `IGS`, white `IG1`): all pills legible
   on items **and** in the Settings preview, in both Default and Dark themes; clicking a swatch opens the picker.

Phase 11-C complete — see TESTING.md UC-24.

---

## Phase 12 — Block Parity & Renderer Unification *(complete)*

### Goal
Bring `block` to full behavioral parity with `task`/`note`, then collapse the two leaf
renderers (`ItemRow` + `BlockItem`) into a single one so item *type* drives a handful of
explicit branches rather than two parallel components. End state: a block is just "a row
whose bullet is a full-height accent line."

> Drag-and-drop unification moved to **Phase 13** — it's an `App.tsx`/`store` rework (not a
> renderer merge) and is bundled with broader, non-block DND fixes.

### Shipped — three-state completion + behavior parity (2026-06-10)
- **In-progress (`doing`) state** for all item types (the `ItemState` `'doing'` value was in the
  type but unused). Set via right-/middle-click the bullet, the item-menu state picker
  (Todo / Doing / Done, replacing Complete/Uncomplete), or the `[.] ` prefix. New store action
  `setItemState(id, state)`; `toggleDone` still flips `done` ⇄ `todo` only. Task checkbox shows a
  dot, note dash renders as `•`. See TESTING.md UC-10b.
- **Block parity** — the block's **vertical accent line is now its bullet**: left-click = done,
  right/middle-click = `doing`, select-mode = toggle selection. Blocks also gained **priority**
  (prefix + badge), **collapse/expand** (`expanded` gates child render; `convertItemType→block`
  forces `expanded:true`), **multi-select** (accent line + "Select multiple", now offered for
  blocks; included in Shift-click ranges), **Backspace-on-empty delete**, and
  **clear-time-by-empty-commit**. See TESTING.md UC-10c.
- Deliberately *kept* different (for now): Enter adds a child (not a sibling); no Enter-at-start
  insert-above; no Backspace-merge.

### Shipped — renderer merge (`ItemRow` + `BlockItem` → one renderer, 2026-06-10)
- Extracted shared inline-editing into a `useInlineItemEditing` hook (`inputRef`, `commitEdit`,
  `handleKeyDown`, the `onChange` prefix pipeline: autocapitalize → `stripPrefix` → priority →
  time). This was the main **drift source** — the parity-work merge conflicts (autocapitalize
  rework, `onNavigateBack` rename, the `markDoing` line) all came from editing this logic in two
  files at once.
- `CalendarItem` renders children for **all** types (blocks stopped rendering their own
  `SortableContext`/child loop; the in-block `SplitDropZone` reorder slot moved with it). The
  full-height accent line lives in `CalendarItem`'s wrapper for blocks (it naturally spans
  header + children subtree), as do the `block-${id}` droppable and the `data-blockid` marker.
- **Eliminated block chrome:** removed `PAST_STRIPES` overlay, current-time band, and the bg tint.
  Kept the full-height accent line and made the **whole line** the bullet click target (it sits
  left of every descendant's bullet/icons, so no overlap — holds even when blocks nest).
- **`BlockItem.tsx` is deleted.** The block header renders through `ItemRow` behind the residual
  branches below (spacer bullet, uppercase/colored title, `isPast` dimming, default-task
  add-child); `BlockItem.test.tsx` became `CalendarItem.test.tsx` (same coverage + unified
  children-path and nested-block render tests).
- Side effects of unification: blocks now indent with `depth` (nested blocks render correctly —
  the Phase 13 enabler), and a block's children in the **Inbox** now propagate `area='holding'`
  (the old `BlockItem` child loop dropped it, so nested Inbox items showed day-area menu actions).
- Other resolved differences: Enter→child stays a `type==='block'` branch (accepted);
  Enter-at-start (`createBefore`) inserts a **default `task`** above a block. Backspace-merge as
  a shared, **type-aware merge rule** (e.g. disallowing note↔task merges) remains future work.

### Decisions (resolved)
- **Block title look — keep distinct.** Uppercase/bold/colored block header stays (residual branch
  #3 below remains). A block reads as a block; only its chrome is stripped.
- **Child time-window conflict — removed.** The block-only ⚠ ("child scheduled outside its block
  window") is deleted (was Phase 3). The generalized idea — a parent *task* with a time range can
  also have an out-of-range child — is deferred to Open Question #2. This drops the conflict branch,
  leaving the merged renderer nearly type-agnostic.

*Residual `type==='block'` branches expected after the merge:*
1. **Bullet/line drawing + interactivity** — block = full-height interactive accent line; task =
   checkbox / conditional duration line; note = dash.
2. **Color source** — `item.blockColor` vs inherited `containerColor`; a block feeds its color to
   descendants.
3. **Title styling** — uppercase/bold/colored block header (kept, per decision above).
4. **Small** — Enter→child, `createBefore` default type, `data-blockid` marker.

### Sequencing
1. ✅ Remove the window-conflict (⚠) feature — strips a branch from all three files first.
2. ✅ Extract `useInlineItemEditing`; adopt in both renderers (no behavior change).
3. ✅ Strip block chrome + make the full-height accent line the bullet target.
4. ✅ Collapse `BlockItem` into the `ItemRow`/`CalendarItem` path behind the residual branches above.

### Verification (E2E, renderer merge)
- [ ] A block renders as before: uppercase colored title, priority badge, right-edge time range,
      full-height accent line left of its children's bullets, bottom spacing, no bg tint.
- [ ] Accent line interactions: left-click toggles done (line dims, title struck), right-click
      toggles `doing` (white dot at header height), middle-click toggles `cancelled` (white ✕),
      select mode toggles selection (indigo line + outline around header **and** children).
- [ ] Block past-dimming: a block whose end time has passed dims its line, title, and time.
- [ ] Block header editing: click title to edit (colored underline), Enter creates a first/last
      child task, Enter-at-start inserts a task above, Backspace on an empty title deletes,
      type/time prefixes work, `[x]`/`[.]`/`[ ]` are **not** state-marked.
- [ ] Children: tasks/notes inside a block keep the block's color, indent, reorder drop slots
      while dragging, and collapse/expand via the header chevron.
- [ ] A block nested inside a block renders with its own accent line, indented one level.
- [ ] A block in the Inbox renders with its menu column + time cluster; its children's ⋯ menus
      show Inbox actions (Move to Today).
- [ ] Tasks/notes are unchanged: checkbox/dash bullets, duration lines, current-item band,
      selection highlight, Inbox gutter-less layout.

---

## Phase 12-B — Logical day boundary ("day starts at" rollover) *(shipped)*

### Goal
Make the day-start hour define when "today" rolls over, not just where the view scrolls open.
Past midnight but before the day-start hour (default 6 AM), the app should still open on
**yesterday's page** — whose extended Midnight/Graveyard bands (24:00–30:00) cover that window.

### Implementation
- `utils.ts` — `todayISO(dayStartHour?, now?)` now returns the **logical** today (yesterday's
  date before the day-start hour); `dayStartHour` defaults via a new `readDayStartHour()` that
  reads the `hissycal-prefs-v1` blob directly, so zero-arg callers honor the setting without
  prop threading. New `logicalNowMinutes(dayStartHour, now?)` maps the clock into the extended
  1440–1800 range over the same window. `DEFAULT_DAY_START_HOUR` moved here from `useSettings`
  (which now imports `readDayStartHour`).
- `store.ts` — `TODAY` (initial `selectedDate`) and `navigateToToday` use `todayISO()`
  (replacing the local `localDateString`).
- `App.tsx` — `localToday`/`isToday`/`isPastDay` and bulk Move to Today use `todayISO(dayStartHour)`.
- `DayView.tsx` — the live `nowMinutes` uses `logicalNowMinutes`, so the now-zone/current-block
  detection lands in the Midnight/Graveyard bands at 1 AM.
- `RescheduleModal.tsx` — the Today quick-bands target the logical today and stripe with
  `logicalNowMinutes`.
- `ItemMenu`/`RowQuickActions` Move to Today needed no change (zero-arg `todayISO()`).

### Verification
1. `npm run test:run` (293 passing) + `npm run build` — green. New `utils.test.ts` suites:
   `todayISO` (before/after the boundary, month/year rollover, day-start 0), `logicalNowMinutes`
   (plain vs extended range), `readDayStartHour` (prefs read, fallbacks, zero-arg default).
   `store.test.ts`/`ItemMenu.test.tsx` today-helpers aligned to `todayISO()` (they'd otherwise
   fail when the suite runs between midnight and the day-start hour — which it did, at 00:12).
2. Browser-verified at a real 00:13 clock: app opened on yesterday's date, Today button disabled,
   Morning→Evening past-striped, red now-clock in the Midnight band; `dayStartHour: 0` flipped
   the page to the calendar date; restoring 6 flipped it back.

Phase 12-B complete — see TESTING.md UC-27.

---

## Phase 13 — Drag-and-Drop Overhaul *(planned)*

### Goal
Rework drag-and-drop into one coherent model. Two threads: **(1)** unify block drops with the
generic nest/reorder mechanism (the part split out of Phase 12), and **(2)** a broader set of
non-block DND behavior fixes (to be enumerated). DND currently has accreted special cases; this
phase makes "drag an item somewhere" behave predictably regardless of source/target/type.

### Thread 1 — fold block drops into the generic mechanism
- Today blocks have a **dedicated drop model**: a `block-${id}` `useDroppable`, a `reorder-in-block`
  `SplitDropZone` slot, and `blockId` routing in `handleDragOver`/`handleDragEnd` (App.tsx ~234–319).
  Replace it so a block is just another sortable **parent** — "drop into a block" becomes the same
  nest-into-item path everything else uses.
- Explicitly **allow block-in-block nesting** (the renderer recursion already supports it; this is a
  drop-rule change, not a render change). *(Phase 12's renderer merge is what makes a nested block
  render correctly.)*
- `DayView`'s now-zone auto-scroll queries `[data-blockid]`; keep emitting that marker or generalize
  it to any item id once blocks aren't special.

### Thread 2 — general DND fixes *(to be specified)*
- Non-block drag/drop behaviors the user wants to fix — **enumerate before starting.** Placeholder
  for: drop-target precision/affordances, holding↔day moves, nest vs reorder disambiguation, the
  drag overlay, auto-scroll while dragging, keyboard-move parity, touch/long-press, etc.
- **Linked-chain drag (from Phase 15):** chains relocate as a unit (`handleDragEnd` moves the head,
  then `placeAfter` re-attaches the tail), but the **drag preview is still single-item** — wire a
  `DragOverlay` that shows the whole chain in motion. Also re-examine the adjacency-link model: today
  arbitrary single-item reorders/deletes silently re-derive "who is whose elder."

### Notes
- Highest-risk area of the app; do it as its own phase **after** the Phase 12 renderer merge so the
  render and drop concerns aren't entangled mid-flight.
- Re-examine the `SplitDropZone` "beside / inside" model and whether `nestItemInto` / `reorderChildren`
  / `unnestItem` cover every case once blocks are generic.

### Verification
TBD as scope is set.

---

## Phase 14 — Per-Day Division Config *(shipped)*

### Goal
Make day divisions customizable **per day**. The Settings division list becomes a *template* —
the starting point for days that haven't been customized — instead of one global config. Editing
Settings applies **prospectively only**: today and previous dates keep the divisions they had, and
future dates that were already individually edited keep theirs. In the day view, each division
header shows its **start–end window on the right** (the current-time clock moves to the left of
it), editable **in-place on click** — same interaction as item start/end times.

*Resolves Future #9 (division config versioning): per-day **snapshots** with copy-on-write, not a
global config history.*

### Data model
- `DayData.divisions?: DivisionConfig[]` — a per-day snapshot. **Absent ⇒ the day "tracks" the
  Settings default** (the common case; most days never get a snapshot).
- `effectiveDivisions(day: DayData | undefined, settingsDivisions): DivisionConfig[]` helper in
  `utils.ts` — `day?.divisions ?? settingsDivisions`. Every divisions consumer goes through this.
- **Copy-on-write snapshot triggers:**
  1. **Per-day edit** — committing an in-place window edit writes the day's full effective list
     (with the change applied) into `day.divisions`. From then on that day is frozen.
  2. **Settings edit** — before applying a divisions change in Settings, stamp the *outgoing*
     config into **today + every materialized past day** that lacks a snapshot. Future
     snapshot-less days keep tracking the new default; snapshotted days are untouched.
- **Sync & storage ride free:** `DayData` already lives inside the synced document's `days` and
  the localStorage blob — an optional field needs **no storage-key bump, no migration, no backend
  change**, and participates in the existing 409 conflict flow. Snapshots are content, not
  view-state (`stripViewState` untouched).
- *Accepted edge:* past dates that were never materialized (no `DayData` — no items ever) have
  nothing to stamp; navigating to one shows the current default. No content can be misplaced by
  this, since those days are empty.

### Division-delete semantics change
`clearDivisionEverywhere(id)` currently strips the deleted division's id from **all** days. With
per-day freezing, deleting in Settings becomes prospective too: snapshot today/past first (they
keep the division *and* its items' band placement), then strip the id only from **tracking
(snapshot-less) days + holding items**. Items referencing the deleted id on a tracking future day
fall to Anytime via the existing unknown-id safety net.

### Header UI
- Each division header gains its window on the right: `6:00–12:00` (compact format; extended
  past-midnight windows display in the `25:00` notation, matching Settings).
- The live red clock on the **current** division moves to the **left** of the window text.
- Clicking the window swaps it for a small input pre-filled with `06:00-12:00` — commit on
  Enter/blur, Escape cancels, invalid input reverts (the `TimeField` interaction). Parsing uses
  the strict `parseDivisionTime` on both sides (24-hour + extended `24:00`–`30:00`; **no am/pm**),
  so this is a sibling component (`DivisionTimeField` or similar), not a reuse of `TimeField`'s
  `parseTimeString` pipeline.
- Commit calls a new store action (`setDayDivisionWindow(divisionId, startMinutes, endMinutes)`)
  on the selected date, with the copy-on-write snapshot above.
- **No auto-adjust of neighbors** — overlapping/gapped windows are allowed, same as the Settings
  panel today.
- **Scope: windows only.** Per-day rename/recolor/reorder/add/delete stays out — Settings remains
  the structural editor. (The snapshot model already supports richer per-day edits later.)

### Integration points (all switch to the effective list for the relevant date)
- `store.ts` — `moveItemSibling`'s `BAND_ORDER` (currently `divisionsRef`) must use the selected
  day's effective divisions; new actions `setDayDivisionWindow` + the settings-edit stamping
  action (e.g. `snapshotDivisionsThroughToday(config)`).
- `App.tsx` — `DIVISION_IDS`, `flatDayOrder(selectedDayItems, …)`, the `divisions` prop to
  `DayView`, and the Settings save path (stamp before `setDivisions`; rework `onDeleteDivision`).
- `DayView.tsx` — band rendering + day-start scroll use the passed effective list (mechanical).
- `RescheduleModal.tsx` — division picker should list the **target date's** effective divisions
  (today's section uses today's effective list).

### Sub-steps *(all shipped 2026-06-11)*
- **14-A — Model + resolution** ✅ — `DayData.divisions?` (+ `DivisionConfig` moved to `types.ts`,
  re-exported from `utils.ts` so existing imports keep working), `effectiveDivisions`; threaded
  through store (`BAND_ORDER`), App (`dayDivisions` memo → `DIVISION_IDS` / `flatDayOrder` /
  DayView prop) and a `divisionsForDate` resolver on `ItemCallbacks` — the Re-schedule modal's
  today list *and* its target-date division picker now use the date's effective config.
- **14-B — Prospective Settings semantics** ✅ — `snapshotDivisionsThroughToday(config)` store
  action (stamps today — materializing its `DayData` if needed — plus snapshot-less materialized
  past days; state-identity no-op otherwise); App wraps Settings changes
  (`handleChangeDivisions` / `handleDeleteDivision`) to stamp the outgoing config first;
  `clearDivisionEverywhere` now skips snapshotted days. Server-adopted settings bypass stamping
  (they apply through the store's setters, not the App handlers).
- **14-C — Header UI** ✅ — `DivisionTimeField` + `formatDivisionMinutes` (compact am/pm, `12am`
  at 1440, raw `25:00` notation past midnight); rendered at the right edge of every division
  header with the live red clock to its left; commit → `setDayDivisionWindow` (copy-on-write on
  the selected date; both ends required via `parseDivisionTime`, invalid reverts).
- **14-D — Docs** ✅ — SPEC.md (per-day config model, prospective editing, scoped delete, sync
  note), TESTING.md UC-25, this section.

### Verification *(done 2026-06-11)*
1. ✅ `npm run build` + `npm run test:run` green — **305 passing** (new: `effectiveDivisions`,
   `formatDivisionMinutes`, `setDayDivisionWindow` ×3, `snapshotDivisionsThroughToday` ×3,
   scoped `clearDivisionEverywhere`, per-day `BAND_ORDER` cross-band move,
   `DivisionTimeField.test.tsx` ×7).
2. ✅ Browser-verified: headers show `6am–12pm` … `25:00–30:00` windows right-aligned, red clock
   left of the current division's window; clicking Morning's window → input `06:00-12:00`;
   committing `05:00-11:30` updates the header to `5am–11:30am` and snapshots the full
   7-division list into today's `DayData` (prefs blob untouched); renaming Morning → Sunrise in
   Settings left frozen today showing "Morning" while tomorrow (tracking) showed "Sunrise" with
   the template `6am–12pm`. No console errors.
3. Backend round-trip (snapshot syncs to a second device) rides the existing content PUT —
   covered by the store suite; spot-check live after deploy.

---

## Phase 15 — Linked Items (sibling locks / chains) *(shipped)*

### Goal
Express a **sequential dependency** between siblings: a *linked* item depends on the sibling above
it (its **elder**) and stays **locked** (greyed, with a chain glyph) until the elder is
done/cancelled — without nesting it under the elder. Linking forms **chains** (each link depends only
on its own immediate elder), and a chain drags as a unit.

> Distinct from Future #17 ("item lock" = immovable appointments). This lock is a *completion-order*
> dependency, not a move guard.

### Decisions
- **Adjacency boolean** (`linked?: boolean` on `CalendarItem`) — "linked to my previous *visual*
  sibling." A chain is a maximal contiguous run of linked siblings. Matches the user's framing and the
  codebase's no-bookkeeping style; lock is **purely derived** from the elder's state (no stored
  completion logic, no migration). Optional field ⇒ no storage-key bump, rides the synced doc free.
- **Trigger:** explicit `+ ` (link) / `0+ ` (unlink) prefixes — mirrors the `! `…/`0! ` priority
  pattern, **not** a same-code toggle (the alternative the user asked for, chosen over `+ `-toggles).
  Plus a **Link to / Unlink from above** item-menu row.
- **Locked but interactive:** greying is `0.5` opacity on row content, which doesn't block pointer
  events — the checkbox still takes left/right/middle-click.
- **Chain-drag built now** (not deferred): move the head via the normal drop rules, then re-attach the
  tail with `placeAfter` (functional `setState` composes within one drop).

### Implementation
- `types.ts` — `linked?: boolean`.
- `utils.ts` — `extractLinkPrefix` (`+ `/`0+ `), `isTerminalState`, `chainIds(siblings, id)`,
  `findChain(dayItems, holdingItems, divisions, id)` (locates the render-sibling group — division
  grouping at top level, `children` nested, holding — then `chainIds`).
- `store.ts` — `setLinked(id, linked)`; `placeAfter(movingId, anchorId)` (extract + insert after the
  anchor, inheriting its placement: day division / Inbox-cleared / nested parent) via a new
  `insertAfterInTree` helper.
- `context/ItemCallbacks.tsx` + `App.tsx` — `onSetLinked`; chain-drag in `handleDragEnd`
  (`findChain` → `moveOne(head)` → `placeAfter` the tail; no-op if dropped onto the chain's own member).
- `hooks/useInlineItemEditing.ts` — link step in the live `handleChange` prefix pipeline.
- `components/ItemMenu.tsx` — Link/Unlink row.
- `components/CalendarItem.tsx` — `elderState` prop; derives `showLink`/`isLocked`, dims the block
  accent line, threads `elderState` to children. `ItemRow.tsx` — `0.5` content dim + chain glyph in
  the icon slot. `Division.tsx` / `DayView.tsx` / `HoldingArea.tsx` — pass `elderState` (prev sibling).

### Verification *(done 2026-06-16)*
1. ✅ `npm run build` + `npm run test:run` green — **338 passing** (new: `extractLinkPrefix`,
   `isTerminalState`, `chainIds`, `findChain` ×5 incl. division-bounded/nested/holding, `setLinked`,
   `placeAfter` ×4 incl. the chain-reassembly composition; `ItemMenu` Link/Unlink ×2; `ItemRow`
   locked-glyph + checkbox-still-clickable ×2).
2. ✅ Browser-verified (seeded local state): a linked younger renders dimmed with the chain glyph;
   completing the elder un-greys it (glyph stays); completing a **mid-chain** item un-greys only its
   immediate younger; typing `+ ` links and preserves the item text (`linked:true`, text intact); the
   item menu shows **Unlink from above** for a linked item and routing clears the flag. No console errors.
3. Chain-drag relocation is covered by the `placeAfter` composition store test (head move + tail
   re-attach lands the chain contiguous in the new division); the in-browser dnd-kit pointer gesture
   wasn't simulated (deferred to the Phase 13 manual pass).

### Deferred
- **Multi-item drag *preview*** (an overlay showing the whole chain in motion) — the app has no
  `DragOverlay`; only the drop *result* moves the chain today. Pairs with the Phase 13 DND overhaul.

---

## Phase 15.1 — Chain integrity across structural mutations *(shipped)*

### Goal
Phase 15 made only *drag* chain-aware. Make the whole mutation surface chain-coherent via four rules,
so create/indent/dedent/keyboard-move/bulk-move never silently split a chain or leave stale links.

### The four rules
- **R1 — splice preserves.** A newly inserted/dedented sibling links iff the sibling it displaces
  downward is linked (same-division gated at top level). `createItem` (incl. mid-text split),
  `createBefore`, `dedentItem`. → "create *between* linked items links them"; "dedent *into* a chain
  links it"; end-of-chain `Enter` stays unlinked.
- **R2 — leaving the group clears.** `indentItem`, `nestItemInto`, `moveItemToHolding` /
  `moveItemToDivision` / `moveItemToSlot`, `rescheduleItem` drop `linked` on the moved item.
- **R3 — chain-preserving relocations keep links.** `placeAfter`/chain-drag (Phase 15); chain-aware
  `moveItemSibling` (whole chain slides past one neighbor via `moveChainInList`; band-edge re-homes all
  members to the adjacent band); bulk `moveItemsToHolding` / `rescheduleItems` (keep `linked` iff the
  elder is in the moved set — `chainKeptIds`).
- **R4 — a head is never effectively linked.** First-in-group renders unlocked (`elderState == null`),
  so delete/reorder that removes an elder or promotes a member to head self-heals — no data fix.

### Implementation
- `utils.ts` — factored `resolveSiblings` (the single sibling-group resolver) out of `findChain`; added
  `prevSiblingId`. `store.ts` — `moveChainInList` + `chainKeptIds` helpers; R1 set / R2 clear / R3 keep
  threaded through the listed actions. No `types.ts` / storage / sync change.

### Confirmed product decisions
- End-of-chain `Enter` does **not** link (only "between" links).
- Keyboard sibling-move **and** bulk moves are chain-aware now (like drag).

### Verification *(done 2026-06-16)*
1. ✅ `npm run build` + `npm run test:run` — **352 passing** (new: `resolveSiblings`/`prevSiblingId`;
   R1 create-between/end-of-chain/createBefore/dedent; R2 indent/move clears; R3 bulk whole-vs-partial
   chain + chain-aware `moveItemSibling` same-band block-move + band-edge re-home).
2. ✅ Browser-verified live: `Enter` on the elder inserts a **linked** item between (chain A→X→B intact,
   two glyphs); `Cmd+Shift+↓` on a chain member slides the whole chain past the outside neighbor with
   links intact; no console errors. Indent/dedent/bulk covered by the store suite.

### Deferred
- Re-pointing nuance: indenting/deleting the *head* of a chain re-points the follower to its new prev
  sibling (adjacency), not carrying the chain. Acceptable; revisit only if it surprises.

---

## Phase 15.2 — Sever-on-complete + connector indicator *(shipped)*

Two refinements to the linked-items UX:

- **Completing/cancelling an elder severs the link** to its immediate younger (instead of merely
  un-greying it). `toggleDone` / `setItemState`, on a transition to a terminal state, clear `linked` on
  the next sibling (`severLinkToYounger`, using `resolveSiblings`). The younger is freed for good —
  re-opening the elder does not re-lock; a mid-chain completion makes the freed younger the new head of
  the remainder. The render lock stays derived; this only adds the mutation.
- **The linked indicator is now a connector between the two checkboxes** (a vertical line in the bullet
  column with a small link glyph centered in the gap), replacing the chain icon in the row's icon slot.
  Drawn in `CalendarItem` at `top: -16, height: 32` (bridges the 48px row pitch); `ItemRow` no longer
  takes `showLink`.

### Verification *(done 2026-06-16)*
1. ✅ `npm run build` + `npm run test:run` — **354 passing** (new store tests: `toggleDone` severs the
   younger; `setItemState cancelled` severs while `doing`/`todo` don't; re-opening doesn't re-link).
2. ✅ Browser-verified live: a 4-item chain shows connector lines + centered link glyphs between
   checkboxes; completing the head severs its link (line gone, younger un-greyed and freed) while the
   rest of the chain stays locked; no console errors.

### Deferred
- The connector assumes the elder is the directly-adjacent row; if the elder has *expanded children*
  between it and the younger, the line points up into the subtree rather than the elder's checkbox.
  Uncommon (chains are usually leaf siblings); revisit with the Phase 13 DND/line work.

---

## Phase 16 — Offline App-Shell & Reconnect Sync *(shipped)*

### Goal
Two complementary offline improvements: (1) make the **page itself** load with no network after a
first online visit (until now only the *data* was offline-first — the HTML/JS still had to come from
Render); (2) make an **unstable connection** degrade gracefully — keep editing offline, auto-sync the
moment the link returns, and show whether there are unsynced changes. The diverged ("changed on
another device") alert stays connection-gated — it can only fire on a real `409`.

### Decisions
- **Hand-rolled service worker** (`frontend/public/sw.js`), not `vite-plugin-pwa`. The prod bundle is
  served under `/static/` by WhiteNoise, but a SW only controls URLs beneath its own path — so it must
  live at the **origin root** (`/sw.js`) for `/` scope. Hand-rolling sidesteps the plugin's
  base/precache-manifest dance and keeps the dependency list tiny (matches the repo's minimal-deps
  ethos). Strategy: navigations network-first → cached-shell fallback; `/static/*` cache-first
  (self-populating); `/api/*` untouched (store owns sync). Registered **prod-only** (dev would fight
  Vite HMR; assets aren't under `/static/` there).
- **Django serves `sw.js` from root** (`config/urls.py`), with `Service-Worker-Allowed: /` +
  `Cache-Control: no-cache`. The `manifest.webmanifest` stays under `/static/` (a manifest's own URL
  doesn't constrain its `scope`/`start_url`, both `/`).
- **Save through one `flushSave`** shared by every trigger; advance the "in sync" marker
  (`lastSyncedRef`) **only on a successful ack** so a swallowed failure stays dirty and retries. A
  `savingRef` serializes PUTs so concurrent triggers can't race into a phantom `409`.
- **Reconnect trigger:** a `window 'online'` listener calls `refresh()` (flush + fetch). Foreground
  (`visibilitychange`) already existed; `online` closes the desktop-tab-stays-unsynced gap.
- **Unsynced indicator** (`store.unsynced`): amber pill (desktop) / dot (overflow menu); the conflict
  banner supersedes it.
- **Offline-boot reconcile** (`serverSeenRef`): distinguish a null PUT base meaning "clean server"
  from one meaning "the mount GET never landed." On reconnect, with no offline edits adopt the server;
  with offline edits + server data, surface a real conflict instead of a phantom `409` or a clobber.

### Implementation
- `frontend/public/sw.js`, `frontend/public/manifest.webmanifest`; `index.html` (`<link rel="manifest">`
  + `theme-color`); `src/main.tsx` (prod-only `navigator.serviceWorker.register('/sw.js')`).
- `backend/config/urls.py` — `service_worker` view + `path("sw.js", …)` ahead of the SPA catch-all.
- `src/store.ts` — `flushSave`, `savingRef`, `serverSeenRef`, `unsynced` state; rewritten debounce
  effect + `refresh` (guarded pre-flush + reconcile); `online` listener; conflict resolvers clear
  `unsynced`. `src/App.tsx` — `unsynced` pill/dot.

### Verification *(done 2026-06-16)*
1. ✅ `npm run build` green (SW + manifest land at `dist/` root; `index.html` manifest link rewritten
   to `/static/…`; `sw.js` registered via the untouched `/sw.js` string). `npm run test:run` — **344
   passing** (new: unsynced lifecycle, stays-unsynced-on-network-error, `online`-event retry,
   offline-boot conflict, offline-boot adopt-server). Backend `manage.py test state` — **12 passing**
   (new: `/sw.js` served from root with JS mime + `Service-Worker-Allowed`; missing file 404s, not the
   SPA shell).
2. Manual (prod build behind Django): load online once, go offline (DevTools), reload → app shell + last
   data render from cache; edit offline → amber "Unsynced" shows; back online → it clears and the PUT lands;
   edit on a second device meanwhile → first device's reconnect PUT raises the Load latest / Keep mine banner.

---

## Phase 17 — Modal editing (Normal / Edit modes) *(shipped)*

### Goal
A vim-like editing model with a **persistent current-item indicator** and an **Esc toggle**
between two modes:
- **Edit mode** — an item's `<input>` is focused (the existing `focusedItemId !== item.id`).
- **Normal mode** — no input focused, but a lightweight **chevron** points at the *current item*.

Plus the request-1 cleanup: **Esc on an empty item removes it** (covers a blank new item and a
mistaken "+ add item" under a division); **Esc on an item with text saves it** (was already true)
and drops to Normal mode on that same item.

### Decisions
- **Add `cursorItemId` alongside `focusedItemId`** (don't rename). `focusedItemId` stays the edit
  target so every existing `isEditing = focusedItemId === item.id` check is untouched; `cursorItemId`
  is the always-visible current item that *persists* into Normal mode. `editing = focusedItemId !==
  null`; `normal = focusedItemId === null && cursorItemId !== null`.
- **Indicator is a chevron, not a row highlight** — a left-edge `›` (indigo), absolutely positioned
  so there's no layout shift, shown in both modes. Named `isCursor` to avoid colliding with the
  existing `isCurrent` (the time-of-day "now" band).
- **Esc on empty deletes**, dropping the cursor to the previous item (reuses the Backspace-on-empty
  neighbor logic, routed through `onSetCursor` → Normal mode, not re-edit).
- **Blur also drops to Normal mode** keeping the cursor (`onEditingChange(false)` → `onExitEdit`), so
  clicking empty space leaves the indicator on the last item — a truly always-present cursor.
- **Normal-mode keys are minimal** (Esc/Enter = edit; ↑/↓ and k/j = move cursor). Richer single-key
  actions are deferred to **Phase 17-B** (Future).

### Implementation
- `utils.ts` — pure helpers `stepCursor(order, current, dir)` and `cursorAfterDelete(order, id)`.
- `App.tsx` — `cursorItemId` state + `cursorItemIdRef`; `onFocusItem` now sets both focus + cursor;
  new `onExitEdit(id)` (Edit→Normal, keep cursor) and `onSetCursor(id)` (move cursor, clear focus);
  a `window` `keydown` effect active only in Normal mode (bails when `activeElement` is an
  input/textarea/contenteditable or while Settings/conflict is open).
- `context/ItemCallbacks.tsx` — `cursorItemId`, `onExitEdit`, `onSetCursor`.
- `hooks/useInlineItemEditing.ts` — Esc branch split: empty → `onDeleteItem` + `onSetCursor(prev)`;
  non-empty → `commitEdit` (saves, exits to Normal via `onEditingChange(false)`).
- `components/CalendarItem.tsx` — `isCursor = cursorItemId === item.id`; re-wire
  `onEditingChange` to `onFocusItem`/`onExitEdit`; pass `isCursor`.
- `components/ItemRow.tsx` — `isCursor` prop + the chevron (row made `relative`).

### Verification *(done 2026-06-16)*
1. ✅ `npm run build` + `npm run test:run` green — **344 passing** (new: `stepCursor` ×3,
   `cursorAfterDelete` ×2).
2. ✅ Browser-verified (preview MCP, no console errors): click an item's text → Edit; **Esc** with
   text → saved, chevron on that item, Normal mode; **Esc** again → re-edits the same item; in Normal
   mode **↓** walks the chevron to the next item; click "+ add item" under an empty division then
   **Esc** on the blank input → row removed, chevron falls back to the previous item.

### Deferred → Phase 17-B
See Future #12.

---

## Phase 18 — Flow view (continuous scroll from today) *(shipped)*

### Goal
A second view mode beside the classic per-day view: a **continuous vertical scroll of days from
(logical) today onwards** — no past days — toggled by a **Day | Flow** segmented control next to
the header's Today button. Days stack: sticky date header ("Today" / "Tomorrow" / weekday), then
the day's Anytime + division bands rendered by the *same components* as the day view, so items
stay fully interactive (edit, complete, menus, keyboard, DnD).

### Decisions
- **Reuse, don't rebuild.** `FlowView` maps dates → the existing `Division`/`CalendarItem` stack;
  a small per-day `FlowDay` carries the sticky header + the Anytime band (same reveal rules as
  DayView). Empty future days render their full band scaffolding — consistent with the day view
  and instantly targetable for adds/drops.
- **Interaction retargets `selectedDate`.** Each day section captures pointer-down/focus →
  `navigateToDate(date)` (now a state no-op when unchanged). All selected-date store actions
  (add, Enter-create, indent, keyboard moves, same-band reorder, window edits) then hit the
  touched day with **zero action-signature churn**. In Flow the selected date is invisible —
  purely the action target; entering Flow resets it to today.
- **Dated drop targets.** Division droppable/container ids gain a per-day suffix
  (`<divId>@<date>`, incl. `anytime@<date>`; `splitDateSuffix` in utils). This both keeps
  dnd-kit ids unique across stacked days and gives cross-day drops for free: a dated target on
  another day routes to `rescheduleItem(id, date, division)`; same-day drops keep day-view
  semantics (`reorderDivisionItems` grew an optional `date` param).
- **Forward-only, growing window.** Starts at 14 days, +14 whenever scroll nears the bottom
  (one extension per render pass). No past days by design.
- **View mode is device-local** (`localStorage['hissycal-viewmode']`), like the theme — not synced.
- **Pull-to-refresh extracted** to `hooks/usePullToRefresh.ts` (was inline in DayView) and reused
  by both scroll containers.

### Implementation
- `utils.ts` — `addDaysISO`, `splitDateSuffix`.
- `store.ts` — `reorderDivisionItems(active, over, date?)`; `navigateToDate` same-date no-op guard.
- `components/FlowView.tsx` — new: day sections, sticky headers, per-day Anytime, growing window,
  scroll-to-top signal, pull-to-refresh.
- `components/Division.tsx` — optional `date` prop → namespaced droppable/container ids.
- `components/DayView.tsx` — pull-to-refresh moved to the shared hook (behavior unchanged).
- `App.tsx` — `viewMode` state + Day|Flow toggle; arrows/date label hidden in Flow; Today button
  also scrolls Flow to top; drag-end parses `@date` suffixes (band drops, item drops, reorders).

### Verification *(done 2026-07-03)*
1. ✅ `npm run build` + `npm run test:run` green — **380 passing** (new: `addDaysISO` ×3,
   `splitDateSuffix` ×2, `reorderDivisionItems` ×2, `navigateToDate` ×1, `FlowView` ×4).
2. ✅ Browser-verified (preview MCP, no console errors): toggle to Flow → days stack from today
   ("Today · Friday, Jul 3", "Tomorrow · …", weekday headers), arrows/label hidden, mode persists
   across reload; today shows past-stripes + live clock, future days don't; items render under
   their own day/band, loose items in that day's Anytime; "+ add item" on tomorrow's Morning
   creates the item **on tomorrow** in `morning` (pointer capture retargeted `selectedDate`);
   scrolling near the bottom extends 14 → 28 days; Today button scrolls back to the top; dark
   theme headers adapt; toggling back to Day restores arrows/label + single-day view.

---

## Phase 19 — Multiple Inboxes *(shipped)*

### Goal
Graduate Future #6 ("The Holding Phase") from a single flat `holdingItems` array to multiple
named, switchable, CRUD-able inboxes — a prerequisite for Phase 20's Vacuum action, which needs
somewhere fresh to put swept-up items.

### Decisions
- **A switcher, not simultaneous panels.** Exactly one inbox is ever rendered/interactive at a
  time (unlike Flow view's multiple simultaneous days). This meant drag-and-drop container ids
  and keyboard-nav order needed **zero** per-inbox namespacing — `'holding'` and
  `flatHoldingOrder` keep meaning "whichever inbox is currently active," resolved inside the
  store. The blast radius stayed at the data layer + a small switcher UI, not a DnD rewrite.
- **`activeInboxId` is device-local view-state**, following the exact `selectedDate` precedent:
  stripped from the synced document, carried forward from the previous local value on every
  server hydrate, falling back to the first inbox if that id no longer exists.
- **Two categories of store operation.** Generic "find this item wherever it lives" mutations
  (`updateAnywhere`/`extractFromAnywhere` and everything built on them) now search across **every**
  inbox, generalizing "try holding, else try each day" into "try each inbox, else try each day."
  Holding-panel-UI-scoped operations (add/reorder/keyboard create-indent-dedent inside the panel,
  sibling/chain resolution) scope to **only** the active inbox, since that's the only one rendered.
- **"Move to Inbox" targets whichever inbox is active** (not a fixed default) — asked and
  confirmed with the user, since the alternative (always a fixed inbox) would be surprising when
  the sidebar is pointed elsewhere.
- **Delete is blocked while an inbox is non-empty, or the last remaining one** — asked and
  confirmed; no bulk item-transfer-on-delete. The user empties an inbox before removing it.
- **Migration is read-time normalization, not a stored flag.** `normalizeInboxes()` accepts either
  the legacy `{ holdingItems }` shape or the current `{ inboxes }` shape and always returns the
  latter, applied at all three JSON read boundaries (`loadState`, `loadDemo`, `applyServerData`).
  The **fixed** fallback inbox id `inbox-default` (not a fresh UUID) matters for correctness: two
  devices independently normalizing the same not-yet-migrated legacy server blob converge on the
  same inbox instead of diverging into two different "Inbox"es. This app syncs real production
  data through a Django backend with **no server-side schema versioning** — a `localStorage` key
  bump alone (the usual "breaking schema change" convention) would do nothing for that data, so
  the migration function is the actual safety net, not the key. The `localStorage` key was
  deliberately **not** bumped, since the migration already makes the existing cache compatible in
  place and a bump would only force a pointless full re-fetch.

### Implementation
- `types.ts` — new `InboxData` (`{ id, name, items }`); `AppState.holdingItems` → `inboxes:
  InboxData[]` + `activeInboxId: string`.
- `utils.ts` — `normalizeInboxes()`; `stripViewState`/`collectExpanded` updated to map over
  `inboxes` and drop `activeInboxId` too.
- `store.ts` — `updateInboxes`/`extractFromInboxes`/`activeInbox`/`replaceInbox` helpers;
  `updateAnywhere`/`extractFromAnywhere`/`clearDivisionEverywhere`/`placeAfter` generalized to
  loop over `inboxes[]`; every holding-scoped action (`addHoldingItem`, `reorderHolding`,
  `nestItem`, `unnestItem`, `isNestedInHolding`, the holding branches of `createItem`/
  `createBefore`/`indentItem`/`dedentItem`/`moveItemSibling`) rewritten against `activeInbox(s)`;
  `moveItemToHolding`/`moveItemsToHolding` target the active inbox; `chainKeptIds` flattens across
  all inboxes (a bulk selection can span more than one); new `addInbox`/`renameInbox`/
  `deleteInbox`/`setActiveInbox` actions.
- `api/state.ts` — `SyncDocument.inboxes` (optional `holdingItems` retained read-only, one release,
  for a not-yet-migrated server blob).
- `sampleData.ts` — updated directly to the new shape (fixture data, no migration needed).
- `components/InboxSwitcher.tsx` — new: portaled popover (mirrors `ItemMenu`'s anchor/positioning/
  close-on-outside-click plumbing), click-to-switch (mirrors `RescheduleModal`'s division-picker,
  commits immediately), inline rename (mirrors `SettingsPanel`'s divisions-array pattern), `×`
  delete disabled + tooltipped when blocked, trailing "+ New inbox" row.
- `components/HoldingArea.tsx` — static "Inbox" label → clickable switcher trigger showing the
  active inbox's name.
- `App.tsx` — `activeInboxItems` memo replaces every `state.holdingItems` read; new inbox
  props/callbacks threaded to `HoldingArea`.

### Verification *(done 2026-07-08)*
1. ✅ `npm run build` + `npm run test:run` green — **410 passing** (new: `normalizeInboxes` ×5
   direct + migration/CRUD/active-scoping/cross-inbox coverage in `store.test.ts`, `InboxSwitcher`
   component tests ×7).
2. ✅ Browser-verified (preview MCP, no console errors): sample data's single `holdingItems` item
   migrated cleanly into one "Inbox" on load; switcher popover lists inboxes with live item
   counts; "+ New inbox" creates and switches immediately; renaming updates the panel header live;
   delete is disabled (greyed, tooltipped) on a non-empty or last-remaining inbox and works once
   emptied, falling back the active inbox correctly; reload round-trips through `localStorage`
   with no data loss.

---

## Phase 20 — Vacuum Action *(shipped, depends on Phase 19)*

### Goal
One click to collect every unfinished item from previous days into a freshly named inbox
("Vacuumed 2026-07-08"), so a missed day doesn't mean permanently losing track of what didn't
get done. Bundled with retiring the unused Export day / Import day / Save / Reset header actions.

### Decisions
- **Recursive split, not whole-day sweep** — asked and confirmed with the user. Walking each past
  day's tree top-down: an item whose own state is `todo`/`doing` is extracted **whole** (its
  subtree moves as one unit, no further recursion); an item whose own state is `done`/`cancelled`
  **stays**, but its children are recursed into individually — so a finished block sheds its
  still-unfinished children while keeping the finished ones in place.
- **Field clearing matches `moveItemToHolding`** — only the extracted top-level item's own
  `startTime`/`division`/`linked` are cleared, not its children's.
- **Scope: every day `< todayISO()`, no cutoff.** Today and future days are never touched.
- **No-op guard** — nothing created when no past day has anything unfinished; naturally idempotent
  on a second run.
- **No confirmation dialog** — matches the app's existing no-confirmation convention on one-click
  actions (Delete, the now-deprecated Reset).
- **Deprecate, don't delete** — Export/Import/Save/Reset's store actions (`exportDay`,
  `importDayItems`, `saveAsDemo`, `resetToSample`) stay defined in `store.ts`; only their `App.tsx`
  UI wiring (buttons, destructuring, the hidden file input, `handleImportFile`) was removed.

### Implementation
- `store.ts` — `splitUnfinished()` (recursive kept/vacuumed split per day, reuses `isTerminalState`)
  + `vacuumUnfinishedItems()` (sweeps all past days in one `setState` pass, creates the inbox
  directly via `newId('inbox')`, switches `activeInboxId` to it).
- `App.tsx` — `dayActions` array shrunk to a single "Vacuum" entry (`vacuumUnfinishedItems()` +
  un-collapsing the sidebar so the result is visible); `importInputRef`/`handleImportFile`/hidden
  `<input type="file">`/`parseDayTemplate` import removed (unused now); the four deprecated store
  actions removed from `App.tsx`'s destructuring (kept in `store.ts`'s return object, so no
  `noUnusedLocals` violation — that flag only trips on unused *local bindings*, not unused object
  properties on a hook's return value).

### Verification *(done 2026-07-08)*
1. ✅ `npm run build` + `npm run test:run` green — covered by the same **410 passing** run as
   Phase 19 (new: `vacuumUnfinishedItems` ×4 — basic sweep, recursive block split, no-op guard,
   idempotency — plus the `App.test.tsx` header-menu assertion updated from the four deprecated
   labels to `Vacuum`).
2. ✅ Browser-verified (preview MCP, no console errors): added an unfinished item to a past day,
   clicked Vacuum from today — a new "Vacuumed `<date>`" inbox appeared, switched-to automatically,
   containing the sample data's unfinished blocks (Workout, Lunch, Focus Block, etc.) plus the
   manually-added item, each with its internal structure/times intact; the swept day's `items`
   confirmed empty via `localStorage`; header now shows only "Vacuum" (desktop toolbar and mobile
   overflow menu), no Export/Import/Save/Reset.

---

## Phase 21 — Item History (Provenance) *(shipped)*

### Goal
Graduate Future #28 (raised alongside Phase 20's Vacuum) into a shipped feature: a lightweight,
read-only log on each item answering "where did this come from," surfaced via a new "History…"
item-menu row. Explicitly **not** a full audit trail — see Decisions.

### Decisions
- **Provenance-only, not a full audit trail** — asked and confirmed with the user's original
  framing. Only two kinds of event are logged: creation, and a move that changes an item's **day
  or inbox identity**. Same-day division/time tweaks, priority, text edits, indent/dedent,
  nesting, and drag-reorders are never logged — logging every field edit would need many more
  call sites and grow the synced JSON blob unboundedly.
- **A single generic `moved` type**, not separate `movedToInbox`/`rescheduled` types. Both
  `from` and `to` are a `HistoryLocation` union (`{kind:'day', date, division?}` or
  `{kind:'inbox', inboxId, inboxName}`), so one event type covers day→day, day→inbox, and
  inbox→day moves uniformly — the `kind` values in `from`/`to` already say which. `vacuumed` stays
  a separate type since Vacuum's "where was this swept from" was the original motivating use case
  and deserves its own label in the log rather than reading as a generic "moved."
- **A same-location guard, not "log every extraction."** `moveItemToSlot`/`moveItemToDivision`
  can pull an item from *any* context (including cross-day/cross-inbox drag-drops directly onto a
  division or time slot), so they needed instrumenting too, not just `rescheduleItem`/
  `moveItemToHolding` — but a same-day placement tweak through the same code path must NOT log.
  `sameLocation()`/`withMoveHistory()` (`store.ts`) compare day/inbox **identity** only (ignoring
  division/time) and skip the append when nothing about "where it lives" actually changed.
- **Inbox names are snapshotted at event time**, not looked up live — a `HistoryLocation` of kind
  `'inbox'` carries `inboxName` alongside `inboxId`, so a later rename or delete of that inbox
  doesn't retroactively rewrite what a past entry says.
- **Capped at 20 entries per item** (`appendHistory` in `utils.ts`, oldest dropped first) —
  bounds both the per-item array and the synced document's growth, consistent with the "no
  unbounded growth" concern raised when this was first scoped as a Future item.
- **`created` has no `from`/`to`** — the current location is self-evident from where the item
  sits; recording it would be redundant with what's already on screen.

### Implementation
- `types.ts` — `HistoryLocation`, `HistoryEntry`, `CalendarItem.history?`.
- `utils.ts` — `appendHistory()` (cap + append).
- `store.ts` — `nowISO`/`locateItem`/`sameLocation`/`withMoveHistory` helpers; `makeNewItem`
  stamps `created` (covers `createItem`/`createBefore`/`addItemToDivision`), `addHoldingItem`
  stamps it inline; `moveItemToSlot`/`moveItemToDivision`/`rescheduleItem`/`moveItemToHolding` +
  bulk `rescheduleItems`/`moveItemsToHolding` stamp `moved` via `withMoveHistory` (guarded);
  `splitUnfinished`/`vacuumUnfinishedItems` stamp `vacuumed` (always, no guard needed — a vacuum
  sweep is always day→inbox).
- `components/ItemHistoryModal.tsx` — new: centered/portaled read-only modal (mirrors
  `RescheduleModal`'s overlay, no actions), resolves division ids to names via
  `divisionsForDate` from `ItemCallbacks`, empty state for pre-Phase-21 items with no `history`.
- `components/ItemMenu.tsx` — new "History…" row (mirrors "Re-schedule…"'s
  owned-by-parent-row-so-it-survives-menu-close pattern).
- `components/ItemRow.tsx` — `historyOpen` state + render, alongside the existing
  `rescheduleOpen`.

### Verification *(done 2026-07-13)*
1. ✅ `npm run build` + `npm run test:run` green — **431 passing** (new: `appendHistory` ×3 in
   `utils.test.ts`; creation/move/same-location-guard/bulk/cap/vacuum coverage in `store.test.ts`;
   `ItemHistoryModal.test.tsx` ×5; `ItemMenu.test.tsx` "History…" row test).
2. ✅ Browser-verified (preview MCP, no console errors): created an item, opened History → showed
   a single "Created" entry with a real timestamp; moved it to the Inbox via the item menu, opened
   History again → a second "Moved: Mon, Jul 13 · Morning → Inbox" entry appeared alongside the
   original "Created" one.

---

## Phase 22 — On-screen edit toolbar (mobile keyboard accessory bar) *(shipped)*

### Goal
Surface the reorder / nest / dismiss actions on touch, where they're currently unreachable: the
`Cmd+Shift+↑↓`, `Tab`/`Shift+Tab`, and `Escape` shortcuts need a physical keyboard, and the row's ⋯
menu / quick actions / time clock are all **hover-only** (invisible on touch). A web app can't add
buttons to the native software-keyboard accessory bar, so we render our own floating bar above it.

### Decisions
- **Option A — `visualViewport`-anchored bar.** Chosen over the Chromium-only `VirtualKeyboard` /
  `env(keyboard-inset-*)` API and over an always-fixed bottom bar (covered by the keyboard while
  typing). `visualViewport` is the only PWA-cross-platform mechanism (iOS Safari **and** Android).
- **"Always" (mobile + desktop), not touch-gated.** Renders whenever an item is being edited; on
  desktop `visualViewport.height === innerHeight`, so the inset is 0 and the bar sits at the window
  bottom. (A `pointer: coarse` gate is a trivial future tweak if the desktop bar proves noisy.)
- **Fuller cluster:** Move up · Move down │ Outdent · Indent │ Done — not just up/down. The bar
  exists anyway, and this makes the other hover-only structural actions reachable on touch.
- **Buttons `preventDefault` on `pointerdown`** so focus stays in the `<input>` (keyboard stays
  open; App-level Normal-mode key handler stays dormant). Actions reuse the exact keyboard recipes
  via a new `barActions` object returned from `useInlineItemEditing` (so the `isMovingRef`
  focus-guard and `commitEdit` semantics aren't re-implemented).

### Implementation
- `hooks/useInlineItemEditing.ts` — new `barActions` (`moveUp`/`moveDown`/`indent`/`dedent`/`done`),
  returned from the hook. Move up/down mirror the `Cmd+Shift+↑↓` handler (set `isMovingRef`, call
  `onMoveItemSibling`, re-focus — no commit); indent/dedent mirror `Tab`/`Shift+Tab`; done `blur()`s
  the input.
- `components/EditKeyboardBar.tsx` — new: `createPortal` bar to `<body>`, `visualViewport`
  resize/scroll listener drives the `bottom` inset, button cluster with SVG icons.
- `components/ItemRow.tsx` — pulls `barActions` from the hook; renders `<EditKeyboardBar>` when
  `isEditing`.

### Verification *(done 2026-07-24)*
1. ✅ `npm run build` + `npm run test:run` green — **435 passing** (new: `ItemRow.test.tsx` "edit
   keyboard bar" block — present-only-while-editing, Move up/down → `moveItemSibling` + re-focus,
   Indent/Outdent → `indentItem`/`dedentItem`, Done → input blur).
2. ✅ Browser-verified (preview MCP, no console errors): clicked into a new item → bar appeared at
   the window bottom with the five buttons; added a second item and clicked **Move up** → the two
   items swapped order and focus stayed on the moved item (keyboard would stay open); **Done**
   committed the text and dismissed the bar (input blurred, edit mode exited). Confirmed via JS that
   a toolbar `pointerdown` is `defaultPrevented` and keeps `document.activeElement === input`.

---

## Long-term Product Milestones

| Milestone | Summary |
|---|---|
| Multi-day & Navigation | Scroll past/future days, date switcher, recurring items, backfill mode, akrasic bankruptcy marker |
| Tags & Search | Inline tag system, cross-day filter view, GTD context lists |
| Backend & Sync | User accounts, cloud sync, REST/tRPC API, multi-device |
| Social Layer | Shared calendars, appointment booking, shared mode visibility |

### Collaboration & sync evolution

HissyCal's data is a **movable nested tree** (`children[]`, with reorder + re-parent). Trees with concurrent moves are the hard case for every sync strategy, so the path is staged. Phase 9 ships the simplest thing (blob) but bakes in the cheap forward-compat moves (9-F) so later stages aren't a rewrite.

- **Stage 0 (Phase 9, shipped):** one-row `AppState` blob. Forward-compat already in place: UUID ids, view-state (`expanded`/`selectedDate`) kept device-local + stripped from the synced doc, `updated_at` returned.
- **Stage 0.5 (shipped) — optimistic-concurrency guard.** Replaced the original blind last-write-wins with a `409`-on-stale-write check (the client echoes the last-seen `updated_at` as `base_updated_at`; server rejects if the row advanced). The client pauses auto-save and shows a **Load latest / Keep mine** banner. This is *conflict detection*, not merge — it stops the silent cross-device clobber (the failure that motivated it: edit desktop → edit a stale mobile tab → mobile's PUT stomps desktop) without the Stage 1 row-normalization. Cheap (the `updated_at` infra already existed) and a strict improvement; Stage 1 still supersedes it with per-item auto-merge.
- **Stage 1 — me across devices (no CRDT):** normalize the tree into rows — `Item { id, calendar_id, parent_id (null=root), day (null=holding), position, …content…, updated_at, deleted (tombstone), last_writer }`. Concurrent edits to *different* items then merge automatically; same-item/same-field conflicts resolve by `updated_at` (row/field LWW). Ordering becomes a **fractional-index `position` string** (Figma-style), not an array index. Still plain Django/DRF.
- **Stage 2 — team calendar (not a CRDT problem):** real `User`/`Calendar`/`Membership` models, per-calendar roles (owner/editor/viewer), authorship; retires the single shared token. Conflict *policy* (surface divergence, per HissyCal's "conflicts are surfaced, never auto-resolved" principle) matters more than mechanism here. Land before any CRDT work.
- **Stage 3 — live co-editing (CRDT):** only when real-time multi-writer + offline-merge is wanted. Text fields → a text CRDT (`Y.Text`) is nice-to-have (whole-string LWW is fine for short titles); the **tree is the real reason and the trap** — naive CRDTs model a move as delete+insert and can duplicate nodes or create cycles. Use Kleppmann's "highly-available move operation for replicated trees" (HLC + cycle-safe moves) on top of Yjs/Automerge; the server becomes an op-log relay rather than source of truth. Stage 1's `parent_id`+`position`+timestamp+tombstones is exactly the substrate this upgrades into — nothing thrown away.

---

## Mobile Track (Phases M0–M4) — proposed 2026-09-09

A parallel track (separate from the numbered web phases): HissyCal on iOS **and** Android, an
Apple Watch app + complication (quick entry + reduced item management), and home-screen widgets on
both platforms (today's items + an add button). Backend sync gets a mobile-motivated upgrade in M0.

### Architecture decision — React Native + Expo *(decided 2026-09-09)*

Three candidate shapes were weighed:

| Option | Phone app | Reuse | Verdict |
|---|---|---|---|
| **React Native + Expo** ✅ | Rebuild UI in RN; share `types.ts`/`utils.ts`/api client as a TS package | Logic + one codebase for both phones | **Chosen** — `react-native-gesture-handler` (real native gesture recognizers) + Reanimated worklets (gesture→transform on the UI thread, 120Hz-capable) can plausibly hit the Things drag bar; de-risked by the M1a spike |
| Capacitor shell | Existing web UI in a WKWebView/WebView wrapper | ~100% of web UI | **Rejected** — its whole advantage was UI reuse, and the mobile-web UX won't be reused (K plans to rework it separately). WebView drag is also structurally unable to hit the snappiness bar: touch events on the JS main thread compete with React renders, WebView rAF is often 60Hz-capped on ProMotion, no `UIGestureRecognizer` arbitration, JS-driven drag auto-scroll, bridge-latency haptics |
| Two native apps (SwiftUI + Compose) | Full rewrites ×2 | None (port time math to Swift **and** Kotlin) | Highest feel ceiling, but everything ships twice + permanent 3-way logic drift with the web TS. **Fallback if the M1a spike fails:** native iOS-first, Android deferred |

*(Flutter was dismissed without a spike: strong perf but zero TS reuse and emulated rather than
native platform feel.)*

**Key insight:** the framework choice only affects the *phone app*. The watch app, the iOS
widget, and the Android widget are **native code under every option** (watchOS has no
RN/web runtime; widgets are WidgetKit/Glance by platform mandate). So the shape is: one Expo app +
three small native "today list" surfaces that talk to the backend and/or a shared local snapshot.

**The known risk (what M1a exists to burn down):** HissyCal's drag is a *nested tree* with
cross-band moves — no off-the-shelf sortable list (e.g. `react-native-draggable-flatlist`) covers
it, so it's custom Reanimated-worklet work, and the last mile of feel (spring curves, pickup lift,
haptic timing) is hand-tuned rather than free like UIKit.

Repo layout: extract a **`packages/shared`** npm-workspace package — `types.ts`, the pure parts of
`utils.ts` (time math, prefix/time parsers, `flatDayOrder`), and the api client — imported by both
`frontend/` and the new `mobile/` Expo app. Vitest suites move with the code they test.

Native-surface plumbing shared by M2/M3:
- **Snapshot bridge.** A tiny Expo native module `writeWidgetSnapshot(json)`: the app calls it
  after every successful sync/save with a compact today-document (date, items with id/text/type/
  done/times/division, inbox count). iOS writes to the **App Group** container +
  `WidgetCenter.reloadAllTimelines()`; Android to `SharedPreferences` + Glance update. Widgets render
  offline from the snapshot and never parse the full `AppState`.
- **Deep links.** `hissycal://add` (quick-add sheet, focused input) and `hissycal://item/<id>`,
  handled by the app's router; used by the widgets' ＋ button.
- **Token sharing.** The shared API token lives in the app; iOS mirrors it into an App-Group
  Keychain entry (widgets + watch read it), Android into `EncryptedSharedPreferences`.
- **Native targets in an Expo project:** widget/watch targets live alongside the app via config
  plugins (`expo-apple-targets` for WidgetKit/watchOS; the Android Glance module in the prebuilt
  `android/` project). CNG/prebuilt dirs are committed once targets exist.

### Phase M0 — Backend sync v2: scoped endpoints (server-side small-op merge)

Why: with a fleet of writers (web, two phones, watch, two widgets) the whole-blob PUT +
`base_updated_at` guard turns every quick action into a potential 409 + manual banner, and forces
tiny clients (watch, widget timeline providers) to download the entire state. This phase is
**"Stage 0.75"** of the [Collaboration & sync evolution](#collaboration--sync-evolution) — it keeps
the blob as the source of truth (no Stage 1 row-normalization yet) but adds endpoints whose writes
the *server* merges into the blob under a row lock, so small ops never conflict:

- `GET /api/today?date=YYYY-MM-DD` → the compact today-document (same shape as the widget snapshot).
  Cheap enough for a widget timeline refresh or a watch fetch.
- `POST /api/items` → quick-add `{ text, date?, division?, startTime?, inbox? }`; server appends to
  the day's top level (or the active inbox), assigns a UUID, returns it. No `base_updated_at` needed.
- `PATCH /api/items/<id>` → `{ done?, text?, startTime?, endTime? }`; server finds the item anywhere
  in the tree and mutates in place. Enough for check-off from watch/widget.
- All three use `select_for_update()` on the singleton row; the existing full-blob GET/PUT (web +
  phone app) is unchanged, and `updated_at` still advances so full clients detect the change.
- Django tests for each endpoint (append targets, tree-deep PATCH, concurrent-op serialization).

Deferred to Stage 1 (unchanged): per-item `updated_at` + auto-merge of full-blob writes,
revision-based delta pull, push notifications, per-device tokens.

#### Implementation *(built 2026-09-09)*

- [`backend/state/blob.py`](backend/state/blob.py) — pure helpers over the stored blob:
  `normalize` (None/legacy `holdingItems` → the current `{days, inboxes}` shape, fixed
  `inbox-default` id mirroring the shared `normalizeInboxes`; the legacy key is consumed, never
  written back), `default_date` (server-local today honoring the synced `dayStartHour` — callers
  should still pass `?date=`, the server clock isn't the user's), `flatten_items` (depth-first
  compact rows with `parentId`/`depth`; `done` = state `done` **or** `cancelled`), `find_item`
  (tree-wide, days + inboxes), `new_item` (server-assigned `item-<uuid4>`, `created` history
  entry, no view-state fields).
- [`backend/state/views.py`](backend/state/views.py) — `TodayView` (read-only),
  `ItemsView.post` and `ItemView.patch` each wrap read-modify-write in
  `transaction.atomic()` + `select_for_update().get_or_create` on the singleton row, so
  concurrent small ops serialize instead of clobbering. POST validates non-empty `text` (400),
  returns `201 {id, updated_at}`; PATCH applies only the keys present (`done` ↔ state mapping,
  explicit `state` wins; `null` start/end clears), `404` on unknown id. The full-blob GET/PUT
  is untouched.
- **Documented friction (by design at Stage 0.75):** a scoped write advances `updated_at`, so a
  full-blob client holding an older base gets a 409 on its next PUT and resolves via **Load
  latest** — the widget's item is never silently clobbered (pinned by a test). Stage 1's
  per-item merge removes that banner; M0 removes conflicts only for the *small-op* writers.

#### Verification *(done 2026-09-09)*

1. ✅ `python backend/manage.py test state` — **28 tests green** (12 existing + 16 new: auth on
   all three routes, empty-state today, tree-position flatten + done/cancelled mapping, day
   filtering, legacy-holding inbox count, POST creating the row from nothing / appending / inbox
   targeting / legacy normalization / 400s, PATCH deep-nested + inbox reach / state-vs-done
   precedence / time clearing / 404, and the stale-full-PUT-409-after-scoped-write interaction).
2. ✅ **Live E2E (local Django + iOS Simulator):** `GET /api/today` returned the seeded day
   flattened with `parentId`/`depth`; `POST /api/items` (`"From the widget"`, afternoon, 16:30)
   returned a server id; `PATCH {done:true}` flipped it; a second `/api/today` showed it done —
   and the **mobile app hydrated it into the Afternoon band** (checked, struck through, 4:30pm),
   demonstrating the widget → backend → app loop end-to-end.
3. ✅ Deployed via merge to `main` (auto-deploy); prod routes respond (401 without the token).

### Phase M1a — Drag-feel spike (go/no-go gate)

A throwaway Expo screen that answers exactly one question: *can Reanimated worklets deliver a
Things-grade drag on HissyCal's data shape?* Build a nested draggable list (blocks with children,
2–3 divisions) with: long-press pickup (lift + shadow + haptic), UI-thread drag transform, sibling
reorder with animated gap-opening, re-parent into/out of a block, cross-band move, drag auto-scroll,
interruptible spring drop. **Test on the physical iPhone and Android phone, not simulators** —
feel is the deliverable.

- Go → M1b. No-go → fall back to native iOS-first (SwiftUI), Android deferred; M2/M3 unchanged.
- Verify: side-by-side against Things on the same device; K makes the call.

#### Implementation *(built 2026-09-09 — [`mobile-spike/`](mobile-spike))*

Expo SDK 57 / RN 0.86 / Reanimated 4.5 / gesture-handler 2.32 + expo-haptics, runnable in
**Expo Go** (no dev build needed): `cd mobile-spike && npx expo start`, scan the QR on each phone.

- [`src/logic.ts`](mobile-spike/src/logic.ts) — all drag semantics as **pure, worklet-safe
  functions** (no RN imports): `flatten` (divisions → uniform row list, depth 0/1),
  `spanLenAt`/`buildCompact` (a dragged block carries its contiguous child rows; slot math runs
  against the list minus that span), `resolveDrop` (slot from drag-y, depth from drag-x, with
  structural rules: only depth 0 after a division header; forced first-child between a block header
  and its children; mid-children-run stays a child; outdent only at the end of a run; dragged
  blocks pinned to depth 0, snapping to the nearest valid slot; resolves destination division +
  sibling index), `applyDrop` (immutable tree commit).
- [`src/DragList.tsx`](mobile-spike/src/DragList.tsx) — the feel. Rows absolutely positioned;
  **zero React renders during a drag** (state is touched once, on drop-commit). Per-row
  `Gesture.Pan().activateAfterLongPress(220)`; a `useFrameCallback` worklet recomputes finger
  position (translation + scroll delta, so auto-scroll keeps working with a still finger), drives
  edge auto-scroll via `scrollTo`, and re-resolves the target each frame. Pickup = spring-driven
  `stackT`: card materializes (bg fade-in, scale 1.03, shadow), a block's children collapse into a
  Things-style pile under the header (9pt offsets, count chip); siblings spring apart to open the
  gap at the resolved slot; the card's left edge springs to the resolved depth's indent
  (re-parent preview); drop springs into the gap and fans children back out. Haptics: medium impact
  on pickup, selection tick on slot change, light impact on drop.
- [`src/logic.test.ts`](mobile-spike/src/logic.test.ts) — 21 vitest cases over the pure logic
  (spans, slot clamping, every depth rule, cross-division resolution, subtree-intact moves,
  no-op round-trip, input immutability, commit-layout invariant). `npm run test` in `mobile-spike/`.
- **Drop "text-swap flash" fixes (three parts).** Device testing surfaced a brief flash at drop
  where the dragged item and a neighbor row appeared to swap. Frame-by-frame analysis of a screen
  recording (ffmpeg/AVFoundation frame extraction) showed the dominant cause: the thumb's final
  micro-movement on release flipped the resolved slot one row past the *visible* gap (the gap
  animation lags the slot by a spring), so the card and the neighbor sprang past each other in
  opposite directions — with the neighbor vanishing behind the opaque card. Fixes:
  1. **Slot hysteresis** — the raw slot only changes once the card moves 0.15 rows past a
     boundary, so a release-instant flicker can't retarget; the drop always lands in the gap the
     user sees.
  2. **Render-generation guard** (`genRef`/`genSV`, bumped per commit) — styles apply drag math
     only when the drag's generation matches the rendered rows, so the first post-commit render
     deterministically uses idle layout (`top = index * ROW_H`). Flicker-free because idle layout
     equals the sprung landing positions exactly (dragged header re-flattens to precisely `slot`,
     subtree contiguous, every other row shifted by the insertion) — pinned by the four
     "commit layout invariant" tests.
  3. **Post-render retirement** — `commit` no longer resets the drag shared values synchronously
     (the old rows still on screen would repaint at stale idle indexes for a frame); a
     `useEffect` on the new rows resets them after the re-render, guarded by the generation so a
     freshly started drag is never clobbered.
- Throwaway by design: self-contained model (`SpikeItem`, two levels), sample data, no shared
  package, no persistence. A Reset button restores the sample.

#### Verification *(done 2026-09-09 — verdict: GO)*

1. ✅ `npm run test` in `mobile-spike/` — 21 vitest cases green; `npx tsc --noEmit` clean.
2. ✅ Rendered in Expo Go on the iOS Simulator (iPhone 17 Pro, iOS 26.3): bundle clean, division
   headers / block accent bars + count chips / indented children all correct; safe-area fix
   confirmed (switched deprecated RN `SafeAreaView` → `react-native-safe-area-context`).
3. ✅ **The gate — K's hands-on verdict: "this interface is good enough" → GO.** One defect found
   in testing: a brief flash at drop swapping the dragged item's text with the drop zone's. A
   first fix (generation guard alone) didn't clear it on device; K's screen recording, analyzed
   frame-by-frame, showed the release-instant slot flip past the visible gap as the dominant
   cause — fixed with the three-part fix above (hysteresis + generation guard + post-render
   retirement); regression pinned by the commit-layout-invariant tests, bundle re-verified
   loading clean in Expo Go.
4. *(Simulator note: headless touch injection / the live panel need a one-time
   `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer` on this Mac — drags were
   judged on device instead. ProMotion reminder for M1b: Expo Go may cap at 60Hz; a dev build
   with `CADisableMinimumFrameDurationOnPhone` unlocks 120Hz.)*

**M1a complete → proceed to M1b** (Expo app build-out + `packages/shared` extraction).

### Phase M1b — Expo app build-out (iOS + Android)

- `packages/shared` extraction (workspace package; `frontend` switches its imports; web tests stay
  green) — can start in parallel with M1a.
- `mobile/` Expo app: today/Flow-style list, check-off, quick add with the shared prefix parsers,
  reschedule, inbox, edit text/time. **Mobile-first redesign** — not a port of the web UI (K is
  reworking the mobile-web UX separately; see Future). Drag interactions from the M1a spike,
  productionized.
- Sync: same localStorage-style local-first model backed by `AsyncStorage`/`expo-sqlite` + the
  existing full-blob GET/PUT with `base_updated_at`; token entry screen; deep-link quick-add route;
  snapshot-bridge module skeleton (M2 consumes it).
- Distribution: EAS Build → TestFlight (needs the **Apple Developer Program, $99/yr** — also
  required for App Groups + widgets + watch on device) and direct APK / Play internal testing.
- Verify: app on both physical devices syncs against hissycal.onrender.com, edits round-trip with
  the web app, quick-add deep link opens the sheet.

#### Implementation *(built 2026-09-09)*

**Stage 1 — [`packages/shared`](packages/shared)** (pure TS source, no build step; consumed via
`file:` deps by both apps — Vite's esbuild and Metro's babel each transpile it directly):
- `types.ts` verbatim; `utils.ts` minus the web-bound bits (React CSS styles, `divisionBg`,
  localStorage prefs read); the sync client as **`createStateApi({ baseUrl, token })`** — the web
  binds Vite env + localStorage, mobile binds its settings.
- Platform seams: `setDayStartHourProvider()` (web registers the localStorage prefs read, so
  `todayISO()` keeps its old default everywhere) and a Hermes-safe UUID fallback in `newId`.
- `frontend/src/{types,utils}.ts` became re-export shims — no import churn across ~30 files;
  `api/state.ts` keeps its exact call surface. Build + all 450 web tests green unchanged.

**Stage 2 — [`mobile/`](mobile)** (Expo SDK 57, dark-first, single screen + sheets):
- [`src/drag/logic.ts`](mobile/src/drag/logic.ts) — the spike's drop semantics generalized to real
  `CalendarItem` trees over **bands** (semantics-free groups: day = Anytime + divisions, inbox =
  one band, so both views share the engine). Full-depth rendering; spans = visible subtree; outline
  slot rules (never split parent/children, never orphan the next row) with **drop depth capped at
  {0,1}** for v1; blocks pinned top-level; no "into" a collapsed parent.
- [`src/bands.ts`](mobile/src/bands.ts) — day↔bands mapping. Division stamping happens only on the
  dragged item (Anytime clears it); untouched items keep unknown-division fields verbatim.
  **Anytime is always emitted** — the commit-layout-invariant test caught that a header appearing/
  disappearing with its contents would shift every row at drop-commit (the M1a flash class).
- [`src/drag/DragList.tsx`](mobile/src/drag/DragList.tsx) — the M1a engine with all three
  flash fixes (hysteresis, generation guard — now bumped on *every* bands change, so a mid-drag
  sync hydrate degrades gracefully — and post-render retirement), plus real row content: tappable
  state ring (done ✓ / doing dashed / cancelled ×), priority `!`s, compact time labels, collapse
  chevron, note dashes, block accent bars.
- [`src/store.ts`](mobile/src/store.ts) — local-first AsyncStorage + the web's sync contract:
  boot loads cache then hydrates (GET), edits mark-dirty → debounced 1.2s PUT with
  `base_updated_at`, 409 → **Load latest / Keep mine** banner, foreground refetch only when no
  edits are pending, PUTs paused until a successful hydrate (a stale device can't clobber the
  server), and `settings` echoed verbatim so a mobile save never drops the web's division config.
  Actions: toggle/set state, priority, text edit + quick add through the shared prefix pipeline
  ([`src/parse.ts`](mobile/src/parse.ts) — type/priority/time in either order), times, delete,
  move-to-inbox (clears `startTime`+`division`, history entry), re-schedule (times preserved,
  history entry), day/inbox drag commits, expanded as local-only view state.
- App shell: date header (‹ › nav + tap-for-today), Inbox toggle, settings sheet (API URL + token;
  `EXPO_PUBLIC_API_URL`/`_TOKEN` as dev defaults), quick-add sheet (destination chips defaulting
  to the division whose window contains now), edit sheet (text/times/state/priority/re-schedule/
  move/delete), `hissycal://add` deep link, widget-snapshot stub
  ([`src/native/widgetSnapshot.ts`](mobile/src/native/widgetSnapshot.ts)) rewritten natively in M2.
- 17 vitest cases ([`src/drag/logic.test.ts`](mobile/src/drag/logic.test.ts)): band mapping,
  depth rules, division stamping, subtree moves, the commit layout invariant, parse pipeline.

#### Verification *(in progress)*

1. ✅ `npm run test` — mobile 17/17; frontend 450/450 unchanged post-extraction; both `tsc` clean.
2. ✅ **E2E against a real backend (iOS Simulator + local Django):** seeded the blob over the API,
   app cold-start hydrated it — synced **settings divisions** replaced the defaults, Anytime band
   showed the loose task, block rendered with accent/time-range/children (priority `!!`, done row
   checked + struck), note dash, `!` + `3pm` on the afternoon task.
3. ✅ Deep link (`…/--/add` in Expo Go ≙ `hissycal://add` in a real build) opened the quick-add
   sheet, input focused, **Afternoon chip pre-selected** (now ∈ its synced window).
4. ⏳ Touch flows (drag, check-off, sheets) verifiable in-sim only after
   `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`; on-device: run
   `cd mobile && npx expo start`, scan QR in Expo Go on both phones, point Settings at
   hissycal.onrender.com + the shared token, and confirm edits round-trip with the web app.
5. ⏳ EAS Build → TestFlight/APK once the Apple Developer Program membership exists (M2/M3 need it
   regardless); `eas.json` committed.

### Phase M2 — Home-screen widgets

- **iOS (WidgetKit, SwiftUI):** medium + large families listing today's remaining items (time,
  text, done state, division color dot) from the App-Group snapshot with `GET /api/today` as
  refresh fallback; timeline entries scheduled at each item's `startTime` so "what's next" advances
  without polling. iOS 17 interactive `Button(intent:)` toggles done via `PATCH` (AppIntent);
  a ＋ button deep-links to `hissycal://add`. *(Pending the Apple Developer membership.)*
- **Android:** same list + ＋ button (PendingIntent → deep link); immediate update whenever the
  app writes a snapshot. *(Shipped — see below; built on RemoteViews rather than Glance to keep
  the Compose toolchain out of the RN gradle build for v1.)*
- Verify: widget renders after a fresh sync, check-off round-trips to the web app, add button lands
  in the quick-add sheet.

#### M2-iOS implementation *(built 2026-09-09 — shipped)*

- **Snapshot bridge, iOS side** ([`modules/hissycal-widget/ios/`](mobile/modules/hissycal-widget/ios)):
  the same local Expo module gains an apple platform — `writeWidgetSnapshot` lands the compact
  today-document in the **App Group** (`group.space.halimuyax.hissycal`) `UserDefaults` +
  `WidgetCenter.reloadAllTimelines()`; `writeWidgetConfig` stores `{apiUrl, token}` for the
  widget's own API calls (App Group defaults for now — Keychain is a hardening TODO). The mobile
  store pushes config on boot/load/save; Android stores it too for a future refresh worker.
- **WidgetKit target** via `@bacons/apple-targets` ([`targets/widget/`](mobile/targets/widget)):
  SwiftUI medium/large widget — header `EEE, MMM d · N left` + ＋ (`Link` → `hissycal://add`),
  item rows with depth indent, block bars / note dashes / **interactive check-off rings**
  (iOS 17 `Button(intent:)` → `ToggleItemIntent`: flips the local snapshot instantly, best-effort
  `PATCH /api/items/<id>`, reloads timelines), done rows dimmed + struck. Timeline: single entry,
  refresh ~30 min (app writes dominate freshness). App Group entitlement on app + extension.
- **Xcode 26.2 toolchain fixes** (SDK 57 not yet compatible): `patches/expo-modules-jsi` via
  patch-package (constructor `SWIFT_RETURNS_RETAINED` annotations the new clang rejects, plus
  `@unchecked Sendable` boxes for call-scoped pointers crossing `assumeIsolated` — the new Swift
  treats those captures as `sending`), and
  [`plugins/withXcode26Fixes.js`](mobile/plugins/withXcode26Fixes.js) (Podfile post_install
  pinning that pod's strict-concurrency; kept for prebuild reproducibility). `pod install` needs
  a UTF-8 locale (`LANG=en_US.UTF-8`) in non-interactive shells. Drop both patches when Expo
  ships Xcode 26 support.

#### M2-iOS verification *(done 2026-09-09 — simulator E2E, full input driving)*

1. ✅ Local build green (`xcodebuild` Debug sim; widget `.appex` embedded), mobile 18/18 + `tsc`.
2. ✅ Dev build runs, hydrates, and writes **both** App Group keys (inspected the group
   container plist: full snapshot + config).
3. ✅ Widget added via the real home-screen flow (jiggle → Edit → Add Widget → gallery search) —
   preview rendered **live data** ("Wed, Sep 9 · 6 left"), pinned as medium.
4. ✅ **Interactive check-off:** tapped a task ring on the widget → instant visual flip
   (✓ + strikethrough, count 6→5) and `PATCH /api/items/t-mob-1 → 200` in the backend log; the
   app showed the item done on next foreground.
5. ✅ **＋ button** deep-linked into the app's quick-add sheet with the now-division
   (Evening, 10:25pm) pre-selected.
6. ⏳ On-device (K): EAS development build already installed — App Groups ride the entitlement,
   so the next `eas build -p ios --profile development` carries the widget.

#### M2-Android implementation *(built 2026-09-09 — [`mobile/modules/hissycal-widget/`](mobile/modules/hissycal-widget))*

A **local Expo native module** (autolinked from `mobile/modules/`; Android-only platform config, so
iOS builds are untouched) carrying the entire widget — Kotlin, manifest-merged receiver/service,
layouts — which survives `expo prebuild` because nothing custom lives in the generated `android/`
dir (which stays gitignored):

- **Snapshot bridge:** `writeWidgetSnapshot(json)` writes the compact today-document (the pure
  builder in [`src/snapshot.ts`](mobile/src/snapshot.ts) — same row shape as `GET /api/today`,
  now with `depth`) to `SharedPreferences` and refreshes every placed widget; called from the app
  on every state change. `requestPinWidget()` surfaces the launcher pin dialog — exposed as an
  **"Add widget to Home Screen"** button in the app's Settings sheet (Android-only, gated on the
  module's presence so Expo Go / iOS never show it).
- **Widget** (`HissyCalWidgetProvider` + `RemoteViewsService`): dark rounded card; header
  "EEE, MMM d · N left" (remaining = not-done, non-note) + ＋ button; scrollable list with
  type glyphs (▎block · ○/✓ task · – note), per-depth indent, compact time labels
  (`3pm`/`9am–12pm`), done rows dimmed. ＋ fires `hissycal://add` (immutable PendingIntent);
  rows/header open the app (mutable template for fill-ins). Reads only the snapshot — renders
  offline, no network in the widget.
- **JS fallback shim** ([`modules/hissycal-widget/src/index.ts`](mobile/modules/hissycal-widget/src/index.ts)):
  `requireOptionalNativeModule` no-ops everywhere the native side is absent.
- Fixed along the way: Android edge-to-edge (SDK 57 default) ignores `adjustResize`, hiding the
  bottom sheets behind the keyboard — `Sheet` now uses `KeyboardAvoidingView behavior="padding"`
  on both platforms.

#### M2-Android verification *(done 2026-09-09 — emulator E2E)*

1. ✅ Mobile suite 18/18 (new: `buildWidgetSnapshot` depth/done/times case), `tsc` clean.
2. ✅ Full native build (`expo run:android`, JDK 21 + SDK 36 emulator): app boots, hydrates from
   the local backend (after adding `10.0.2.2` to `ALLOWED_HOSTS`), Settings shows synced status.
3. ✅ **Widget pinned via the in-app button** (launcher pin dialog → home screen), rendering the
   real snapshot: header count, block + indented children, done dimming, times, note dash.
4. ✅ **＋ button → quick-add sheet** with the now-division pre-selected (Evening at 6:17pm);
   typed `9pm Tea break` through the widget flow → **widget updated live**: "Tea…" at 9pm
   appended, header count 4 → 5 (a stale-header artifact of the first installed binary
   disappeared after reinstall; `updateAll` log-verified writing ids on every state change).
5. ⏳ On-device (K): same flow on the physical Android phone against hissycal.onrender.com —
   `cd mobile && npx expo run:android` with the phone plugged in, or an EAS `preview` APK.

### Phase M3 — Apple Watch app + complication

#### Implementation *(built 2026-09-09 — [`targets/watch/`](mobile/targets/watch), [`targets/watch-widget/`](mobile/targets/watch-widget))*

- **Data path (revised from the original plan):** iPhone↔Watch App Groups don't share, so the
  phone pushes `{snapshot, config}` as **WCSession application context** (latest-state semantics —
  ideal for a today-document). `WatchBridge` in the hissycal-widget module pushes on every
  snapshot/config write and on session activation; the watch's `PhoneLink` receives, persists
  into the **watch-local** App Group (same group id, distinct container), and reloads
  complication timelines. No WatchConnectivity needed for the token beyond this same channel.
- **Watch app** (`watch` target via apple-targets, SwiftUI, watchOS 10+): "N left" title,
  carousel list (block accent bars + 9am labels, note dashes, tappable rings), tap-to-complete =
  local flip + `PATCH /api/items/<id>` (M0), ＋ sheet with a `TextField` (native
  dictation/scribble/QWERTY) → `POST /api/items` into the snapshot's date, appending the
  server-assigned id locally. Empty states for unsynced/clear days.
- **Complication** (`watch-widget` target): accessoryRectangular (next ≤2 remaining items +
  count), accessoryCircular (count ring), accessoryInline (next item text); reads the watch-side
  App Group snapshot only (zero networking); timeline entries pre-scheduled at each item's
  `startTime` so "next" advances offline. Bundle id must be prefixed by the watch app's
  (`….watch.complication`) — the launch-time installer enforces it.
- **Toolchain notes:** watchOS 26.2 simulator runtime downloaded via
  `xcodebuild -downloadPlatform watchOS`; watch sim created + paired with the iPhone sim
  (`simctl pair`). Raw-`xcodebuild` dev loops may drop `ReactNativeDependencies.framework` from
  the app bundle (RN 0.86 prebuilt-core quirk) — `expo run:ios` embeds it correctly; the manual
  fix is copying it from `XCFrameworkIntermediates` into `HissyCal.app/Frameworks`.

#### Verification *(2026-09-09 — simulator E2E, tap flows pending)*

1. ✅ Builds green with both targets on first compile; mobile 18/18 + `tsc` unchanged.
2. ✅ Watch app installed on the paired watch sim (embedded in the phone app's `Watch/` dir).
3. ✅ **Phone → watch pipeline live:** phone app boot pushed the application context; the watch
   rendered the real day — "5 left" title, Deep work block with accent + 9am, done item struck —
   after starting from the "Open HissyCal on your iPhone to sync" empty state.
4. ⏳ Tap-to-complete + dictation add on the sim need the one-time watch device-access grant in
   the simulator panel (prompted while K was away); both reuse the PATCH/POST paths already
   E2E-verified from the iOS widget. Complication placement on a watch face likewise needs taps.
5. ⏳ On-device: next EAS development build carries the watch app + complication.

- **watchOS app (SwiftUI, target inside the iOS project):** today's items as a flat time-ordered
  list (division shown as a colored section header), tap to toggle done (`PATCH`), quick add via
  dictation/scribble (`POST /api/items` into today). Talks to the backend directly over
  `URLSession`; token arrives via `WatchConnectivity` from the phone once.
- **Complications (WidgetKit accessory families):** `accessoryRectangular` = next 1–2 items with
  times; `accessoryCircular`/`accessoryCorner` = remaining-count ring; `accessoryInline` = next item
  text. Timeline entries pre-scheduled at item start times; background refresh re-fetches
  `/api/today` periodically. Tap opens the watch app.
- Verify: complication advances at an item's start time; dictated quick-add appears on web.

### Phase M4 (optional) — sync polish

Promote pieces of Stage 1 as the fleet grows: monotonic `revision` + `GET /api/state?since=` delta
pull, per-item `updated_at` for automatic full-blob merge, push-triggered widget refresh
(APNs/FCM). Only if M0's server-side merge proves insufficient in practice.

### Open decision points

1. ~~**Capacitor vs React Native**~~ *Decided 2026-09-09: **RN + Expo**, gated on the M1a drag-feel
   spike (fallback: native iOS-first). Capacitor rejected — no web-UI reuse planned, and WebView
   drag can't hit the Things snappiness bar (see the decision table above).*
2. **Apple Developer Program** ($99/yr) — required from M1b (TestFlight) and hard-required by M2/M3
   (App Groups, widgets, watch on device). Free provisioning only allows 7-day installs, no widgets
   sharing, no TestFlight.
3. **Watch scope** — plan assumes list + check-off + dictation add; anything more (reschedule,
   inbox browsing) waits until the reduced set proves itself.
4. **Phone-app v1 feature cut** — M1b lists a starting set (today list, check-off, quick add,
   reschedule, inbox, edit); trim or grow once the spike verdict is in.

---

## Web Reboot (Phase W) — proposed 2026-09-09, scoping under review

A fresh web client in a **new `web/` folder**, built the way `mobile/` was: on `hissycal-shared`,
band-based, dark-first, minimal surface — deliberately reconsidering the cruft the current
`frontend/` accumulated over 22 phases. `frontend/` keeps running (and deploying) untouched until
the reboot reaches parity worth switching to.

### The review list — in `frontend/` today, NOT in the clean mobile build

**K's verdicts recorded 2026-09-09** (inline, superseding the original recommendations):

1. **Port +** — inline editing first, plus a right-edge icon per row opening a **desktop edit
   sheet** (the mobile ItemSheet's evolution, replacing the old ⋯ item menu).
2. **Port** — keyboard suite is desktop-only; invariant: **keyboard ↔ edit-sheet parity** (every
   keyboard action reachable from the sheet, and vice versa).
3. **Future** — Normal/Edit modal editing dropped from the reboot; needs a real rethink.
4. **Later, Things-style** — multi-select via horizontal drags: **drag right = reschedule, drag
   left = enter multi-select**; bulk actions to mirror: reschedule, move, mark done, set
   tags/categories, duplicate (deadline/share when those exist). *(✅ shipped as W7 —
   mobile swipes + web modifier-clicks; see the W7 build stage.)*
5. **Keep in the edit sheet** — type switching lives there, not a separate menu.
6. **Port** — reschedule to an arbitrary calendar date.
7. **Port, desktop-only** — hover quick-actions at the row edge (mobile's equivalents live in
   its edit sheet).
8. **Port** — division editing + day-start hour; mobile later gets the same under a settings
   menu tree.
9. **Keep under review** — per-day snapshots stay read-supported; the editing story is clunky
   and gets rethought after division editing lands.
10. **Port switcher; CRUD later.**
11. **Port** — categories, editor in the settings menu tree.
12. **Future** — linked items/chains out of the reboot; nesting suffices for now (data field
    remains honored/preserved by shared logic).
13. **Port, reimplemented** — Vacuum becomes a **review modal**, not an inbox dump: for each
    unfinished past item show its day + ancestry, with **Schedule / Move to Inbox / Already
    Done / Cancel** (the last two mark the item but leave it on its original day/tree).
14. **Later** — history viewer.
15. **Drop** — day template export/import.
16. **Port, rethought** — now-indicators rebuilt in the mobile interface's spirit of simplicity.
17. **Simplify** — no more vertical duration lines; accent bars + right-aligned times.
18. **Future** — Flow view.
19. **Drop themes** — one dark theme, background stays black-ish, with **neon accents lifted
    from the old dark palette** (the division colors' emerald/violet/electric-blue family).
20. **Replace** — the shared band drag engine (pointer-events port), no dnd-kit.
21. **Drop** — mobile-web accommodations.
22. **Later** — service worker at deploy time.
23. **Simplify** — one clean header.
24. **Drop** — legacy migrations (server normalizes).

### Build stages

- **W1 — interactive day (shipped 2026-09-09):** web store (localStorage-first + blob sync, mirroring
  mobile's), inline editing + the full keyboard suite, per-row edit sheet (text/type/times/state/
  priority/reschedule-with-date/move/delete), hover quick-actions, add row, check-off, collapse,
  inbox switcher (view + switch), conflict banner, simplified now-indicators, neon-accent dark
  polish.

  *Implementation:* pure structural ops in [`web/src/ops.ts`](web/src/ops.ts) (create-after/
  in-band, band-aware indent/dedent/sibling-move, merge-into-prev with caret hints, delete,
  toggle, text via the shared prefix pipeline, move-to-inbox/date with history) — **16 vitest
  cases**; [`store.ts`](web/src/store.ts) wraps them with the sync contract (dirty-marked
  debounced PUT, 409 banner, focus refetch); [`DayList.tsx`](web/src/DayList.tsx) does inline
  editing + keyboard (single composed commit per keystroke-boundary — no stale-state chaining),
  hover actions, ghost ＋ rows, now-glow current division + live clock + dimmed past bands;
  [`EditSheet.tsx`](web/src/EditSheet.tsx) is the desktop sheet (verdicts #1/#5/#6). Doing state
  renders as a **dot-in-circle** (old-web style, per K) on web *and* mobile. `parse.ts` lifted to
  `packages/shared` alongside the band engine.

  *Verification:* build + 16 web tests + mobile 18 + frontend 450 all green. Browser-driven E2E
  against the local backend: hydrate ✓, inline edit + commit ✓, Enter-split into a focused new
  sibling ✓ (via synthetic dispatch — the preview pane's Return injection emits an empty key;
  real keyboards unaffected, Tab/Escape verified natively), Tab-indent ✓, prefix parse on commit
  (`8pm` → time) ✓, edit sheet round-trip (Doing chip → dot-in-circle) ✓, PUTs 200 with
  `synced` status ✓.
- **W2 — drag (shipped 2026-09-09):** pointer-events port of the shared band engine in
  [`web/src/drag/useBandDrag.ts`](web/src/drag/useBandDrag.ts). Flow layout stays intact (FLIP
  style): rows are measured once at pickup (so variable heights work), non-active rows open the
  gap with CSS-transitioned transforms, the dragged span follows the pointer with a depth-indent
  preview, and the drop glides into the gap before ONE commit — the same flash-free scheme as
  M1a (slot hysteresis on measured boundaries, a bands-identity guard cancels cleanly if a sync
  lands mid-drag, and a one-shot click swallow stops a drag from doubling as a click). Drop
  application went into ops (`applyDayDrop`/`applyInboxDrop`, band-engine invariant test).
  Edge auto-scroll included; DayList renders the engine's flat rows so indices always match.
  *Browser-verified:* within-band reorder, and a drag-right cross-band re-parent that landed an
  item as a block's first child with priority/time intact — plus the found-and-fixed post-drag
  click leak.
- **W3 — settings tree + review modal (shipped 2026-09-09):**
  [`SettingsPanel`](web/src/SettingsPanel.tsx) — Sync (URL/token/status), day-start hour,
  **divisions editor** (color/name/window fields accepting extended `24:00` notation, reorder,
  add; deleting a division in use asks first — never silently reassigns, per the UX-defaults
  feedback), **categories editor**, and the Review entry with a live count. Division/category
  edits apply as one synced-settings commit (`store.updateSettings` rides the normal PUT).
  [`VacuumModal`](web/src/VacuumModal.tsx) — verdict #13's reimagined Vacuum: unfinished past
  tasks (notes excluded), oldest first, one at a time with day + ancestry breadcrumb and four
  fates: **Schedule** (Today/Tomorrow/calendar date), **Move to Inbox**, **Already Done**,
  **Cancel** (the last two mark in place, leaving day/tree untouched), plus Skip.
  `collectVacuumCandidates`/`countDivisionUses` in ops with tests (web suite now 20).
  *Browser-verified:* panel rendered the synced division config; seeded two past-day items via
  the API; the review showed "1 of 2" oldest-first, Schedule-Today landed one on today with its
  division preserved, Move-to-Inbox bumped the header count, and the clean-slate state closed
  it out — all with `synced` status.
- **W4 — switch-over (shipped 2026-09-10):** production now serves the reboot at `/` with the
  classic interface kept at **`/classic`** (linked from the new Settings panel). Mechanics:
  both apps build on Render (`web/` base `/static/app/`, `frontend/` base `/static/classic/`),
  collected into namespaced static prefixes so nothing collides; two no-store shell views in
  `config/urls.py` (deploys switch everyone at once) with the catch-all excluding
  `api|static|classic`; `/sw.js` now serves a **kill-switch worker** from `web/public/` that
  wipes the classic offline shell's caches, unregisters, and reloads returning visitors onto
  the new app (classic's own registration of it is a harmless self-unregistering no-op). The
  new app inherits the classic token (`hissycal-api-token`) on first run so existing users
  land signed in. Verified locally in prod mode (collectstatic + Django): `/`, deep links,
  `/classic`, both asset trees, and sw.js all 200 with the right content; the fresh-origin
  token pickup hydrated same-origin. Backend suite 31 (3 new routing tests + sw tests
  repointed).
- **W5 — multi-line paste creates multiple items (shipped 2026-09-10):** pasting text with
  newlines into an inline edit no longer flattens into one item. The first line merges into
  the draft at the caret; each remaining non-empty line becomes an item after the edited one
  via the new pure op `createItemsAfter` (ops.ts). Leading whitespace (tab = 4) nests deeper
  lines under the previous shallower line, and lines deeper than the first line's indent nest
  under the edited item itself; every line runs the shared prefix pipeline; top-level day
  items inherit the anchor's division; focus lands at the end of the last created item.
  Single-line pastes keep native input behavior. 6 op tests (web suite now 26).
  #### Verification *(done 2026-09-10 — dev-server E2E)*
  - [x] Paste `Buy groceries\n  milk\n  eggs\nCall dentist\n# Deep work` into a fresh
        Morning ghost-add row → 3 top-level Morning items ("Buy groceries" with children
        milk + eggs, "Call dentist", block "Deep work"), focus editing the last one.
  - [x] localStorage state confirms `division: 'morning'` on all three roots, nested
        children under the first, `type: 'block'` on the `# ` line; no console errors.
  - [x] `npm run test` (26 passed) and `npm run build` green in `web/`.
- **W6 — ⋯ menu reachable while editing (shipped 2026-09-10):** the row's ⋯ open-sheet button
  now also renders during inline editing (forced visible via `row-actions-editing`, not
  hover-gated, since the pointer may be off-row while typing). Clicking it commits the draft
  with Escape's semantics (an untouched empty row is deleted, and then no sheet opens), ends
  the edit, and opens the edit sheet on the committed item. Inbox/Today quick-actions stay
  hover-only on non-editing rows. Pure UI wiring in `DayList.tsx`/`App.css` — no new ops, so
  no new op tests.
  #### Verification *(done 2026-09-10 — dev-server E2E)*
  - [x] Ghost-add a row, type text → ⋯ visible at the row edge while editing; clicking it
        commits the text and opens the edit sheet showing the committed draft.
  - [x] Ghost-add a row, type nothing, click ⋯ → the blank row is deleted, no sheet opens.
  - [x] Hovering a non-editing row still shows Inbox + ⋯ unchanged; no console errors.
  - [x] `npm run build` and `npm run test` (26 passed) green in `web/`.
- **W8 — Enter splits / inserts-above, web + mobile (shipped 2026-09-15):** recovers the classic
  frontend's Enter semantics on both post-reboot clients. **Web inline edit** (`DayList`
  Enter branch): caret at the very start of a non-empty item → commit the draft, insert a
  blank sibling **above** (`createItemBefore` op; this item, children included, pushed down
  intact), focus the blank; caret mid-text with a non-empty suffix → **split** (`splitItem`
  op: the item keeps the prefix through the prefix pipeline, the suffix **and the item's
  children** move down to a new same-type sibling, caret at 0 so Backspace-merge undoes it);
  caret at the end → the existing blank-sibling-below path, whose `createItemAfter` now also
  inherits the anchor's type (blocks spawn plain tasks — same rule on all three ops). New
  siblings inherit the anchor's division at a day's top level. **Mobile** (`ItemSheet`): the
  Return key in the multiline text field is intercepted in `onChangeText` (a newline never
  survives in item text) — the same three cases run as store actions (`splitItem`,
  `createItemAdjacent(before|after)`, both returning the new id) and the sheet switches to
  the new item via the new `onSwitch` prop; `saveAndClose` now deletes a never-filled blank
  item (blank when opened, still blank, no children/time) so the Return-at-end flow can't
  litter, mirroring web's blur-deletes-empty rule. 6 new web op tests (suite 38).
  Infra ride-along: `web/vite.config.ts` now honors `PORT` like frontend's (the preview
  harness's `autoPort` assignment was silently ignored, colliding with concurrent sessions).
  #### Verification
  - [x] Web: edit "buy milk groceries" (with a child), caret after "milk" → Enter →
        "buy milk" keeps its place, new sibling "groceries" below **owns the child**,
        focused with caret at 0; immediate Backspace merges it back.
  - [x] Web: caret at position 0 of a non-empty item → Enter → blank sibling above focused
        (division inherited), original text + children intact below.
  - [x] Web: split inherits division (localStorage check) and type (note splits to note);
        no console errors across the suite.
  - [x] Mobile (sim): Return mid-text in the ItemSheet splits and the sheet switches to the
        suffix item; Return at position 0 inserts a blank above and the sheet edits it;
        closing the sheet with the blank untouched leaves no empty item behind.
  - [x] `npm run test` (38) + `npm run build` green in `web/`; `npx tsc --noEmit` +
        `npm run test` (18) green in `mobile/`.
- **W7 — multi-select & bulk actions, web + mobile (shipped 2026-09-10):** the Things-style
  item (#4), on both post-reboot clients. Selection is device-local view state (active iff
  non-empty; pruned when ids leave the visible rows). **Web:** Shift-click on another item's
  text range-selects from the last-selected anchor — or from the item being edited (handled
  at `pointerdown` before the input blurs, so the edited item seeds the selection);
  Ctrl/Cmd-click toggles one item; in mode, plain text clicks toggle membership and Escape
  exits. **Mobile:** per-row horizontal swipe racing the long-press drag — right opens the
  re-schedule sheet for that item, left enters multi-select with it selected; in mode taps
  toggle and drag/swipe disable. Both clients dock a bottom bar (Done / Re-schedule with
  division / Inbox·Today / Duplicate / Delete-with-confirm / ✕) that consumes the selection
  in visual order. Bulk ops: `bulkMarkDone`, `bulkMoveToDate`, `bulkMoveToInbox`,
  `bulkDuplicate` (fresh ids + fresh 'created' history, insert-after-original),
  `bulkDelete` — web in ops.ts (pure, 6 new tests → suite 32), mobile in store.ts; both
  route structural ops through the new shared `pruneNestedIds` (a selected parent covers
  its selected descendants; mark-done deliberately unpruned). Mobile gesture constraint
  discovered in-sim: the swipe's `activeOffsetX` must stay ≤10pt or the ScrollView's own
  pan claims the touches and cancels it.
  #### Verification *(done 2026-09-10 — web dev-server E2E + iOS simulator E2E)*
  - [x] Web: click item A (edits) → Ctrl-click C → selection {A, C}, edit committed;
        Shift-click E extends from C → {A, C, E} (B untouched); "3 selected" bar shown.
  - [x] Web: ✓ Done marked all three done and exited the mode.
  - [x] Web: Ctrl-click entry with no edit; plain click toggles membership in mode;
        Re-schedule… → Tomorrow moved both items (visual order kept, divisions + 'moved'
        history stamped) — localStorage state verified.
  - [x] Mobile (sim): swipe left → mode + SelectionBar; tap toggles a second item;
        ✓ Done completed both and exited; swipe right → RescheduleSheet → Tomorrow moved
        the item with time + division preserved; long-press drag still works alongside.
  - [x] Suites green: web 32, mobile 18 + tsc, frontend 450, web + frontend builds.
- Later/Future: history viewer, Flow, inbox CRUD.

### Original list (for reference)

Each item below was reviewed above: **port** / **later** / **drop**.

**A. Editing & interaction**
1. **Inline in-place editing** (Workflowy-style: click into text, edit inline) vs. mobile's
   edit-sheet. *(Recommend: port — it's the soul of the desktop experience; sheets are a
   touch-screen compromise.)*
2. **The keyboard suite**: Enter=new item, Tab/Shift+Tab indent/outdent (cross-band indent
   block), Backspace empty-delete + merge-with-prev, Cmd+Delete, Cmd+Shift+↑↓ sibling move,
   ↑↓ row nav, →/← into the time field, Cmd+Enter/Escape. *(Recommend: port — desktop-defining.)*
3. **Normal/Edit modal editing** (Phase 17 vim-style cursor + planned single-key actions).
   *(Recommend: review — port only if K actually uses Normal mode.)*
4. **Multi-select + bulk actions** (range select, bulk move/priority/menu ops). *(Recommend:
   later — add when the need resurfaces.)*
5. **Type switching via menu** (mobile is prefix-only). *(Recommend: drop — prefixes suffice.)*
6. **Reschedule to an arbitrary calendar/text date** (mobile: fixed chips Today/Tomorrow/+2/+7).
   *(Recommend: port — a date field is cheap and needed for real planning.)*
7. **RowQuickActions hover buttons** (Move to Inbox/Today, Re-schedule at row edge).
   *(Recommend: port in some form — hover affordances are what desktop has that touch doesn't.)*

**B. Structure & organization**
8. **Division editing** (add/remove/reorder/rename/recolor/time windows) + **day-start hour** —
   mobile only *reads* the synced config. *(Recommend: port — something must own this config;
   today only the old web can edit it.)*
9. **Per-day division snapshots** (Phase 14 copy-on-write on in-place edits). *(Recommend:
   review — keep read support (shared handles it), but consider dropping the *editing* of
   historical days' windows.)*
10. **Multiple inboxes** (create/rename/delete/switch; mobile shows the active one only).
    *(Recommend: port the switcher; CRUD can be later.)*
11. **Categories** (prefix-shortcode pills + settings editor). *(Recommend: review — K knows
    whether pills earned their keep.)*
12. **Linked items / chains** (`+ `/`0+ `, elder-locking, chain moves). *(Recommend: review —
    powerful but niche; shared logic exists either way.)*
13. **Vacuum** (sweep unfinished items from past days into the inbox). *(Recommend: port —
    small, and it's the akrasia workflow.)*
14. **Item history viewer** (Phase 21 modal; both clients *write* history). *(Recommend: later.)*
15. **Day template export/import** (JSON file round-trip). *(Recommend: later.)*

**C. Time & visuals**
16. **Now-indicators**: current division highlight + live clock label, current block/item tint,
    past-division stripes. *(Recommend: port — the "day-calendar feel" was hard-won.)*
17. **Timeline column + duration lines / block connector visuals**. *(Recommend: simplify —
    mobile's accent-bar + right-aligned times read cleaner than the full line system; Future #6's
    duration-proportional floor stays future.)*
18. **Flow view** (continuous multi-day scroll). *(Recommend: later — day view first, Flow once
    the new engine is solid.)*
19. **Themes (default/dark/soft + ThemePicker + per-theme effects)** — K-flagged cruft.
    *(Recommend: drop — ship one designed dark theme like mobile, add a light twin later if
    missed; kills themes.css, divisionBg alpha vars, per-theme stripes.)*

**D. Platform plumbing**
20. **dnd-kit + SplitDropZone beside/inside drag** — Future #7 already wanted this rethought.
    *(Recommend: drop — replace with the band drag engine from mobile (pointer-events version of
    the M1a worklet design: hysteresis, generation guard, gap-opening).)*
21. **Mobile-web accommodations**: EditKeyboardBar/visualViewport hack, pull-to-refresh, touch
    drag tuning. *(Recommend: drop — the native app now owns phones; new web is desktop-first,
    responsive but not touch-optimized.)*
22. **Service worker / offline app shell**. *(Recommend: later — local-first localStorage already
    covers the common offline case; re-add the SW when the reboot deploys.)*
23. **Responsive header + overflow ⋯ menu + sidebar resize**. *(Recommend: simplify — one clean
    header, fixed sidebar.)*
24. **Legacy migrations**: `hissycal-state-v8` key chain, `holdingItems` read-compat.
    *(Recommend: drop from the client — the M0 server now normalizes legacy blobs; new web
    starts at a fresh storage key and the current sync shape.)*

### Architecture (settled unless K objects)

- New **`web/`**: Vite + React + TS on `hissycal-shared`, dark tokens matching mobile; Tailwind
  optional (lean toward plain CSS tokens for the reboot's size).
- **Band engine shared**: mobile's pure band/drop logic (`flattenBands`/`resolveDrop`/
  `applyBandsDrop` + day↔band mapping) moves from `mobile/src/` into `packages/shared` so web and
  mobile literally share drag semantics; web adds a pointer-events drag layer over it.
- Same blob-sync contract via `createStateApi`; fresh localStorage keys; no migration code.
- `frontend/` remains the deployed app until the reboot earns the switch (then the Render build
  points at `web/` and `frontend/` retires).

### Groundwork done ahead of the review *(2026-09-09 — feature work waits for K's verdicts)*

- **Band engine lifted to `packages/shared`** (`bandLogic.ts` + `bands.ts`, moved from
  `mobile/src/`; mobile imports updated, its 18 tests still green, frontend untouched at 450).
- **[`web/`](web) scaffolded**: Vite + React + TS on `hissycal-shared`, plain-CSS dark tokens
  matching mobile (no Tailwind, no themes), fresh localStorage keys, `/api` dev proxy
  (prod will be served same-origin by Django). Renders a **read-only day** — date nav, band
  headers, block accent bars, state rings, priorities, times, done strikethroughs, inbox count,
  sync status — via the shared `dayToBands`/`flattenBands` rows, plus a minimal API URL/token
  settings row. A visible banner marks it read-only pending this review.
- Verified in the browser against the local backend: hydrated the same blob the mobile app and
  Android widget show (including items created through the widget flow) and rendered the
  structure exactly as stored. `npm run build` green; "web dev" added to `.claude/launch.json`.

---

## Backend Track (Phases B1–B3) — started 2026-09-15

Backend-only work gets its own **B prefix**, mirroring the W/M conventions. Goal: replace the
shared `API_TOKEN` with real accounts (email/phone + Google/Apple sign-in) on a per-user data
model. The framework port comes first so auth is built once, on the final stack.

### Phase B1 — FastAPI port at parity *(shipped 2026-09-15)*

1:1 port of the Django/DRF backend to **FastAPI + SQLAlchemy** — same five endpoints
(`GET/PUT /api/state`, `GET /api/today`, `POST /api/items`, `PATCH /api/items/<id>`), same
409 optimistic-concurrency contract, same shared-token auth, same SPA/static serving
(`/` → web, `/classic` → frontend, `/sw.js` kill-switch, `/static/*` with WhiteNoise-style
cache headers). Deployed-data continuity: the SQLAlchemy model keeps the Django table name
(`state_calendarstate`) and the DRF Z-suffix timestamp format, so existing rows and every
deployed client's stored `updated_at` carry over untouched.

**Deploy constraint that shaped the port:** the Render service's build/start commands are
frozen at their Django-era values (blueprint sync broken — DEPLOY.md). So `manage.py`
survives as a command shim (`migrate` → `create_all`, `collectstatic` → no-op, plus
`test`/`runserver` for local habits) and `config/wsgi.py` exposes the ASGI app as WSGI via
**a2wsgi**, keeping `gunicorn config.wsgi --chdir backend` booting unchanged.

Known small behavior change: the server-side default date for a date-less `GET /api/today`
now uses the server's local clock (UTC on Render) instead of Django's implicit
`America/Chicago`; callers are documented to pass their own `?date=` anyway.

**Deploy incident (fixed same day):** the first deploy served 500s — a2wsgi's
`ASGIMiddleware` starts its event-loop thread in `__init__`, and Render's gunicorn
preloads the app in the master, so forked workers scheduled every request onto a loop
whose thread died in the fork (hang → 30s WORKER TIMEOUT → 500). Reproduced locally with
`gunicorn --preload`; fixed by creating the bridge lazily per worker PID in
`config/wsgi.py`. Also: FastAPI doesn't implicitly serve HEAD like Django did, and
Render's health checker probes `HEAD /` — page + API GET routes now declare
`methods=["GET", "HEAD"]`.

**E2E verification (B1):**
- [x] `backend/tests` pytest suite green — all 29 Django-era tests ported + 3 new (unknown-API-404, static cache headers, webmanifest MIME): 32 passed
- [x] Prod-path smoke on Python 3.14 venv: `manage.py migrate` + `collectstatic` shims run; `gunicorn config.wsgi` (a2wsgi) boots; 401 without/with wrong token; PUT→GET round-trip; quick-add + `/api/today` rows; stale PUT → 409; `X-API-Key` accepted; timestamps in DRF `…Z` format
- [x] Render deploy live (after the preload hotfix): `/` 200 no-store serving the web shell, `HEAD /` 200, `/api/state` 401 + `WWW-Authenticate: Token` without a token, `/sw.js` 200 with `Service-Worker-Allowed: /`, `/classic` 200, `/api/unknown` 404, hashed asset 200 with `immutable` cache header
- [ ] User-confirmed: device sync still works against the untouched Postgres row (open the app with the saved token, existing items load)

### Phase B2 — Real auth (fastapi-users) *(planned; decisions locked 2026-09-15)*

- **Library: [fastapi-users](https://fastapi-users.github.io/fastapi-users/)** — user model +
  registration/login/JWT out of the box. Email+password is native; Google OAuth via its
  `httpx-oauth` integration; **Apple** needs a hand-wired `httpx-oauth` client (the rotating
  `.p8`-signed client secret) — budget real time for it. Apple sign-in is App-Store-mandatory
  once the iOS app offers Google login.
- **Phone: OTP, not password.** Phone+password still requires an SMS OTP to prove number
  ownership at signup, so it's strictly more machinery than OTP alone. fastapi-users has no
  phone flow either way → custom `request-code`/`verify-code` endpoints that mint the same
  fastapi-users JWT. **SMS provider: Twilio Verify** (hosted code generation/checking, sender
  registration handled, Fraud Guard against SMS-pumping — the main cost risk of a public OTP
  endpoint). Fallback pick if cost matters later: Plivo Verify (no per-verification fee).
- Needs Alembic (users/oauth-accounts tables) — first real migrations since the port.
- Blocked on credentials the user must provision: Google OAuth client, Apple Developer key
  (Services ID + `.p8`), Twilio account (Verify service SID).

### Phase B3 — Per-user state + client flows *(planned)*

- `CalendarState.key` becomes the authenticated user's id (the column was kept for exactly
  this); scoped endpoints resolve the row from the JWT, not `"default"`. Migration path for
  the existing singleton row → the first real account.
- Clients: login UI (web + mobile), token storage/refresh replacing the shared-token settings
  field; widgets/watch reuse the phone's session.

---

## Future

Items in this section are ideas noted during development — not yet planned for implementation. Review before starting each new phase.

1. **Week (and month) planning.** Similar to day planning. A week view where each day's item text goes to a title under the day display; nested entries can use day divisions and get mapped into them. Month view follows the same pattern at a higher level.

2. **Now-line logic for mismatched start times.** When items in a division have different `startTime` values, deciding which one is "current" is non-trivial. One heuristic: the last item whose `startTime ≤ now` is highlighted as current; earlier ones are conflicts. Edge cases: items without `startTime`, items past midnight.

2. **Conflict detection rules (generalized).** The original block-only ⚠ (child `startTime` outside
   the parent block's window) was **removed in Phase 12** — it was special-cased to blocks, but the
   underlying idea isn't block-specific: any parent with a time range (a *task* with `startTime`–
   `endTime`, not just a block) can have a child scheduled outside it. When this is rebuilt it should
   be a **general parent/child time-range rule**, not block-coupled. The rules still differ by
   relationship:
   - Parent-child: child `startTime` outside **any** parent's `startTime`–`endTime` window → red label + ⚠
   - Sibling: two siblings with overlapping `startTime`–`endTime` ranges → some conflict visual
   - Cross-division: no current conflict rule; items in wrong division are not flagged

3. **`estimatedMinutes` field.** A separate duration estimate that persists across moves (including moves to Holding). Distinct from `endTime`: `endTime` is a scheduled end; `estimatedMinutes` is "how long do I think this will take" — survives `moveItemToHolding`. Add when task-estimation features are scoped.

4. **E2E test suite (Playwright).** When the drag surface is stable enough, add Playwright tests for UC-1 through UC-6. These are the only reliable way to validate "no dead zones" — jsdom has no layout engine. Consider also: structured user-scenario documents (like the graveyard-shift worker walkthrough) as a separate product doc to accompany E2E tests.

5. **The Undo (and Redo) Phase.** Full undo/redo support for all state mutations.

6. **The Holding Phase.** ~~Multiple holding areas, all draggable to and from the day. Button to fully collapse a holding area.~~ *Resolved — Phase 19 ships multiple, switchable, CRUD-able inboxes (`AppState.inboxes`/`activeInboxId`); the collapse-to-rail button already existed pre-Phase-19 and carries over unchanged.*

7. **Rethink SplitDropZone.** Another dedicated drag-and-drop phase to replace/unify `SplitDropZone` with our own coherent design language around drop targets.

8. **Combine the Times and Re-schedule controls.** The row's right edge now has both a time cluster (clock button / time range) and a Re-schedule quick-action button (calendar icon, opens `RescheduleModal`). These could merge into a single control covering both "when today" (time) and "which day / band" (re-schedule) — one affordance instead of two.

8. **Better interface to edit item's start/end dates.** Current `TimeField` is functional but could be improved — scope in a dedicated editing phase.

9. **Are user-configurable Day Divisions versioned?** ~~Any edits to division config should not retroactively affect previous dates. Decide whether division configs are per-day snapshots or global with a history.~~ *Resolved — Phase 14 ships per-day snapshots (copy-on-write), with the Settings list as the template for un-edited days.*

10. **Phase 6b — Left column cleanup.** Menu on hover (also change item type) and/or expand/collapse icon; merge start/end into original start time (audit `TimeField`, `ItemRow`, `DurationLine` for specific component names); combine nested times to the left; vertical lines. *(Partly done 2026-06-10: start/end now render as a combined range pinned to the row's right edge; the left column shrank to a narrow `⋯`-menu gutter — `MENU_COL_WIDTH`; keyboard nav flipped to match — `→`-at-text-end enters the time field, `←`-at-time-start returns to text (`TimeField.onNavigateBack`). Remaining: menu-changes-type, "combine nested times".)*

11. **Phase 6c — Theme experiments.** Use the Frontend Design skill to explore Persona-style themes and color systems.

12. **Phase 17-B — Richer Normal-mode actions.** Phase 17 ships the modal Normal/Edit toggle with
    only cursor navigation. Add vim-style single-key actions in Normal mode (no input focused): e.g.
    `space`/`x` = toggle done, `dd`/`Delete` = delete the current item, `o` = new item below (and edit
    it), maybe `>`/`<` = indent/dedent. Reuse the existing store actions; gate the global keydown the
    same way (bail when a text field/modal is active). Consider a help/cheatsheet affordance.

12. **Keyboard guide + Windows / Linux keyboard shortcuts.**

13. **UI-discoverable tag entry.** Phase 8 requires knowing the `#tag ` or `[tag]` keyboard syntax to create tags. Add a UI path (e.g., context menu option, `@` mention picker, or inline suggestion) that lets users create tags without knowing the keyboard method.

14. **Literal `#not-a-tag` / `[not-a-tag]` text.** Phase 8 auto-converts these patterns to tags. Decide: should there be an escape mechanism (e.g., `\#`, double-bracket) to type these literally? What happens when pasting a block of text that contains these patterns?

15. **Date-picker on date click.** Clicking the date label in the header opens a compact calendar/date-picker so users can jump to any date without repeated prev/next clicks.

17. **Item lock — "can't be moved" appointments.** A `locked` boolean on `CalendarItem` marking actual appointments that are fixed in time (e.g. a doctor's visit, a flight). Design questions to resolve before implementing:
    - *Strictness (decided):* Locked items stay **technically movable** — no hard drop-rejection. Instead they get distinct **"locked" styling** and a **confirmation prompt before any move or delete**. The lock is a guardrail against accidents, not an enforcement mechanism (consistent with the all-items-loose principle).
    - *Unlock flow:* Should moving a locked item require (a) explicitly removing the lock first, (b) a temporary "unlock to move" toggle that auto-relocks on drop, or (c) a hold/long-press gesture that bypasses the lock for a single move?
    - *Visual:* Padlock icon in the bullet area? Distinct border or background tint?
    - *Keyboard:* Lock should be settable/clearable via a keyboard shortcut or prefix syntax (e.g. `🔒 ` or a menu action) to stay consistent with the keyboard-first philosophy.
    - *Interaction with conflict detection:* A locked item that conflicts with a block's time range should probably take priority over the block rather than be flagged as an error.

18. **Full Item Menu — all actions keyboard-accessible via context menu.** `ItemMenu` currently only shows type conversion. It should eventually list every action that's available via keyboard shortcut so users don't need to memorise them. Planned entries: set/clear priority, clear time, add child item, add item after, add item before, move up, move down, indent, dedent (disabled when not applicable). This turns `ItemMenu` into a discoverable command palette for a single item.

19. **Beyond-midnight time entry UX.** Currently the only way to express times past midnight is the `25:00`-style notation. Think through alternatives: a toggle or suffix (e.g. `1:00+`, `1am+1`, `next-day`), a second-day indicator on the field, auto-promotion when time wraps past the day boundary, or a "next day" chip in `TimeField`. Goals: discoverable for users who don't know the `25:xx` syntax; unambiguous for graveyard-shift schedules; consistent with how `endTime > 24:00` is stored and displayed.

20. **Fuzzy end times.** An item whose end time is *uncertain* — rendered with the duration line / color fading off toward the bottom rather than terminating at a hard stop. Distinct from a missing `endTime` (no line drawn at all): this is a soft, open-ended finish. Design Qs: how it's stored (a `fuzzyEnd` flag alongside `endTime`?), and how it interacts with conflict detection and the past-stripe logic. *(From the original NOTES vision.)*

21. **Prep / recovery time.** Auto-allocated buffer before and after applicable events (e.g. meetings) — padding the user needs but doesn't want as separate calendar items. Decide: stored as `prepMinutes` / `recoveryMinutes` fields on the item, rendered as a lighter extension of the duration line at each end; whether the buffers participate in conflict detection. *(From the original NOTES vision.)*

22. **Actual-end tracking.** Record when an event *actually* ended vs. its scheduled `endTime` — the 30-minute meeting that was a 5-minute call, or the call that overshot. Satisfying to mark, and feeds future time-tracking/analytics. Distinct from `estimatedMinutes` (#3, a pre-estimate): this is a post-hoc actual. Pairs naturally with the mark-end button (#25).

23. **Deadlines.** A Things-style deadline on an item — when it is *due*, separate from `startTime` (when it's scheduled) and `endTime`. E.g. "write next check" carrying a today-deadline. Surfacing: overdue styling, sort/filter by deadline. Decide its relationship to `priority` and to conflict detection. *(From the original NOTES — the Holding-Area "Things deadline" note.)*

24. **Context-list resurfacing.** GTD-style: activating a context (e.g. "housework") resurfaces that context's *unfinished* items from prior days into today, in a dimension separate from divisions/time. Goes beyond the static GTD context lists in [Long-term Milestones](#long-term-product-milestones) — the mechanic is that incomplete items follow you forward until done. Design Qs: is "context" a tag (Phase 8) or its own axis; how resurfacing interacts with backfill / akrasic-bankruptcy. *(From the original NOTES "Modes" vision.)*

25. **More bulk actions on a multi-select.** Phase 10 ships only bulk "Move to Inbox / Move to Today". Natural follow-ups: bulk Re-schedule… (modal), bulk Complete, bulk Delete, bulk priority. Also revisit **block selection** (blocks currently aren't selectable — they have no bullet to toggle with) and a "select all in division" gesture.

26. **Mark-end button for detail-less blocks.** For blocks like Sleep or Driving that don't need typed times, a one-tap "end now" button that stamps the actual end (ties into actual-end tracking #22). Natural fit for OS integration — Apple Focus modes could trigger it automatically (see [Vision](#vision)). *(From the original NOTES vision.)*

27. **Merging two items that both have children.** Backspace-merge (`mergeIntoPrev`) carries the merged item's children up to the previous item by **naive concatenation** — they're appended after the previous item's existing children at the same level. This is exactly right for the common case (undoing a split, where the previous item is childless), but when *both* items already have children the flattened result may not be what the user wants. Design Qs: should the merged item's children instead **nest under** the previous item's last child, become a labelled group, interleave by `startTime`, or prompt the user to choose? How does it interact with `expanded` state and with block headers (which have no merge today)? Decide a coherent rule and replace the concatenation. *(Carved out when the split/merge child-handling shipped — 2026-06-10.)*

28. **Per-item history / provenance.** ~~A lightweight, append-only log on each item answering "where did this come from"...~~ *Resolved — Phase 21 ships `CalendarItem.history`, a capped provenance log (creation + day/inbox-changing moves + Vacuum) surfaced via the item menu's "History…" row and `ItemHistoryModal`.*

29. **Rework the mobile-web UX.** ~~Once the native mobile app exists, revisit the mobile-web setup…~~ *Resolved by the Web Reboot (Phase W): the new `web/` client is desktop-first and the native app owns phones; the old mobile-web accommodations retire with `frontend/`.*

30. **Normal/Edit modal editing, rethought.** Phase 17's vim-style Normal mode was cut from the Web Reboot (W verdict #3) — "it wasn't implemented well and will need more thinking." Redesign from scratch if modal editing returns; Phase 17-B's single-key action ideas fold in here.

31. **Linked items / chains, revisited.** Cut from the Web Reboot (W verdict #12) — nesting suffices for now. The `linked` field and shared chain logic remain in the data model; a future phase decides whether chains return to the UI or the field retires.

32. **Flow view for the web reboot.** The continuous multi-day scroll (Phase 18) didn't make the reboot's first cut (W verdict #18); rebuild it on the new band engine when day view is solid.

33. **Things-style gesture multi-select.** ✅ Shipped as W7 (web click-modifier entry + mobile swipe gestures; bulk reschedule/move/done/duplicate/delete). Remaining ideas: bulk **set categories** (when items carry categories), deadline/share when those concepts exist, and a web horizontal-drag entry gesture to mirror mobile's.

34. **Real auth + FastAPI port (B-phases).** ✅ Promoted to the [Backend Track](#backend-track-phases-b1b3--started-2026-09-15) same day: B1 (FastAPI port) shipped 2026-09-15; B2 (fastapi-users: email+password, phone+OTP via Twilio Verify, Google/Apple OAuth) and B3 (per-user state + client flows) planned there with decisions locked.

---

## Open Questions

- **Time resolution:** 25-minute meetings are real. Snap to 15-min for now; revisit.
- **Zone architecture across days:** Each day has its own zone config. How to efficiently copy/template zones across days? "Copy from yesterday" button? Global zone templates as defaults?
- **Multi-location days:** Could represent as separate zones or as a location switch event in the list. Unresolved.
- **Category zones vs. time-block zones:** Should a "Focus Zone" (time block) and "Personal Projects" (category list) be the same type of object?
- **Every pixel = drop target:** Still need to work out the collision detection logic for drops between divisions or at the end of a division. Playwright tests should validate no dead zones exist.
- **Why did Kevin stop using Workflowy?** (Design research. Archive weight? Lack of restrictions? Mode-switching? Solve that here.)

---

## Vision

Google Calendar is clunky. Drag-and-drop is finicky, the default duration is almost never useful, and overlapping events turn into squished boxes that are hard to read. Most people end up not really using their calendar — they use it as a read-only appointment list, not as a planning tool.

HissyCal reimagines the calendar as a **nestable bullet list with a time axis**: items are bullet points first, scheduled events second. The interface should feel as fast as typing in Workflowy, as expressive as a pen-and-paper planner, and as satisfying as checking things off a to-do list.

Long-term bets:
- Becoming the default personal calendar for ADHD/productivity-aware users
- Shared calendars + appointment booking (the "social" layer — think Calendly built-in)
- Deep OS integration: Apple Focus modes, location context, sleep/driving detection
- The Hissy Product Family: Hissy Penpal (letter-writing network), Hissy Diary (AI diary companion), Hissy Nudge (Reporter x Endless Survey)
