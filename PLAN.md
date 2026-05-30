# HissyCal — Implementation Plan

> Last updated: 2026-04-21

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
| Phase 7 | 2026-05-30 | User-specified divisions: `useSettings` prefs store, runtime division list, color-derived band backgrounds, `parseDivisionTime`, `clearDivisionEverywhere`, settings panel + day-start hour |
| Phase 9 | 2026-05-30 | Backend (Django/DRF state-document + shared-token auth), feature-flagged sync (content-only payload, UUID ids, view-state device-local), day export/import; **deployed live** on Render single-service at https://hissycal.onrender.com |

---

## Phase 0b — Document Consolidation *(active)*

### Goal
Process NOTES and FEEDBACK files alongside ongoing doc maintenance. Keep SPEC.md, PLAN.md, CLAUDE.md, and TESTING.md current and consistent.

### Tasks
- ✅ **Process NOTES + FEEDBACK files (2026-05-30):** reviewed all seven April 8–9 legacy files against current SPEC/PLAN. Bulk was already implemented (Phases 1–9) or already captured (Tags, backfill, multi-day, item lock, multiple holding areas, "why quit Workflowy"). Six uncaptured ideas folded into Future #20–25 (fuzzy end times, prep/recovery time, actual-end tracking, deadlines, context-list resurfacing, mark-end button); Future #17 (item lock) updated to "movable + locked styling + confirm before move/delete." Three superseded contradictions noted as resolved by design evolution (fixed non-movable outer time categories → user-specified divisions; now-line-replaced-by-highlight → inline now-line kept; zones-bounded-within-division → all-items-loose). All seven files moved to `archive/`.
- Ensure all four core docs reflect current codebase state
- Audit codebase against SPEC.md to verify all stated invariants and behaviors are actually implemented
- Review git commits since last doc update and fold recent Phase 6 work (themes, layout polish, keyboard fixes) into the Completed Phases summary table; retire the Phase 6 section body
- Update SPEC.md: document all keyboard actions (Enter, Tab, Backspace, ↑↓, Cmd+Enter, ←→ time nav, prefix shorthands); document their intended parity with the Item Menu so the two stay in sync
- Update TESTING.md: add/update use cases for keyboard actions (priority prefix, `0!` clear, TimeField clear, merge-with-prev, sibling move, indent/dedent); audit existing use cases against current behavior; align test suite (store.test.ts, utils.test.ts) with any gaps

---

## Phase 6 — Day-Calendar Feel

### Goal
Restore the vertical time dimension that makes this feel like a calendar, not just a to-do list. The simplification work in Phase 3 removed some of this. This phase brings it back in a principled way.

### Duration Line (Full Vision)

Every non-note item has a **dot** on its left edge that can expand into a vertical **line** given two conditions:

1. **Has children** — the dot expands into a line that spans the full visual height of the item (including all expanded children). This communicates nesting depth visually.
2. **Is long (> ~1 hour)** — an item with a long `startTime`-to-`endTime` window occupies a minimum of two rows of visual height, even if it has no children. Additional children expand it further naturally.

The principle: duration = vertical height. An item that takes two hours of your day should take more visual space than a 15-minute item.

**Dot/line rules:**
- Note type: dash character only, no expandable line.
- Task/block with no children and short duration: dot only.
- Task/block with children: line spanning full rendered height of parent + children.
- Task/block with long duration and no children: minimum two-row height (line stub).
- Done items: dimmed gray line.
- Color: from parent block's `blockColor`, or division color for loose items.

**Stacked lines:** when multiple items share the same `startTime`, their lines appear left-to-right with visible spacing (not overlapping). The gutter is wide enough for several stacked lines.

**End-time label:** items with a long duration show a small start–end label below the text (e.g. "9 AM – 4:30 PM"). Threshold TBD (currently > 60 min).

**End-time editing:** click the end-time label to enter edit mode. No drag resize handle.

### Now Line + Past Stripes

- **Now line:** a red horizontal line inserted inline in the list at the current clock time. Positioned within the correct division based on division start/end times. Updates every minute.
- **Past stripe:** diagonal stripe background applied to the full area of any division whose `endTime` has passed today.
- These were previously removed due to double-display bugs. This phase reinstates them properly, scoped to divisions (not blocks), using division start/end time metadata.

### Tradeoffs
This contradicts the "flat list" principle from Phase 3 (which removed fixed-height rows). The resolution: items are still sized by content + children, not by a fixed pixel-per-minute grid. Duration contributes a minimum floor, not a pixel mapping. This preserves the bullet-list feel while adding time dimension.

### Pre-sprint review
Before starting Phase 6, revisit and update these principles (moved here from SPEC.md):

**Visual Design Principles**
1. **Bullet list first.** The primary interface is a list, not a grid. Division backgrounds and time labels provide structure without imposing dead space.
2. **No dead zones in the drop surface.** Every pixel in the main view resolves to a drop target. There are no gaps or dead areas during a drag. The only way to cancel a drag is to drop the item back onto its original position.
3. **No distinction between items and sub-items.** Nesting is a relationship, not a type. Dragging a child item out promotes it. Dragging onto another item nests it. (Workflowy model.)
4. **Item type determines the bullet marker.** Task = checkbox, Note = dash, Block = accent bar. Context menu on hover selects type.
5. **Bullets as drag handles.** The bullet is the primary drag affordance. No separate drag-handle chrome.
6. **Color encodes context.** Division colors communicate time-of-day context. Block color overrides division color for items inside that block.
7. **Duration lines span visual height.** The line brackets the full rendered block — notes and children included. An end-time label communicates actual duration for long items.
8. **Divisions are always visible background bands**, not optional overlays. They provide day-wide orientation even when a division has no items.
9. **Blocks are per-day.** Two days can look completely different. Blocks are named context containers, not global templates.
10. **Done should feel good.** Micro-satisfaction from checking off a short meeting matters. Animate it.
11. **Game UI inspiration.** Persona-style: snappy, colorful, opinionated. This is allowed to have personality.

**UX Invariants** (behavioral contracts tests verify)

| Invariant | Description |
|---|---|
| **No drag dead zones** | All screen area in the main view resolves to a drop target during drag. Dropping anywhere produces a deterministic result. |
| **Cancel = original position** | The only way to cancel a drag is to drop the item on its original location. There is no "press Escape to cancel" (dnd-kit default). |
| **Keyboard focus follows visual order** | ↑/↓ keys navigate items in the same order they appear on screen (`flatDayOrder` / `flatHoldingOrder`). |
| **Time parsing is explicit** | Ambiguous time strings (e.g. `"3:00"` without AM/PM) are rejected, not guessed. |
| **startTime survives structural moves** | Moving an item to a new division or nesting it does not clear its `startTime`. Only `moveItemToHolding` clears it. |
| **Empty item + Backspace = delete** | An item with no text is deleted on Backspace, and focus moves to the previous item. |
| **Enter splits or creates** | Enter at end = new sibling below. Enter mid-text = split at cursor. New sibling inherits the current item's type (task→task, note→note). Exception: Enter in a block header creates a task child. |
| **Tab is cross-band-blocked** | At the top level of a day, Tab (indent) only works if the item and its preceding sibling share the same `division`. |
| **Item appears exactly once** | No item ID can appear in both `holdingItems` and any `DayData.items`, or appear in two different days. |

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

## Phase 8 — Tags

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

> **Live:** https://hissycal.onrender.com — Render service `srv-d8d3edcm0tmc73dgj37g`, auto-deploys on push to `main`. Manage with [`scripts/render.sh`](scripts/render.sh) (needs `RENDER_API_KEY`). See [DEPLOY.md](DEPLOY.md).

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
  - *Verify:* 6 `state` tests (no/wrong token→401, empty→nulls, PUT→GET round-trip, LWW, `X-API-Key`) pass; live `runserver` smoke: 401 without token, PUT returns `updated_at`, GET round-trips the blob.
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
  - Render API access: `RENDER_API_KEY` env + [`scripts/render.sh`](scripts/render.sh) (`status`/`deploy`/`logs`/`token`/`url`/`env`).

---

## Long-term Product Milestones

| Milestone | Summary |
|---|---|
| Multi-day & Navigation | Scroll past/future days, date switcher, recurring items, backfill mode, akrasic bankruptcy marker |
| Tags & Search | Inline tag system, cross-day filter view, GTD context lists |
| Backend & Sync | User accounts, cloud sync, REST/tRPC API, multi-device |
| Social Layer | Shared calendars, appointment booking, shared mode visibility |

### Collaboration & sync evolution

HissyCal's data is a **movable nested tree** (`children[]`, with reorder + re-parent). Trees with concurrent moves are the hard case for every sync strategy, so the path is staged. Phase 9 ships the simplest thing (blob + last-write-wins) but bakes in the cheap forward-compat moves (9-F) so later stages aren't a rewrite.

- **Stage 0 (Phase 9, shipped):** one-row `AppState` blob, LWW. Forward-compat already in place: UUID ids, view-state (`expanded`/`selectedDate`) kept device-local + stripped from the synced doc, `updated_at` returned.
- **Stage 1 — me across devices (no CRDT):** normalize the tree into rows — `Item { id, calendar_id, parent_id (null=root), day (null=holding), position, …content…, updated_at, deleted (tombstone), last_writer }`. Concurrent edits to *different* items then merge automatically; same-item/same-field conflicts resolve by `updated_at` (row/field LWW). Ordering becomes a **fractional-index `position` string** (Figma-style), not an array index. Still plain Django/DRF.
- **Stage 2 — team calendar (not a CRDT problem):** real `User`/`Calendar`/`Membership` models, per-calendar roles (owner/editor/viewer), authorship; retires the single shared token. Conflict *policy* (surface divergence, per HissyCal's "conflicts are surfaced, never auto-resolved" principle) matters more than mechanism here. Land before any CRDT work.
- **Stage 3 — live co-editing (CRDT):** only when real-time multi-writer + offline-merge is wanted. Text fields → a text CRDT (`Y.Text`) is nice-to-have (whole-string LWW is fine for short titles); the **tree is the real reason and the trap** — naive CRDTs model a move as delete+insert and can duplicate nodes or create cycles. Use Kleppmann's "highly-available move operation for replicated trees" (HLC + cycle-safe moves) on top of Yjs/Automerge; the server becomes an op-log relay rather than source of truth. Stage 1's `parent_id`+`position`+timestamp+tombstones is exactly the substrate this upgrades into — nothing thrown away.

---

## Future

Items in this section are ideas noted during development — not yet planned for implementation. Review before starting each new phase.

1. **Week (and month) planning.** Similar to day planning. A week view where each day's item text goes to a title under the day display; nested entries can use day divisions and get mapped into them. Month view follows the same pattern at a higher level.

2. **Now-line logic for mismatched start times.** When items in a division have different `startTime` values, deciding which one is "current" is non-trivial. One heuristic: the last item whose `startTime ≤ now` is highlighted as current; earlier ones are conflicts. Edge cases: items without `startTime`, items past midnight.

2. **Conflict detection rules.** The rules differ by relationship:
   - Parent-child: child `startTime` outside parent block's `startTime`–`endTime` window → red label + ⚠
   - Sibling: two siblings with overlapping `startTime`–`endTime` ranges → some conflict visual
   - Cross-division: no current conflict rule; items in wrong division are not flagged

3. **`estimatedMinutes` field.** A separate duration estimate that persists across moves (including moves to Holding). Distinct from `endTime`: `endTime` is a scheduled end; `estimatedMinutes` is "how long do I think this will take" — survives `moveItemToHolding`. Add when task-estimation features are scoped.

4. **E2E test suite (Playwright).** When the drag surface is stable enough, add Playwright tests for UC-1 through UC-6. These are the only reliable way to validate "no dead zones" — jsdom has no layout engine. Consider also: structured user-scenario documents (like the graveyard-shift worker walkthrough) as a separate product doc to accompany E2E tests.

5. **The Undo (and Redo) Phase.** Full undo/redo support for all state mutations.

6. **The Holding Phase.** Multiple holding areas, all draggable to and from the day. Button to fully collapse a holding area.

7. **Rethink SplitDropZone.** Another dedicated drag-and-drop phase to replace/unify `SplitDropZone` with our own coherent design language around drop targets.

8. **Better interface to edit item's start/end dates.** Current `TimeField` is functional but could be improved — scope in a dedicated editing phase.

9. **Are user-configurable Day Divisions versioned?** Any edits to division config should not retroactively affect previous dates. Decide whether division configs are per-day snapshots or global with a history.

10. **Phase 6b — Left column cleanup.** Menu on hover (also change item type) and/or expand/collapse icon; merge start/end into original start time (audit `TimeField`, `ItemRow`, `DurationLine` for specific component names); combine nested times to the left; vertical lines.

11. **Phase 6c — Theme experiments.** Use the Frontend Design skill to explore Persona-style themes and color systems.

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

25. **Mark-end button for detail-less blocks.** For blocks like Sleep or Driving that don't need typed times, a one-tap "end now" button that stamps the actual end (ties into actual-end tracking #22). Natural fit for OS integration — Apple Focus modes could trigger it automatically (see [Vision](#vision)). *(From the original NOTES vision.)*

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
