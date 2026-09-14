# HissyCal — Product Spec

> Last updated: 2026-07-13 (Phase 21: per-item history/provenance — `CalendarItem.history`, capped append-only log of creation + day/inbox-changing moves, "History…" item-menu row + read-only modal)

## Core Principle: All Items Are Loose

**Times are display metadata, not location locks.** An item's `startTime` and `division` communicate *when* it is intended to happen, but they carry no automatic enforcement. Two items can have conflicting times. A block's `startTime` does not constrain where its children appear. The app does **not** currently flag time conflicts (the block-only child-outside-window ⚠ was removed in Phase 12; a generalized parent/child time-range indicator is a Future item) — and nothing is ever auto-resolved.

This means:
- There is no concept of "scheduling" that moves an item into a different bucket. All items exist in a flat tree; their `startTime`/`division` fields are annotations, not placements.
- The only distinction that matters for rendering is: is the item in an inbox's `items`, or in a `DayData.items` tree? Everything in a day is a day item. Where on that day it *appears* is determined by `division` and `startTime`.
- `moveItemToHolding` is the only action that clears `startTime` and `division`. All other moves (to a different division, into a block, etc.) preserve those fields.

---

## Core Concepts

### Item

The basic unit of HissyCal. An item is a **nestable bullet point** that can optionally be scheduled.

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Unique identifier |
| `type` | `'task' \| 'note' \| 'block'` | Determines bullet style and behavior |
| `text` | `string` | Free-form content |
| `children` | `CalendarItem[]` | Nested sub-items |
| `state` | `'todo' \| 'doing' \| 'done' \| 'cancelled'` | Completion state (all item types) |
| `priority` | `0 \| 1 \| 2 \| 3` | 0 = normal, 1 = `!`, 2 = `!!`, 3 = `!!!` |
| `expanded` | `boolean` | Whether children are visible |
| `startTime` | `string?` | Start time (shared by tasks and blocks), e.g. `"09:00"` |
| `endTime` | `string?` | End time (shared by tasks and blocks). Optional; displayed when set |
| `division` | `string?` | Loose visual band placement (division ID). Preserved on structural moves |
| `linked` | `boolean?` | Linked to the previous visual sibling ("elder"). Locked (greyed) until the elder is done/cancelled. See [Linked Items](#linked-items-sibling-locks--chains) |
| `blockColor` | `string?` | Accent color (blocks only) |
| `blockBgClass` | `string?` | Tailwind bg class (blocks only) |
| `history` | `HistoryEntry[]?` | Provenance log — creation + day/inbox-identity-changing moves. See [Item History](#item-history-provenance-phase-21) |

See [Core Principle](#core-principle-all-items-are-loose) — `startTime` and `division` are display annotations, not locations. The only structural distinction is day vs. holding.

### Time Block

A named context block grouping a stretch of the day. Blocks are `CalendarItem` objects with `type: 'block'`. They live in `DayData.items[]` alongside loose task items.

- Each block has `startTime`, `endTime`, `blockColor`, and `blockBgClass`.
- Items within a block are its `children[]`.
- **Time display:** `startTime` and `endTime` shown combined at the **right edge** of the row as `3pm-9pm` (mirroring the division header's right-aligned clock). Click or press Right from the end of the block title to edit. A narrow left column holds only the `⋯` menu.
- **Block chrome was removed in Phase 12** — no background tint, no past diagonal stripes, no current-block band. A block's only visual identity is its full-height **accent line** (which dims to gray when past/done) and its uppercase colored title. The current *item* still highlights with a background tint; division-level now/past indicators are described in the Divisions section.

### Duration Line

> The full Duration Line concept (vertical time dimension, dot-to-line expansion, height-proportional to duration) is currently simplified. The detailed spec for this visual system has been moved to PLAN.md (Phase 6) for future implementation.

Currently: items show a bullet dot on the left. Blocks show a vertical accent bar spanning their full height — the bar is the block's **bullet** (interactive along its whole length, see Item Types). A time label appears for items with a `startTime`; an end-time label appears when `endTime` is also set. End time can be edited by clicking the end-time label; there is no drag resize handle.

Checkboxes and bullets render at `BULLET_SIZE` (16px, in `DurationLine.tsx`) — sized for comfortable tapping on touch devices. All gutter alignment math derives from this constant.

### Divisions (Time-of-Day Bands)

The day is organized into **named divisions** that render as background bands providing visual rhythm. Divisions are always visible and always act as drop targets.

**Divisions are 100% user-specified** — name, color, ordering, and start/end times are all configurable. **Division config is per-day (Phase 14):** the Settings list (stored with the global day-start hour in `localStorage['hissycal-prefs-v1']` via `useSettings`) is the **template** for days that haven't been customized; a customized day carries its own snapshot in `DayData.divisions` and stops tracking the template (`effectiveDivisions(day, settings)` resolves the active list everywhere — rendering, keyboard band order, the re-schedule modal). Snapshots are written copy-on-write:

- **In-place window edit** — committing a division time-window edit in the day header snapshots that day's full effective list (with the change applied) into `DayData.divisions`, freezing the day.
- **Settings edit** — before a Settings divisions change applies, the *outgoing* config is stamped into **today + every materialized past day** without a snapshot, so Settings edits are **prospective**: they reach future days and days never touched, never today or the past. (A past date that never had any items has no `DayData` to stamp and will show the current template — harmless, since it's empty.) Settings adopted from the backend sync bypass the stamping — only local Settings edits are "edits."

When no config is persisted, the template falls back to `DEFAULT_DIVISIONS` (in `utils.ts`). The default set is:

| Division ID | Name | Color |
|---|---|---|
| `morning` | Morning | Emerald |
| `noon` | Noon | Amber |
| `afternoon` | Afternoon | Blue |
| `twilight` | Twilight | Orange |
| `evening` | Evening | Violet |
| `midnight` | Midnight | Slate |
| `graveyard` | Graveyard | Slate (darker) |

Each division has a **start/end time** (stored as minutes since midnight, extended to 1800 = "30:00" for past-midnight bands). The settings editor parses these via `parseDivisionTime` (24-hour `HH:MM`, hours 00–30) — kept strict and separate from item time entry (`parseTimeString`, which stays am/pm-explicit). **The window is shown at the right edge of each division header** (compact am/pm; extended past-midnight boundaries in the raw `25:00` notation — `formatDivisionMinutes`) and is **editable in-place**: clicking it swaps in an input pre-filled with `HH:MM-HH:MM` (`DivisionTimeField` — Enter/blur commits, Escape cancels, invalid input reverts; both ends required). Committing edits **that day only** (`setDayDivisionWindow`, copy-on-write snapshot — see above). The window drives two visual indicators:
- **Current-division highlight** — when the current clock time falls within a division's window, that division shows the live clock time on its label, to the **left** of the window text. (The inline red "now-line" from the original Phase 6 vision was retired in favor of in-place highlighting — see [PLAN.md](PLAN.md) Phase 6. The current block and current item highlight the same way, with a background tint.)
- **Past stripe** — a diagonal stripe background applied to divisions whose end time has passed for today.

These division times do **not** imply anything about items placed in them. An item in "Morning" with a `startTime` of `"14:00"` is not a conflict — it's user-annotated data. Division time ranges are purely for the visual indicators.

Each division stores a single accent `color` (hex). The band **background** is derived from that color at render time (`divisionBg()` in `utils.ts`: `color-mix` scaled by the per-theme `--division-bg-alpha` CSS var), so arbitrary user colors tint correctly in every theme — there are no per-color Tailwind/CSS rules. (Division config no longer carries a `bg` class field; this is distinct from `CalendarItem.blockBgClass`, which still styles blocks.)

The division list is ordered. `Cmd+Shift+↑/↓` moves items across division boundaries in this order (the **day's effective** order, when the day carries a snapshot). Items with no `division` fall into an "Anytime" band that leads the timeline, **before** the first named division. The Anytime band is **hidden by default** — it appears only when it holds an item, while a drag is in flight (a drop target is needed then), or when the user presses `↑` from the day's first item (`onRevealAnytime` adds and focuses a new Anytime item when none exists; it's a no-op once Anytime already has items, since the first item is then itself in Anytime). `flatDayOrder` mirrors this, listing Anytime items first. **Deleting a division is prospective too:** today and the past are stamped first (so frozen days keep the division *and* its items' band placement), then `clearDivisionEverywhere` strips the division id only from items on **tracking (snapshot-less) days** and in holding (including nested children); as a safety net, DayView also renders any item whose `division` references an id unknown to the day's effective list (e.g. stale imported data) in Anytime.

**Editing (Phase 7, shipped):** The ⚙ header button opens a settings panel to add/remove/reorder/rename/recolor divisions, edit each start/end window, and set the global day-start hour (where the view scrolls open on a non-today day, and the logical day rollover — below). All edits persist to `hissycal-prefs-v1` and (since Phase 14) apply **prospectively** — to future and never-customized days; today and the past keep the config they had. Use case: a graveyard-shift worker can put Afternoon first, set their day to start at 2 PM, and define past-midnight windows up to `30:00`.

**Logical day boundary (shipped).** The day-start hour also defines when "today" rolls over: between midnight and the day-start hour, the app still treats **yesterday** as today — opening it at 1 AM (day start 6 AM) lands on yesterday's page, where the extended Midnight/Graveyard bands are still live. Two helpers in `utils.ts` carry this everywhere:
- `todayISO(dayStartHour?, now?)` — the logical today as a local ISO date; before the day-start hour it returns yesterday. `dayStartHour` defaults to the prefs value (`readDayStartHour()` reads the `hissycal-prefs-v1` blob directly), so zero-arg call sites (store init, `goToToday`, quick actions, item menu) honor the setting without prop threading.
- `logicalNowMinutes(dayStartHour, now?)` — the current clock as minutes of the *logical* day: past midnight but before day start it lands in the extended 1440–1800 range (24:00–30:00), so the current-division highlight, current-block detection, and past-striping (DayView and the Re-schedule modal's division bands when the selected date is today) all line up on yesterday's page.

Everything that means "today" goes through the logical today: the initial `selectedDate`, the header Today button (label + disabled state + navigation), `isToday`/`isPastDay`, Move to Today (menu, quick action, and bulk), and the Re-schedule modal's division striping (when its selected date is today).

### Views — Day & Flow (Phase 18)

The timeline has two view modes, toggled by a **Day | Flow** control beside the header's Today button (remembered per device in `localStorage['hissycal-viewmode']`; not synced):

- **Day** — the classic single-day view: one date at a time, ‹ › arrows + Today navigation.
- **Flow** — a continuous vertical scroll of days from **logical today onwards** (no past days). Each day renders a sticky date header ("Today" / "Tomorrow" / weekday) followed by exactly the same content as the day view — its Anytime band and its effective division bands — so items stay fully interactive (edit, complete, menus, keyboard, drag-and-drop). The window starts at 14 days and extends as the user scrolls; the Today button jumps back to the top. The ‹ › arrows and date label are hidden (they're day-view navigation).

Two mechanisms make the shared components day-aware in Flow:

- **Interaction retargets the selected date.** Each day section captures pointer-down/focus and calls `navigateToDate(date)` (a state no-op when unchanged), so every selected-date store action — add item, Enter-create, indent/dedent, keyboard moves, same-band reorder, division window edits — lands on the day being touched. The selected date is invisible in Flow; it's purely the action target.
- **Dated drop targets.** Division droppable/container ids are namespaced per day (`<divisionId>@<date>`, incl. `anytime@<date>`; split by `splitDateSuffix`). A drop on a dated band or its items on **another** day is a cross-day move — `rescheduleItem(id, date, division)` — making drag-to-another-day work directly in Flow; same-day drops behave exactly as in the day view.

### Categories (Prefix Tags) — Phase 11

A **category** is a user-defined prefix tag: a `shortcode` (e.g. `HC`), a `name` (`HissyCal`), and a `color`. When an item's `text` **starts** with `shortcode + space`, that shortcode renders as a colored pill — extending the app's prefix magic (`# `, `! `, `[x] `, time prefixes) to user content.

- **Display transform only — no data-model change.** Categories are *not* a field on `CalendarItem` and there are no category store actions. The shortcode stays **literal in `item.text`**, so it's navigable, editable, and deletable like any other characters; the pill is derived at render time from the text + the configured category list. This is a deliberate simplification over the unbuilt `segments` design (PLAN.md Phase 8).
- **Config in the prefs blob.** Like divisions, the category list lives in `localStorage['hissycal-prefs-v1']` via `useSettings`. It is **synced across devices** as part of the backend document's `settings` block (see Backend below) — set up a category on one device and it appears on the others. An empty list is allowed and persists (deleting every category sticks); when the value is absent/malformed it falls back to `DEFAULT_CATEGORIES`, which is **empty** — categories are opt-in and ship no defaults, since the deployed app is shared/public-facing and a seed would appear for every visitor.
- **Matching** (`matchCategoryPrefix` in `utils.ts`) is **case-sensitive** and exact (`HC ` matches, `hc ` / `HCfoo` / mid-string `HC` do not), first match wins — consistent with the other exact prefixes.
- **Display-only pill.** Rendered by `CategoryText` in `ItemRow`'s read-mode span (so it applies to tasks, notes, **and** block headers). While editing, the `<input>` shows the raw shortcode as plain text, leaving all cursor-nav / prefix-detection / iOS keyboard handling untouched.
- **Soft theme-aware pill (`categoryPillStyle`).** The pill is a **soft fill** — the color mixed ~30% into `--bg-surface` (pale on light themes, muted-dark on the dark theme) — with the theme ink (`--text-1`) for text, which stays legible on the soft fill for *any* color (black/white included; no luminance math needed). A 1px inset hairline is the color pushed 30% toward the ink, so a near-white pill on a light surface (or near-black on dark) keeps a visible edge. All CSS `color-mix` + theme vars, so it adapts across the default/dark/soft themes automatically. Used identically by the item pill and the Settings preview swatch, so the preview is WYSIWYG.
- `categories` reaches the rows through the `ItemCallbacks` context from App's single `useSettings()` instance (so pills update live when settings change). The ⚙ settings panel has a **Categories** section — preview swatch / shortcode / name, with reorder, add, and delete — mirroring the divisions editor. The color "swatch" is the live pill preview itself (showing the shortcode); clicking it opens the native color picker (a transparent `<input type="color">` overlays the pill). Deleting a category needs no item mutation: its pill simply stops rendering.

### Linked Items (sibling locks / chains) — Phase 15

A **linked** item (`linked: true`) depends on the sibling directly above it — its **elder**. It stays
**locked** (greyed) until the elder reaches a terminal state (`done` or `cancelled`) — at which point
completing/cancelling the elder **severs the link**, freeing the younger for good (it is no longer
linked; re-opening the elder does **not** re-lock it). This expresses "do B only after A" *without
nesting* B under A — B remains a sibling.

- **Indicator — a connector between checkboxes.** A linked item draws a vertical connector in the
  bullet column joining its checkbox to the elder's, with a small link glyph centered in the gap
  (`CalendarItem`, positioned `top: -16, height: 32` to bridge the 48px row pitch). Severing the link
  removes the connector.
- **Adjacency model.** `linked` means "linked to my previous *visual* sibling." A **chain** is a
  maximal contiguous run of linked siblings; each link depends only on its **own** immediate elder, so
  completing/cancelling a mid-chain item severs the link to just the item below it (which becomes the
  new head of the remainder). *Visual sibling* = previous item in the same render group: same division
  for top-level day items, `parent.children` for nested items, and the active inbox's
  `items`/`parent.children`. (`chainIds` / `findChain` / `resolveSiblings` in `utils.ts`.)
- **Lock is derived; severance is a mutation.** The *lock* is derived at render — each site passes a
  child its elder's state (`elderState` prop), `isLocked = linked && elder exists &&
  !isTerminalState(elder)`. The *unlink-on-completion* is an explicit store mutation: `toggleDone` /
  `setItemState`, on a transition to a terminal state, clear `linked` on the immediate younger sibling
  (`severLinkToYounger`). No completion state is otherwise stored or migrated.
- **Still interactive while locked.** Greying is a `0.5` opacity on the row content, which does **not**
  block pointer events: the checkbox still takes left- / right- / middle-click. (Completing a locked
  item directly severs *its own* younger's link.)
- **Set / clear.** `+ ` at line start links to the elder; `0+ ` unlinks (explicit set/clear, mirroring
  the `! `…/`0! ` priority prefix — not a same-code toggle). Also a **Link to / Unlink from above**
  item-menu row. Store action: `setLinked(id, linked)`. Linking the first item in a group is a no-op
  (no elder → never locked, no connector).
- **Chains drag as a unit.** Dragging any chain member relocates the whole chain: `App.handleDragEnd`
  moves the chain **head** through the normal drop rules, then re-attaches the tail behind it with
  `placeAfter` (functional `setState` composes the moves within one drop). Dropping a chain onto one of
  its own members is a no-op. *(The drag preview still shows a single row; only the drop result moves
  the chain — fuller multi-item drag visuals are deferred to the Phase 13 DND overhaul.)*

#### Chain integrity across mutations (Phase 15.1)

Because links are adjacency-based, every structural mutation is made chain-coherent by four rules
(`resolveSiblings` / `prevSiblingId` / `chainIds` resolve "who are X's visual siblings"):

- **R1 — splice preserves.** A newly inserted/dedented sibling links *iff the item it displaces
  downward is linked* (gated to the same division at the day's top level). So `Enter` **between** two
  chained items joins the chain; `Enter` after the last member (nothing linked below) starts a fresh
  unlinked item; `createBefore`/dedent follow the same rule (dedenting *into* a chain links the item).
- **R2 — leaving the group clears.** Indent (becomes a child), nest-into, move-to-Inbox/division/slot,
  and single reschedule clear `linked` on the moved item; survivors heal via R4.
- **R3 — chain-preserving relocations keep links.** `placeAfter`/chain-drag, chain-aware
  `moveItemSibling` (the whole chain slides past one neighbor; at a band edge it re-homes to the
  adjacent band), and bulk multi-select moves (keep `linked` on a member iff its elder is in the moved
  set) are the only paths that carry links across a move.
- **R4 — a head is never effectively linked.** The first item in a group renders unlocked (`elderState
  == null`), so delete / reorder that promotes a linked item to head — or removes an elder — self-heals
  with no data fix.

| Mutation | Behavior |
|---|---|
| `createItem` / `createBefore` / `dedentItem` | link iff the displaced-below sibling is linked (R1) |
| `indentItem` / `nestItemInto` / `moveItemTo*` / `rescheduleItem` | clear (R2) |
| `moveItemSibling` (`Cmd+Shift+↑/↓`) | whole chain moves as a block; band-edge re-homes the chain (R3) |
| bulk `moveItemsToHolding` / `rescheduleItems` | keep `linked` iff the elder is also moving (R3) |
| `deleteItem` / merge / state / type / time | no change — survivors self-heal (R4) |

### Loose Placement

All items are "loose" — there is no pinned or scheduled mode. An item's `startTime` and `division` are both optional annotations that influence where it appears visually, but neither locks it to that position. An item in the Morning division with `startTime: "09:00"` is displayed at the top of the Morning band with a time label; nothing prevents another item from also having `startTime: "09:00"`. The user resolves conflicts manually.

- Moving an item to a new division sets `division` but preserves `startTime`.
- Nesting an item into a block preserves both `startTime` and `division`.
- Only `moveItemToHolding` clears `startTime` and `division` (the item is removed from the day entirely).

### Inboxes (Phase 19)

A staging panel for items that exist but aren't scheduled yet. Like the "This Evening" bucket in Things — somewhere to put "fix the car seat covers" without polluting today's actual schedule.

**Multiple, switchable, named inboxes.** `AppState.inboxes: InboxData[]` (`{ id, name, items }`, ordered, always ≥1 entry) replaces the old single flat `holdingItems` array. Exactly **one** inbox is ever rendered/interactive at a time — a switcher, not simultaneous panels (unlike Flow view's multiple simultaneous days). This is why drag-and-drop container ids and keyboard-nav order needed no per-inbox namespacing: the dnd-kit container id `'holding'` and `flatHoldingOrder` continue to mean "whichever inbox is currently active," resolved inside the store.

- **`AppState.activeInboxId`** is device-local view state — the exact same treatment as `selectedDate`: stripped from the synced document (`stripViewState`) and carried forward from the previous local value on every server hydrate (falling back to the first inbox if that id no longer exists, e.g. deleted on another device). The inbox **list and contents** are synced content, like `days`.
- **Switcher + CRUD** — clicking the active inbox's name in the panel header (`HoldingArea`) opens a popover (`InboxSwitcher`) portaled to `<body>` (same anchor/positioning/close-on-outside-click plumbing as `ItemMenu`). Each row switches the active inbox immediately on click (no separate confirm, like the Re-schedule modal's division picker); the name is inline-editable (`renameInbox`); a trailing **"+ New inbox"** row (`addInbox`) creates an empty inbox and switches to it immediately.
- **Delete is blocked while an inbox is non-empty, or while it is the last remaining inbox** (`deleteInbox` is a no-op in both cases — the UI disables the `×` button with an explanatory tooltip rather than silently failing). There is no bulk item-transfer-on-delete; the user empties an inbox (move/complete/delete its items) before removing it. If the deleted inbox was active, the store falls back to the first remaining inbox.
- **"Move to Inbox" always targets whichever inbox is currently active** (not a fixed default) — the item lands wherever the sidebar is currently pointed, matching "what you see is where it goes."
- **Two categories of store operation:** generic "find this item wherever it lives" mutations (`deleteItem`, `toggleDone`, `rescheduleItem`, etc.) search across **every** inbox, not just the active one — an item sitting in a background inbox is still reachable by id. Holding-panel-UI-scoped operations (add/reorder/keyboard create-indent-dedent inside the panel, sibling/chain resolution) scope to **only** the active inbox's items, since that's the only inbox ever rendered.

Items in an inbox can be dragged onto the timeline (exact time), into a loose division, or left there indefinitely. Drag inside an inbox is **reorder-only** — dropping a holding item onto another reorders it (the same no-nesting behavior as top-level day items in a division), with no "beside/inside" split target. Existing nested holding items still render and can be promoted by dragging them out to the empty inbox surface; new nesting in an inbox is created via the keyboard (`Tab`), not drag.

The Inbox panel is a resizable right sidebar that collapses to a 28px rail. Its expanded width is capped to the viewport (`max-w-full`) so on a narrow screen it never overruns the edge — the collapse and "+" controls in its header stay on-screen and tappable.

**Migration from the single-inbox shape.** `normalizeInboxes()` (`utils.ts`) is a read-time normalizer, not a stored migration flag — it accepts either the legacy `{ holdingItems: CalendarItem[] }` shape or the current `{ inboxes: InboxData[] }` shape and always returns the latter, wrapping a legacy/absent/corrupt-empty list into one inbox with the **fixed** id `inbox-default` (a fixed id, not a fresh UUID, so two devices independently normalizing the same not-yet-migrated server blob converge on the same inbox instead of diverging into two different "Inbox"es). Applied at every boundary that reads persisted/server JSON: `loadState()`, `loadDemo()`, and `applyServerData()`. The `localStorage` key was **not** bumped for this change — `normalizeInboxes` already makes the existing `hissycal-state-v8` cache fully backward-compatible in place, so a bump would only force a pointless full re-fetch with no correctness benefit (a deliberate exception to "bump the key on any breaking schema change," since this migration genuinely isn't breaking). The write path (`stripViewState`) only ever emits `inboxes`, never `holdingItems` — so every synced blob it touches self-heals to the new shape on its next save.

### Vacuum (Phase 20)

A one-click header action (replacing the deprecated Export day / Import day / Save / Reset actions — see [Day Export / Import](#day-export--import-phase-9-ui-deprecated) below) that sweeps unfinished items out of every past day into a freshly created inbox named **"Vacuumed `<today's ISO date>`"** (e.g. "Vacuumed 2026-07-08"), then switches to it so the result is immediately visible.

- **Scope: every day in `state.days` whose date is `< todayISO()`** (logical today), no cutoff — exhaustive over however far back data exists. Today and future days are never touched.
- **Recursive split, not whole-day sweep.** Walking each past day's tree top-down: an item whose own `state` is `todo`/`doing` is extracted **whole** — its entire subtree moves as one unit, with no further recursion into it (mirrors how any other move already relocates a full subtree). An item whose own `state` is `done`/`cancelled` **stays in place**, but its children are recursed into individually — so a finished block can shed its still-unfinished children into the vacuumed inbox while keeping its finished children exactly where they were.
- **Field clearing matches `moveItemToHolding`:** only the extracted top-level item's own `startTime`/`division`/`linked` are cleared; its children's fields (and a kept-in-place block's untouched children) are left as-is.
- **Ordering:** past days ascending by date, then each day's stored `items[]` array order.
- **No-op guard:** if nothing across all past days is unfinished, no inbox is created and the state is unchanged (running Vacuum twice in a row is naturally idempotent — the second run finds nothing left to sweep).
- No confirmation dialog, matching the app's existing no-confirmation convention on one-click actions (Delete, the now-deprecated Reset).

**Deprecated actions.** "Export day", "Import day", "Save" (as demo), and "Reset" (to demo) are no longer surfaced in the header — they weren't in active use once the backend sync shipped. Their store actions (`exportDay`, `importDayItems`, `saveAsDemo`, `resetToSample`) remain intact in `store.ts` for now, just unwired from the UI.

### Item History (Provenance) (Phase 21)

A lightweight, read-only **provenance log** on each item — "where did this come from" — surfaced via the item menu's **"History…"** row, which opens `ItemHistoryModal`. This is **not** a full audit trail: only creation and day-or-inbox-**identity**-changing moves are logged. Same-day division/time tweaks, priority, text edits, drag-reorders, indent/dedent, and nesting are not recorded — logging every field edit would need many more call sites and grow the synced JSON blob unboundedly.

- **Data model** (`types.ts`): `CalendarItem.history?: HistoryEntry[]`, where
  `HistoryEntry = { type: 'created' | 'moved' | 'vacuumed', at: string (ISO), from?: HistoryLocation, to?: HistoryLocation }`
  and `HistoryLocation = { kind: 'day', date, division? } | { kind: 'inbox', inboxId, inboxName }`. An inbox location **snapshots the name at the time of the event** — renaming or deleting that inbox later doesn't retroactively rewrite past entries.
- **Capped, not unbounded** — `appendHistory()` (`utils.ts`) keeps only the most recent 20 entries per item (oldest dropped first), bounding the per-item and synced-document growth.
- **What's logged, and where:**
  - `created` — stamped once, at the moment the item is made (`makeNewItem`, and `addHoldingItem`'s inline construction). No `from`/`to` — the current location is self-evident from where the item sits.
  - `moved` — stamped by every action that can relocate an item across a day or inbox boundary: `moveItemToSlot`, `moveItemToDivision`, `rescheduleItem` (+ bulk `rescheduleItems`), `moveItemToHolding` (+ bulk `moveItemsToHolding`). A shared guard (`sameLocation`/`withMoveHistory` in `store.ts`) **skips logging when the day or inbox identity didn't actually change** — e.g. dragging an item to a new time or division within the same day is not "moved," only a placement tweak.
  - `vacuumed` — stamped by `vacuumUnfinishedItems` (via `splitUnfinished`) instead of a generic `moved` entry, since "where was this vacuumed from" was the motivating use case — distinguishing a Vacuum sweep from an ordinary reschedule/move in the log is deliberate.
  - Structural moves that don't change day/inbox identity — `nestItemInto`/`nestItem`/`unnestItem`/`indentItem`/`dedentItem`/`placeAfter`/`moveItemSibling` — are **not** instrumented; the `history` field just rides along unchanged through their object spreads.
- **`locateItem(state, itemId)`** (`store.ts`) resolves an item's current location and must be called **before** the mutation extracts it from its tree (extraction removes the only evidence of where it was).
- **UI (`ItemHistoryModal.tsx`)** — a centered, portaled modal (same overlay pattern as `RescheduleModal`, but read-only: no actions, just a chronological list). Each entry renders as "Created", "Moved: `<from>` → `<to>`", or "Vacuumed from `<from>`", with a formatted timestamp. Division ids are resolved to display names via `divisionsForDate` (from `ItemCallbacks`) when possible, falling back gracefully if the division no longer exists. Opened from the item menu's **"History…"** row; its open state lives on the parent row (`ItemRow`), mirroring how the Re-schedule modal survives the menu closing.
- **Pre-Phase-21 items** have no `history` field at all — the modal shows "No history recorded for this item." rather than erroring; no backfill/migration was performed (there's nothing to backfill — the past truly wasn't recorded).

### Item Types

Every item has a **type** that determines its bullet marker and behavior:

| Type (code) | UI label | Bullet | Behavior |
|---|---|---|---|
| `task` | To-Do | ☐ checkbox | Can be checked off (strikethrough + done state) |
| `note` | Note | — dash | Free-form text. Has done state (strikethrough) |
| `block` | Block | ▌ accent bar | Named context container with start/end time and children |

**Four-state completion.** `state` is `'todo' | 'doing' | 'done' | 'cancelled'`. `'doing'` is an *in-progress* state sitting between todo and done: the checkbox stays unchecked (no strikethrough, item is not dimmed) but shows a small filled dot inside the box and an accent-colored border; it is set via **right-click** of the checkbox (toggles `doing` ⇄ `todo`) or the inline **`[.] ` prefix**. `'cancelled'` marks an item that won't be done: the box shows an **✕ (cross)** and the text is struck through and dimmed (like done, but never filled); it is set via **middle-click** of the checkbox (toggles `cancelled` ⇄ `todo`). Both states are also reachable from the **state picker** in the item menu (Todo / Doing / Done / Cancelled segments). `setItemState(id, state)` in the store sets any state directly (vs. `toggleDone`, which only flips `done` ⇄ `todo`).

A context menu appears on hover. The first item is a horizontal type-picker; below it a state-picker (Todo / Doing / Done / Cancelled). Typing `- `, `* `, `[ ] `, `[.] `, or `[x] ` at the start of an item's text auto-converts type on space/bracket (`[x] ` also marks the task done, `[.] ` marks it in-progress, `[ ] ` marks it todo). (`# ` is reserved for blocks — but see PLAN.md Future for tag syntax considerations.) See [Keyboard Actions](#keyboard-actions) for the full prefix and shortcut set.

**Enter key creates a sibling that inherits the current item's type.** Pressing Enter on a task creates a new task; pressing Enter on a note creates a new note. Exception: pressing Enter in a block header creates a task child (not a sibling), since blocks are containers rather than list items. When Enter splits an item mid-text, the new item's cursor lands at position 0 (start of its text) so that an accidental split can be undone immediately with Backspace. **A mid-text split (text on the right of the cursor) also moves the current item's children down to the new item** — the suffix text and the children stay together below the split point; the original (prefix) item is left childless. A plain Enter at the *end* of an item (no text on the right) creates an empty sibling and leaves the children on the original item. **Enter at the very start of a non-empty item inserts a new empty sibling _above_ it** (via `createBefore`), leaving the current item — including its children — fully intact and pushed down; focus moves to the new empty item. Both Enter paths (split and insert-above) commit the input's current text to the store *before* moving focus — the focus move unmounts the editing input before `onBlur` can read it, so typed-but-unsaved text (e.g. a brand-new item that was never committed) would otherwise be lost.

**Backspace at the start of a non-empty item merges it into the previous item.** The current item's text is appended to the previous item's text, **the current item's children are carried up to the previous item** (appended after any it already has), the current item is removed, and focus moves to the previous item with the cursor placed at the join point. This is the exact inverse of an Enter-split: a mid-text split pushes children down to the new item, and Backspace combines them back. The merge runs atomically via the `mergeIntoPrev` store action so children never momentarily live under two parents. (When *both* the previous and current item already have children, the two child lists are simply concatenated — the richer merge semantics for that case are deferred; see [PLAN.md](PLAN.md) Future.)

Nesting depth is **infinite** (Workflowy model). A note sub-item inside a task parent does not inherit the task's checkable behavior.

---

## Keyboard Actions

The keyboard is the primary editing surface (the app is a bullet-list editor first). All actions below are handled in `ItemRow.tsx` (tasks/notes) unless noted; block headers differ (see below). Focus order follows visual order (`flatDayOrder` / `flatHoldingOrder`).

### Modal editing — Normal / Edit modes (Phase 17)

Editing is modal, like vim. Two pieces of state in `App.tsx` (threaded through `ItemCallbacks`):
- **`focusedItemId`** — the item whose `<input>` is mounted & focused. Non-null ⟺ **Edit mode**.
- **`cursorItemId`** — the **current item**: an always-visible cursor, drawn as a small indigo chevron (`›`) at the row's left edge (`ItemRow`'s `isCursor` prop — distinct from `isCurrent`, the time-of-day "now" band). It *persists* into Normal mode. While editing, `cursorItemId === focusedItemId`.

Mode is derived: `editing = focusedItemId !== null`; `normal = focusedItemId === null && cursorItemId !== null`.

- **`Escape` in Edit mode** — leave Edit mode. An **empty** item is *removed* and the cursor drops to the previous item (covers a blank new item or a mistaken "+ add item"); a **non-empty** item is *saved* and the cursor stays on it (now in Normal mode).
- **`Escape` (or `Enter`) in Normal mode** — re-enter Edit mode on the cursor item. So Esc toggles Edit ↔ Normal on the same item.
- **`↑`/`↓` (and `k`/`j`) in Normal mode** — move the cursor through the combined day + Inbox visual order (`stepCursor`). A `window` keydown listener handles Normal mode; it bails when focus is in another text field (e.g. a `TimeField`) or while Settings / the conflict banner is open.
- **Blur** (clicking empty space) also drops Edit → Normal keeping the cursor (`onExitEdit`), so the indicator is always present.

Transitions: `onFocusItem(id)` (enter Edit, sets both), `onExitEdit(id)` (Edit→Normal, keep cursor), `onSetCursor(id)` (move cursor / land after a delete, clears focus). *Richer Normal-mode single-key actions are deferred to Phase 17-B (PLAN Future #12).*

**Navigation & focus**
- `↑` / `↓` — move focus to the previous / next item in visual order (commits the current edit first).
- `→` at the end of the text — jump into the (right-aligned) time field (enters edit mode if a time exists, else opens an empty time input).
- `←` at the start of the time field — commit the time and return to the text (cursor at the text's end). A full select-all on entry does not count as "at the start".

**Creation & structure**
- `Enter` — at end of text: insert a new empty sibling below (children stay on the original); mid-text: split at the cursor (the suffix **and the current item's children** become the new sibling, cursor lands at position 0 so an accidental split undoes with Backspace). The new sibling inherits the current item's type. Enter at the very *start* of a non-empty item is a distinct case — see [Item Types](#item-types).
- `Tab` / `Shift+Tab` — indent into the preceding sibling / dedent out to the parent's next sibling. At a day's top level, indent is **blocked across divisions** (the preceding sibling must share `division`). Commits the edit and keeps focus on the item.
- `> ` / `< ` at line start — same indent / dedent as `Tab` / `Shift+Tab`, typed inline: a leading `>` or `<` followed by `Space` (cursor immediately after the prefix char) consumes the prefix char and indents / dedents instead of inserting a space. Works on empty and non-empty items alike.
- `Cmd+Shift+↑` / `Cmd+Shift+↓` — move the item up / down among its siblings; at a band edge (day top level) it crosses into the adjacent division in division order (`moveItemSibling`).

**Deletion & merge**
- `Backspace` on an empty item — delete it; focus the previous item.
- `Backspace` at position 0 of a non-empty item — **merge**: append this item's text to the previous item, carry this item's children up to the previous item, delete this item, focus lands at the join point (`onMergeWithPrev` in `App.tsx` → `mergeIntoPrev` store action). No-op if there is no previous item.
- `Cmd+Delete` / `Cmd+Backspace` — delete the item regardless of content; focus the previous item.

**State & time**
- `Cmd+Enter` — toggle done.
- Right-click the checkbox — toggle the in-progress (`doing`) state.
- Middle-click the checkbox — toggle the `cancelled` state.
- `Escape` — leave Edit mode for **Normal mode** (modal editing, above): saves a non-empty item and keeps the cursor on it, or removes an empty one. Inside the time field, cancels the time edit instead.

**Inline prefix shorthands** — transformed live in `onChange` as you type, then stripped from the text:
- *Type:* `# ` → block, `- ` → note, `* ` → task, `[ ] ` → task (marks todo), `[.] ` → task (marks in-progress), `[x] ` → task (marks done). (`stripPrefix`)
- *Priority:* `! ` → 1, `!! ` → 2, `!!! ` → 3, `0! ` → clear to 0. (`extractPriorityPrefix`)
- *Time:* `3pm `, `3pm-5pm `, `- 5pm ` → set `startTime` / `endTime`; ambiguous bare times like `3:00` (no am/pm) are rejected. (`extractTimePrefixFromInput`)
- *Link:* `+ ` → link to the item above (lock until its elder is done/cancelled), `0+ ` → unlink. (`extractLinkPrefix`; see [Linked Items](#linked-items-sibling-locks--chains))

**Time field** (`TimeField`) — `Enter` commits, `Escape` cancels, `←` at the start commits and returns to the text (`onNavigateBack`); committing an **empty** value clears the item's time (`clearItemTime`).

**Blocks are at near-parity with tasks/notes.** A block's **vertical accent line is its bullet**, and the *entire* line is the click target (it spans the block's full height, left of every descendant's bullets/icons): left-click toggles done, right-click toggles in-progress (`doing`), middle-click toggles `cancelled` (selection is handled separately by the header row's right-edge circle, not the accent line). A `doing` block shows a small white dot on the line at header height; a `cancelled` block shows a white ✕ on the line and dims/strikes its title (like done); a selected block gets a ringed outline around its header + children. Blocks also support **priority** (`! `/`!! `/`!!! `/`0! ` prefix + badge), **collapse/expand** (toggle in the header icon slot; `expanded` gates child rendering — `convertItemType` forces `expanded: true` when converting to a block), **Backspace-on-empty delete**, and **clear-time-by-empty-commit** — all matching tasks. Notes likewise support right-click → `doing` (the dash renders as `•`) and middle-click → `cancelled` (the dash renders as `✕`).

**Shared editing surface** (`useInlineItemEditing`) — all inline-editing logic (the keyboard map above, commit semantics, and the live prefix pipeline) lives in one hook used by the single item renderer (`CalendarItem` → `ItemRow`); type-specific rules are explicit `item.type` branches inside it. Since the renderer merge there is exactly **one** leaf renderer: `CalendarItem` owns the drag shell, the block accent line/droppable, duration/connector lines, and the children loop for all types; `ItemRow` owns the header row with a handful of `type === 'block'` branches (spacer bullet, uppercase colored title, past-dimming, default-task add-child).

**Remaining block header differences** (deliberate) — `Enter` creates a task **child** (appended last, or first if the block is empty) rather than a sibling; `Enter` at the start of a non-empty title inserts a new **task** (not block) sibling above. There is no Backspace-merge-with-prev (a block title isn't list text). The header recognizes type, priority, and time prefixes but **not** `[x]`/`[.]`/`[ ]` state-marking (those imply task conversion).

**iOS keyboard auto-capitalization on new items (known limitation, not worked around)** — when `Enter` creates a new item, the new empty `<input>` is focused programmatically while the on-screen keyboard is already up. iOS Safari (WebKit) keeps the *previous* field's shift state in that case, so the new item's keyboard stays lowercase instead of auto-capitalizing. **This cannot be fixed programmatically** and we no longer try: WebKit only re-evaluates auto-capitalization on a *real* (trusted) keystroke, and every DOM approach was confirmed not to move the shift state on-device — toggling the `autocapitalize` attribute off→sentences; `execCommand` insert+delete (the programmatic equivalent of manually typing+deleting a char); and `blur()`+immediate `focus()` to force a fresh input session (iOS coalesced it to a no-op). A JS "uppercase the first letter in `onChange`" workaround was also tried and then reverted — it fixed the *result* but felt like magic editing the user's text. So the behavior is left native: inputs declare `autoCapitalize="sentences"` (so non-iOS keyboards capitalize), and on iOS the user refreshes the shift manually (type a character and delete it) as in any web text field. Don't re-attempt a programmatic fix without new evidence that trusted-input simulation is possible.

### On-screen edit toolbar (`EditKeyboardBar`)

Touch devices have no physical keyboard, so the reorder / nest / dismiss shortcuts above (`Cmd+Shift+↑↓`, `Tab`/`Shift+Tab`, `Escape`) are unreachable — and the row's own affordances (⋯ menu, quick actions, time clock) are **hover-only**, i.e. invisible on touch. A web app also **cannot** inject buttons into the native software keyboard's accessory bar. So while an item is being edited we render our own floating toolbar pinned just above the keyboard.

- **`EditKeyboardBar`** (portaled to `<body>`) is shown by `ItemRow` whenever `isEditing`. Buttons, left→right: **Move up**, **Move down** │ **Outdent**, **Indent** │ **Done**.
- **Positioning uses the `visualViewport` API.** The bar's `bottom` inset tracks `window.innerHeight − visualViewport.height − visualViewport.offsetTop` on `resize`/`scroll`, so it floats above the software keyboard. It renders on **desktop too** ("always"): with no keyboard, `visualViewport.height === innerHeight`, so the inset is 0 and the bar sits at the bottom of the window.
- **Buttons `preventDefault` on `pointerdown`** so focus never leaves the text `<input>` — the software keyboard stays open, and the App-level Normal-mode key handler (which bails when an input is focused) stays dormant. The `click` still fires.
- **Actions come from `useInlineItemEditing`'s `barActions`** and mirror the keyboard handlers exactly: move up/down reuse `moveItemSibling` behind the same `isMovingRef` focus-guard as `Cmd+Shift+↑↓` (no commit — the item keeps its React key, so reordering moves the DOM node without remounting, preserving typed-but-unsaved text); indent/outdent mirror `Tab`/`Shift+Tab` (commit → `indentItem`/`dedentItem` → re-focus); Done `blur()`s the input, which commits and drops to Normal mode, dismissing the keyboard.

### Parity with the Item Menu

The hover ⋯ menu (`ItemMenu`) is the discoverable, mouse-driven path to the same actions the keyboard exposes. Today they overlap only partially; keeping them in sync is the design intent. When an action is added to one surface, mirror it on the other (or note why it is deliberately single-surface).

The menu is **portaled to `<body>`** and positioned `fixed` against its trigger's rect (passed in as `anchorRef`), opening downward and flipping up only when there's no room below. Portaling is required, not cosmetic: the soft theme's `[data-theme="soft"] .past-division { filter: … }` establishes a CSS stacking context, so an in-flow `absolute` menu inside a past division was clipped under the divisions below it — its lower rows (down to Delete) became unclickable. A `body`-level portal escapes every ancestor stacking context. The menu closes on any scroll (it's `fixed`, so it would otherwise strand) and on outside `mousedown` (clicks on the anchor are ignored so the trigger's own toggle isn't double-fired).

| Action | Keyboard | Item Menu |
|---|---|---|
| Change type (task / note / block) | `# ` / `- ` / `* ` / `[ ] ` / `[.] ` / `[x] ` prefix | Type picker ✓ |
| Toggle done | `Cmd+Enter` | State picker ✓ (Todo / Doing / Done / Cancelled) |
| Set in-progress (doing) | Right-click the bullet (accent line for blocks, dash for notes), or `[.] ` prefix | State picker ✓ (Doing) |
| Set cancelled | Middle-click the bullet (accent line for blocks, dash for notes) | State picker ✓ (Cancelled) |
| Move to Inbox / Move to Today | — (drag only) | Move to Inbox ✓ (scheduled item) / Move to Today ✓ (Inbox item) |
| Re-schedule (move to a day / division) | — (drag only) | Re-schedule… ✓ (opens modal) |
| View item history (provenance) | — (menu only) | History… ✓ (opens read-only modal) |
| Set priority | `! ` / `!! ` / `!!! ` / `0! ` prefix | — (keyboard only) |
| Link / unlink from above | `+ ` / `0+ ` prefix | Link to / Unlink from above ✓ |
| Set / clear time | `→` (at text end) to time field, or time prefix | — (click the clock; keyboard only) |
| Indent / dedent | `Tab` / `Shift+Tab`, or `> ` / `< ` line-start prefix | — (drag only) |
| Move among siblings | `Cmd+Shift+↑/↓` | — (drag only) |
| Delete | `Cmd+Delete`, or `Backspace` on empty | Delete ✓ (no confirmation) |
| Multi-select | `Shift`/`Ctrl`(`Cmd`)-click another item's text while editing (tasks, notes, **and blocks**) | Select multiple ✓ (then the right-edge select circles toggle selection) |

**Re-schedule modal** (`RescheduleModal`) — opened from the item menu's "Re-schedule…" row or the calendar quick-action button at the row's right edge. A single unified flow moves an item (from any day or holding) onto a target date and band:
- **Pick a date** (top) — a month-grid calendar plus a free-text date field (`YYYY-MM-DD` or any `Date`-parseable string; they stay in sync). Defaults to the logical today.
- **Divisions for the selected date** (below) — an **Anytime** button leads the list (re-schedules to the selected date with no division), followed by that date's effective divisions in order; clicking one re-schedules the item to the **selected date** in that band, committing immediately. There is no separate division dropdown or confirm button — the division button *is* the confirm. When the selected date is the logical today, past divisions (whose window has ended) render with the same diagonal stripe overlay as the day view and the current division is ringed; on any other date no now-based striping applies.

The action (`rescheduleItem`) preserves `startTime` — `division` is display-only and coexists with it, exactly like `moveItemToDivision`. A missing division lands the item in the day's "Anytime" band. The modal is portaled to `<body>` so its fixed overlay escapes the dragged item's CSS transform; its open state lives on the parent row (`ItemRow`), so it survives the menu closing.

**Move to Inbox / Move to Today** — a single, area-dependent menu row above "Re-schedule…", the one-click counterpart to dragging between the day and the Inbox. The displayed action depends on where the item currently lives (`area`, propagated through `CalendarItem` → `ItemRow`):
- **Scheduled item** (in a day) → **Move to Inbox** runs `moveItemToHolding`, clearing `startTime` and `division`.
- **Inbox item** (in holding) → **Move to Today** runs `rescheduleItem(id, todayISO())` with no division, landing it in the **logical** today's "Anytime" band (preserving `startTime`) — at 1 AM that is still yesterday's page (see Divisions › Logical day boundary).

**Row quick actions** (`RowQuickActions`) — hover-revealed icon buttons at every row's right edge, just left of the time cluster, on every row (`ItemRow`, all types, day and Inbox): a tray icon for the same area-dependent **Move to Inbox / Move to Today** action above, and a calendar icon that opens the **Re-schedule modal**. They are single-item shortcuts — unlike the menu rows, they never consume a multi-selection.

**Delete** — the bottom menu row (red, below a divider) runs `deleteItem(id)` immediately with no confirmation, the one-click counterpart to the keyboard `Cmd+Delete`. Removes the item (and, for a block, its children) from wherever it lives.

**Multi-select (Phase 10)** — select several items and act on all of them at once. The mode is implicit: it is active iff the selection set is non-empty, and it ends on its own when the last item is unselected or a bulk action consumes the selection (no "unselect all" button). Selection is device-local view-state (a `Set` of ids in `App.tsx`, exposed via `ItemCallbacks`), never persisted or synced; ids that leave the visible day/Inbox trees are pruned automatically.

- **Entering (mobile-friendly):** the item menu's **Select multiple** row selects that item. Every row also carries a **select circle pinned to its right edge** (`ItemRow`, all types including block headers): it is revealed on row hover, stays visible while any selection is active, and clicking it toggles that item's selection (selected = filled indigo circle with a check + row highlight). The left *bullet* is never repurposed — it always toggles done, in or out of select mode.
- **Entering (desktop-friendly):** while editing an item, **Shift-click** another item's text selects the whole range between them (flat visual order — day items then Inbox); **Ctrl/Cmd-click** selects just the edited item + the clicked one. Handled at `pointerdown` so the edit survives on the anchor item.
- **Bulk actions:** opening the `⋯` menu of any *selected* item routes every applicable row through the whole selection (ids processed in visual order, so a selected parent carries its selected children), then clears it:
  - **Move to Inbox / Move to Today** → **"Move N items to …"** (`onMoveSelectedTo{Holding,Today}`).
  - **Delete** → **"Delete N items"** (`onDeleteSelected`) — still no confirmation, matching single-item delete.
  - **Type picker** (Task/Note/Block) → converts every selected item (`onConvertTypeForSelected`).
  - **State picker** (Todo/Doing/Done/Cancelled) → sets the state on every selected item (`onSetStateForSelected`), including the terminal-state link-sever. In multi mode no segment is shown "active" (the anchor's state doesn't speak for the set).
  - **Priority picker** (None/!/!!/!!!) → sets the priority on every selected item (`onSetPriorityForSelected`); single-item otherwise (`onSetPriority`). Same "no active segment in multi mode" rule. This is the only in-menu way to set priority (elsewhere it's the `! `/`!! `/`!!! `/`0! ` text prefix + row badge).
  - **Re-schedule…** → **"Re-schedule N items…"**; the modal reschedules the whole selection (`onRescheduleSelected`). Only the menu entry is bulk — the row's right-edge quick-action calendar stays single-item (a `bulk` flag threaded from `ItemRow`).
  - Labels drop the count and read plainly when the selection is a single item; a sole selection still routes through the bulk action.
  - **Link to above / History…** are inherently single-item and are **hidden while a multi-item selection is active**.
- **Blocks are selectable via the same right-edge circle** on their header row (they join ranges and the "Select multiple" menu action); a selected block also gets a ringed outline around its header + children.

---

## Key Architecture Decisions

- **Everything is a `CalendarItem`** — blocks, tasks, and notes share one type, differentiated by `type: 'task' | 'note' | 'block'`
- **Single tree** — `DayData.items[]` holds top-level items; blocks contain their children in `children[]`. Holding is a separate flat list.
- **All items are loose** — `startTime`, `endTime`, and `division` are annotations, not structural placements. No pinning, no enforcement.
- **Unified `startTime`** — tasks and blocks both use `startTime`. `endTime` is optional on both. There is no `durationMinutes` field; end time is always explicit.
- **Holding is a first-class column** — uses the same components and D&D code paths as the day view.
- **SplitDropZone** used by `CalendarItem` for in-block child drops — "beside" = place after; "inside" = nest into item. The Inbox no longer uses it: holding drops are plain sortable reorders (drop onto an item → `reorderHolding`), matching the top-level division area.
- **No `Zone` type** — the old `Zone` interface is gone; any `CalendarItem` with `type:'block'` acts as a container.
- **`localStorage` key versioning** — current key: `hissycal-state-v8`. Bump the key on any breaking schema change.
- **Web reboot deployed (W4)** — production serves the `web/` client at `/`; the pre-reboot `frontend/` remains at `/classic` (namespaced static prefixes, no-store shells, and a kill-switch service worker that retires the old offline app shell for returning visitors).
- **Multi-line paste creates multiple items (web reboot, W5)** — pasting newline-containing text into an inline edit merges the first line into the draft at the caret, then creates one item per remaining non-empty line after the edited item (`createItemsAfter` op). Leading whitespace (tab = 4 spaces) nests deeper lines under the previous shallower one; lines deeper than the first line's own indent nest under the edited item itself. Every line runs the shared prefix pipeline (`# ` block, `- ` note, `!` priority, leading times), top-level day items inherit the anchor's division, and focus lands at the end of the last created item. Single-line pastes keep native behavior.
- **Row menu button visible during inline edit (web reboot, W6)** — the ⋯ open-sheet button at the row's right edge also renders while the item's text is being edited inline (forced visible, not hover-gated, since the pointer may be off-row while typing). Clicking it commits the draft first — with Escape's semantics: an untouched empty row is deleted instead, and then no sheet opens — ends the edit, and opens the edit sheet on the committed item. The Inbox/Today quick-actions remain hover-only on non-editing rows.
- **Multi-select & bulk actions (web reboot + mobile, W7)** — select several items and act on all of them at once, on both post-reboot clients. Selection is device-local view state, active iff non-empty, pruned automatically when ids leave the visible rows (deleted, day/inbox switched). **Web entry:** `Shift`-click another item's text range-selects from the last-selected anchor (or the item being edited — handled at `pointerdown`, before the edit input blurs, so "clicking selected it first" holds), `Ctrl/Cmd`-click toggles one item; while a selection is active a plain text click toggles membership instead of editing, and `Escape` exits. **Mobile entry (Things-style):** a quick horizontal **swipe right** on a row opens the re-schedule sheet for that item; **swipe left** enters multi-select with it selected, after which taps toggle (drag/swipe are disabled in the mode). Both clients dock a bottom action bar — **Done, Re-schedule (day + optional division), Move to Inbox / Move to Today (inbox view), Duplicate, Delete (confirm-first), ✕** — that consumes the selection in visual order and exits the mode. Structural bulk ops (`move/delete/duplicate`) run through the shared `pruneNestedIds` so a selected parent covers its selected descendants (mark-done intentionally does not prune). Duplicates land right after their originals with fresh ids and a fresh `created` history.
- **Enter splits / inserts-above, recovered post-reboot (web + mobile, W8)** — the classic Enter semantics (see [Keyboard Actions](#keyboard-actions)) are back on both post-reboot clients. **Web inline edit:** Enter mid-text splits at the caret — the item keeps the prefix (through the prefix pipeline) and the suffix **plus the item's children** move down to a new sibling of the same type, caret at 0 so Backspace-merge undoes it; Enter at the very start of a non-empty item inserts a blank sibling *above* (this item, children included, pushed down intact) and focuses the blank; Enter at the end keeps the existing blank-sibling-below behavior, which now also inherits the item's type (blocks still spawn plain tasks). Ops: `splitItem` / `createItemBefore` in `web/src/ops.ts`. **Mobile (ItemSheet):** the Return key in the multiline text field never leaves a newline in the text — the same three cases run against the store (`splitItem` / `createItemAdjacent`) and the sheet switches to the new item; closing the sheet on a never-filled blank item deletes it (the mobile mirror of web's blur-deletes-empty rule).
- **Shared core package (M1b)** — the platform-neutral core (data-model types, time math, prefix/time parsers, tree + visual-order helpers, ids, view-state eviction, and the sync client factory `createStateApi`) lives in `packages/shared` and is consumed by both `frontend/` (via re-export shims at `src/types.ts`/`src/utils.ts`, so imports are unchanged) and the `mobile/` Expo app. Web-only helpers (CSS styles, localStorage reads) stay in the frontend shim. Platform seams: `setDayStartHourProvider()` and a Hermes-safe UUID fallback.
- **Scoped API endpoints (M0, "Stage 0.75")** — alongside the full-blob `GET`/`PUT /api/state`, the server merges small operations into the blob under a row lock so tiny clients (home-screen widgets, the watch) never need the whole document or the `base_updated_at` dance: `GET /api/today?date=` (compact depth-first today-document + inbox count), `POST /api/items` (quick-add into a day's top level or the default inbox; server assigns the id), `PATCH /api/items/<id>` (done/state/text/times/priority anywhere in the tree; `null` time clears). Scoped writes advance `updated_at`, so a full-blob client with a stale base 409s into "Load latest" rather than clobbering them.
- **Home-screen widgets (M2, Android + iOS) —** Android: a native widget (local Expo module, RemoteViews) rendering the compact today-document the app snapshots to `SharedPreferences` on every state change: date + remaining count, today's items (type glyphs, depth indent, times, done dimming), and a ＋ button deep-linking to `hissycal://add`. Fully offline — the widget itself never touches the network; freshness comes from app writes. Pinnable from the app's Settings sheet. The iOS WidgetKit twin (M2-iOS) adds interactive check-off: an AppIntent flips the App Group snapshot locally and PATCHes /api/items/<id> directly from the widget.
- **Apple Watch (M3)** — a SwiftUI watch app (today list, tap-to-complete via PATCH, dictation quick-add via POST) fed by WCSession application context from the phone ({snapshot, config} pushed on every change), mirrored into the watch-local App Group for WidgetKit **complications** (rectangular next-items, circular remaining-count, inline next-item) whose timelines advance at item start times, fully offline.
- **Mobile client (M1b)** — `mobile/` is a native (Expo/React Native) client speaking the same blob-sync contract (`GET`/`PUT /api/state` with `base_updated_at`, 409 → Load latest / Keep mine). It is a reduced, mobile-first surface — day list grouped by division (Anytime band always rendered), worklet-driven drag, check-off, quick add via the shared prefix pipeline, re-schedule, inbox — not a port of the web UI. Mobile echoes the synced `settings` block verbatim so its saves never drop web-configured divisions; `expanded` stays device-local on mobile exactly as on web.
- **Responsive header** — the top bar shows its full inline toolbar (theme picker, ⚙ settings, Vacuum) only at `xl` (≥1280px). Below that the secondary controls collapse into a single `⋯` overflow menu (a `dayActions` array drives both the inline buttons and the menu rows, so they never drift). The "HissyCal" wordmark hides below `sm`; the date label is `whitespace-nowrap`. This keeps the header on one row from phone width up.

## Visual Design Principles

1. **Bullet list first.** The primary interface is a list, not a grid. Division backgrounds and time labels provide structure without imposing dead space.
2. **No dead zones in the drop surface.** Every pixel in the main view resolves to a drop target. There are no gaps or dead areas during a drag. The only way to cancel a drag is to drop the item back onto its original position.
3. **No distinction between items and sub-items.** Nesting is a relationship, not a type. Dragging a child item out promotes it. Dragging onto another item nests it. (Workflowy model.)
4. **Item type determines the bullet marker.** Task = checkbox, Note = dash, Block = accent bar. Context menu on hover selects type.
5. **Bullets as drag handles.** The bullet is the primary drag affordance. No separate drag-handle chrome.
6. **Color encodes context.** Division colors communicate time-of-day context. Block color overrides division color for items inside that block.
7. **Lines span rendered height.** A block's accent bar and an item's connector line bracket the full rendered height of the item plus its expanded children. Start/end times are right-aligned at the row's right edge (the left column is a narrow `⋯`-menu gutter only). (Making line height *proportional to duration* — a minimum floor for long items — is a deferred Phase 6 item; see [PLAN.md](PLAN.md).)
8. **Divisions are always visible background bands**, not optional overlays. They provide day-wide orientation even when a division has no items.
9. **Blocks are per-day.** Two days can look completely different. Blocks are named context containers, not global templates.
10. **Done should feel good.** Micro-satisfaction from checking off a short meeting matters. Animate it.
11. **Game UI inspiration.** Persona-style: snappy, colorful, opinionated. This is allowed to have personality.

## UX Invariants

Behavioral contracts the test suite verifies.

| Invariant | Description |
|---|---|
| **No drag dead zones** | All screen area in the main view resolves to a drop target during drag. Dropping anywhere produces a deterministic result. |
| **Cancel = original position** | The only way to cancel a drag is to drop the item on its original location. There is no "press Escape to cancel" (dnd-kit default). |
| **Keyboard focus follows visual order** | ↑/↓ keys navigate items in the same order they appear on screen (`flatDayOrder` / `flatHoldingOrder`). |
| **Time parsing is explicit** | Ambiguous time strings (e.g. `"3:00"` without AM/PM) are rejected, not guessed. |
| **startTime survives structural moves** | Moving an item to a new division or nesting it does not clear its `startTime`. Only `moveItemToHolding` clears it. |
| **Empty item + Backspace = delete** | An item with no text is deleted on Backspace, and focus moves to the previous item. |
| **Enter splits or creates** | Enter at end = new sibling below (children stay on the original). Enter mid-text = split at cursor; the suffix text **and the current item's children** move down to the new item (original left childless). Enter at start of a non-empty item = new empty sibling above (`createBefore`), pushing the current item and its children down. New sibling inherits the current item's type (task→task, note→note). Exception: Enter in a block header creates a task child. |
| **Tab is cross-band-blocked** | At the top level of a day, Tab (indent) only works if the item and its preceding sibling share the same `division`. |
| **Item appears exactly once** | No item ID can appear in more than one inbox's `items`, in both an inbox and any `DayData.items`, or in two different days. |

## Day Export / Import (Phase 9) — UI-deprecated

A day's items can be exported to a date-decoupled file and imported into any day on any instance (the migration path off `sampleData.ts`, and the way to move local data into the deployed app). **As of Phase 20 this is no longer surfaced in the header UI** (unused since the backend sync shipped — see [Vacuum](#vacuum-phase-20)) — the mechanism below still exists in `store.ts` and is documented for reference.

- **Format** — `DayTemplate` (`types.ts`): `{ hissycalDayTemplate: 1, items: CalendarItem[] }`. Version-stamped marker; holding items are not included (holding is not date-scoped).
- **Export** (`exportDay` in `store.ts`) — downloads the selected day's `items` as `hissycal-day-<date>.json`.
- **Import** (`importDayItems` in `store.ts`) — **appends** the file's items to the *currently-selected* day (creating it if absent). Every id is regenerated via `cloneItemsWithNewIds` (`utils.ts`, `import-<uuid>` ids) so imports never collide with existing items. `parseDayTemplate` (`utils.ts`) validates the file shape before import; invalid files are rejected with an alert.
- Imported items carry their original `division`/`startTime`; a `division` id unknown on the target device falls into the Anytime band (existing safety net).

## Backend (Phase 9; ported to FastAPI in Phase B1)

A FastAPI backend (`backend/`, SQLAlchemy + Postgres; originally Django/DRF, ported 1:1 in Phase B1 as groundwork for real auth in B2) persists state server-side so the app can be dogfooded online.

- **State-document model** — one `CalendarState` row holds the whole `AppState` as a JSON(B) column (`data`), keyed by a constant `"default"` (the `key` column is kept so multi-user can later derive it from the authenticated user). No table normalization of the item tree; the server mirrors the localStorage blob. The table keeps its Django-era name (`state_calendarstate`) so the B1 port needed no data migration.
- **API** — `GET /api/state` → `{ data, updated_at }`; `PUT /api/state` with `{ data, base_updated_at, force }` upserts the row under **optimistic concurrency**. The client must echo back the `updated_at` it last saw as `base_updated_at`; if the stored row has advanced past it (another device wrote in between), the PUT is rejected with **`409 Conflict`** carrying the current `{ data, updated_at }` instead of silently clobbering it. A missing/empty base when a row already exists also 409s (an unsynced client must not stomp server state). `force: true` bypasses the check (the "keep mine" overwrite). No cookies/CSRF — pure token auth.
- **Auth** — a single shared secret in the `API_TOKEN` env var; the client sends `Authorization: Token <secret>` (or `X-API-Key`). No DB users/login. The token is entered once in the UI and stored in `localStorage['hissycal-api-token']`, never baked into the JS bundle.
- **Hosting** — Render single service: the backend serves the built SPAs (straight from their `dist/` dirs at `/static/`) and the API on one origin + managed Postgres.
- **Settings sync (Phase 11-B).** The synced document carries a `settings` block — `{ divisions, categories, dayStartHour }` — so the Settings panel config follows the user across devices. Edits to any of the three fire the same debounced PUT as item edits, and hydration adopts the server's settings into `useSettings` (via setters threaded through `useCalendarStore(settings)`). `settings` is **optional** in the document for back-compat: a pre-Phase-11-B blob has none, in which case the client keeps its local settings and pushes them up on the next PUT. **Theme stays device-local** (`hissycal-prefs-v1` still holds it) — dark on phone / light on desktop is intentional and never synced.
- **Client sync** (`api/state.ts` + `store.ts`) — opt-in via build-time `VITE_API_URL`. When enabled: render instantly from the localStorage cache, then `GET /api/state` on mount and hydrate (`selectedDate` still reset to today); a null response keeps the empty state (no sampleData). Every change writes the localStorage cache and, once hydrated, a **debounced (~800ms) PUT**. A guard prevents PUTs before the initial GET resolves (so the empty default never clobbers server data); GET failures fall back to the cache. When `VITE_API_URL` is unset, the app is local-only and seeds from `sampleData`.
- **The synced document is content + settings, not view-state.** Item content plus the `settings` block (above) make up the PUT payload; per-day division snapshots (`DayData.divisions`, Phase 14) ride inside `days` as ordinary content — no migration, no API change, and they participate in the 409 conflict flow like any item edit. The inbox list (`inboxes`, Phase 19) is likewise synced content; `activeInboxId` is view-state (see [Inboxes](#inboxes-phase-19)). Per-item `history` (Phase 21) is ordinary content too — it rides inside each item alongside `text`/`state`/etc., needing no dedicated migration or API change (an old client simply never reads or writes the field; a pre-Phase-21 item synced down just has no `history` key). View state (`expanded`, `selectedDate`, `activeInboxId`) is stripped (`stripViewState`) and kept device-local — so collapsing a bullet, changing day, or switching inboxes on one device never syncs to (or clobbers) another. PUTs are skipped entirely when only view-state changed. On hydrate, the device's `expanded` map is re-applied onto the server's content (`collectExpanded`/`applyExpanded`); items with no local state (a fresh session/device) **default to expanded** so hydrated content is shown rather than hidden. This also matches the eventual normalized/row-sync shape (see [Collaboration & sync evolution](PLAN.md)).
- **Item ids are globally-unique UUIDs** (`newId(prefix)` → `<prefix>-<uuid>` in `utils.ts`), used by `createItem`/`addItemToDivision`/`addHoldingItem`/import. Not `Date.now()` — UUIDs are collision-free and merge-safe, a prerequisite for any future multi-device/CRDT sync.
- **Refresh (`store.refresh()` + `refreshing`).** Re-fetches the server document on demand: flushes any pending debounced PUT first (so newer local edits aren't clobbered by stale server data), then `GET`s and re-applies via the shared `applyServerData` (re-applies device-local expand state and **keeps the currently-viewed date**, unlike the mount hydrate which resets to today). No-op when the backend is disabled. Triggered three ways: (1) **auto on foreground** — a `visibilitychange→visible` listener re-fetches whenever the app returns to the foreground (PWA reopen, tab switch); (2) **on reconnect** — a `window 'online'` listener re-fetches and flushes unsynced edits the moment the connection returns; (3) **pull-to-refresh** — in `DayView`, native non-passive touch listeners on the scroll container detect a downward pull from the top (skipped during a dnd drag, threshold ~60px damped) and call `refresh()`. (1) and (3) exist because iOS standalone PWAs (added to home screen) have no browser chrome and thus no native pull-to-refresh or address-bar reload.
- **Unstable-connection behavior & the unsynced indicator (`store.unsynced`).** The app is offline-first: reads fall back to the localStorage cache (swallowed GET failures) and every edit always writes the cache. Saves go through one `flushSave` used by every trigger; it advances `lastSyncedRef` (the "in sync" marker) **only on a successful ack**, so a swallowed network failure stays dirty and the next edit / reconnect / foreground refresh retries it — nothing is lost because each PUT carries the whole document. A `savingRef` serializes PUTs so concurrent triggers (timer + `online` + foreground) can't race into a phantom 409. While local content differs from what the server acked, `store.unsynced` is true and `App.tsx` shows a small amber "Unsynced" hint (a pill on desktop, a dot on the overflow menu); the conflict banner supersedes it. The **diverged alert is connection-gated by construction** — it only fires on an actual `409`, so offline you never see one; if another device wrote while you were offline, the first successful PUT after reconnecting surfaces it then.
- **Offline boot reconcile (`serverSeenRef`).** A null PUT base normally means "clean server, safe to PUT"; but a null base caused by an *offline boot* (the mount GET never landed) would make the server `409` a first save as a phantom conflict. `serverSeenRef` (true once any GET resolves) distinguishes the two. On reconnect, `refresh` skips the pre-flush when the server was never seen and instead reconciles the fetched data against local: with **no offline edits** it adopts the server copy; with offline edits and server data present it surfaces a real conflict for the user to resolve (load/keep) rather than silently clobbering either side.
- **Offline app-shell (`frontend/public/sw.js`).** A hand-rolled service worker makes the *page itself* load offline (after one online visit), complementing the offline-first data layer above. Strategy: navigations are network-first with a cached-shell fallback (a fresh deploy is picked up online, the app still boots offline); `/static/*` (hashed, immutable) is cache-first (and self-populates on first controlled load); `/api/*` is never touched (the store owns sync). Registered **prod-only** from `main.tsx` (in dev it would fight Vite HMR, and assets aren't under `/static/` there). It's hand-rolled rather than `vite-plugin-pwa` because the bundle is served under `/static/` while a SW only controls URLs beneath its own path — so the backend serves `sw.js` from the **origin root** (`app/main.py` → `/sw.js`, `Service-Worker-Allowed: /`, `Cache-Control: no-cache`) to give it `/` scope. The `manifest.webmanifest` (PWA install metadata, `scope`/`start_url` = `/`) can ride under `/static/` since a manifest's own URL doesn't constrain scope.
- **Conflict handling (`store.conflict` + resolvers).** The store tracks the last server `updated_at` (`serverUpdatedAtRef`) and sends it as the PUT base. When a PUT comes back `409` (another device wrote in between), the store stores the server's current state in `conflict` and **pauses auto-save** (no further PUTs fire) so the two divergent versions can't overwrite each other. `App.tsx` renders a banner offering: **Load latest** (`resolveConflictLoadLatest` — adopt the server copy via `applyServerData`, discarding this device's unsaved edits) or **Keep mine** (`resolveConflictKeepMine` — `force` PUT this device's state over the server). A pull-to-refresh while a conflict is open behaves as Load latest. This is the optimistic-concurrency stop, not a merge — the tree's concurrent moves/deletes make automatic merge a CRDT problem (see Stage 1 in [Collaboration & sync evolution](PLAN.md)); the 409 turns silent cross-device data loss into a visible, recoverable choice.
