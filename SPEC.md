# HissyCal — Product Spec

> Last updated: 2026-04-20 (Phase 2c complete; all-items-loose principle; startTime unified; divisions user-specified)

## Core Principle: All Items Are Loose

**Times are display metadata, not location locks.** An item's `startTime` and `division` communicate *when* it is intended to happen, but they carry no automatic enforcement. Two items can have conflicting times. A block's `startTime` does not constrain where its children appear. Conflicts are surfaced visually (red label + warning icon) and resolved manually by the user — never automatically by the app.

This means:
- There is no concept of "scheduling" that moves an item into a different bucket. All items exist in a flat tree; their `startTime`/`division` fields are annotations, not placements.
- The only distinction that matters for rendering is: is the item in `holdingItems`, or in a `DayData.items` tree? Everything in a day is a day item. Where on that day it *appears* is determined by `division` and `startTime`.
- `moveItemToHolding` is the only action that clears `startTime` and `division`. All other moves (to a different division, into a block, etc.) preserve those fields.

---

## Vision

Google Calendar is clunky. Drag-and-drop is finicky, the default duration is almost never useful, and overlapping events turn into squished boxes that are hard to read. Most people end up not really using their calendar — they use it as a read-only appointment list, not as a planning tool.

HissyCal reimagines the calendar as a **nestable bullet list with a time axis**: items are bullet points first, scheduled events second. The interface should feel as fast as typing in Workflowy, as expressive as a pen-and-paper planner, and as satisfying as checking things off a to-do list.

Long-term bets:
- Becoming the default personal calendar for ADHD/productivity-aware users
- Shared calendars + appointment booking (the "social" layer — think Calendly built-in)
- Deep OS integration: Apple Focus modes, location context, sleep/driving detection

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
| `state` | `'todo' \| 'doing' \| 'done'` | Task completion state |
| `priority` | `0 \| 1 \| 2` | 0 = normal, 1 = `!`, 2 = `!!` |
| `expanded` | `boolean` | Whether children are visible |
| `startTime` | `string?` | Start time (shared by tasks and blocks), e.g. `"09:00"` |
| `endTime` | `string?` | End time (shared by tasks and blocks). Optional; displayed when set |
| `division` | `string?` | Loose visual band placement (division ID). Preserved on structural moves |
| `blockColor` | `string?` | Accent color (blocks only) |
| `blockBgClass` | `string?` | Tailwind bg class (blocks only) |

See [Core Principle](#core-principle-all-items-are-loose) — `startTime` and `division` are display annotations, not locations. The only structural distinction is day vs. holding.

### Time Block

A named context block grouping a stretch of the day. Blocks are `CalendarItem` objects with `type: 'block'`. They live in `DayData.items[]` alongside task items alongside loose tasks.

- Each block has `startTime`, `endTime`, `blockColor`, and `blockBgClass`.
- Items within a block are its `children[]`.
- **Time display:** `startTime` and `endTime` shown combined in the left gutter as `3pm-9pm`. Click or press Left from the block title to edit.
- Past/done blocks show a diagonal stripe background.
- Children whose `startTime` falls outside the parent block's window show a conflict warning (red time label + ⚠).
- The now line and past-stripe visual indicators for divisions are described in the Divisions section. Block-level now/past indicators are a future Phase 6 item.

### Duration Line

> The full Duration Line concept (vertical time dimension, dot-to-line expansion, height-proportional to duration) is currently simplified. The detailed spec for this visual system has been moved to PLAN.md (Phase 6) for future implementation.

Currently: items show a bullet dot on the left. Blocks show a vertical accent bar spanning their full height. A time label appears for items with a `startTime`; an end-time label appears when `endTime` is also set. End time can be edited by clicking the end-time label; there is no drag resize handle.

### Divisions (Time-of-Day Bands)

The day is organized into **named divisions** that render as background bands providing visual rhythm. Divisions are always visible and always act as drop targets.

**Divisions are 100% user-specified** — name, color, ordering, and start/end times are all configurable. The default set is:

| Division ID | Name | Color |
|---|---|---|
| `morning` | Morning | Emerald |
| `noon` | Noon | Amber |
| `afternoon` | Afternoon | Blue |
| `twilight` | Twilight | Orange |
| `evening` | Evening | Violet |
| `midnight` | Midnight | Slate |
| `graveyard` | Graveyard | Slate (darker) |

Each division has an optional **start/end time** used for two visual indicators:
- **Now line** — a red line inserted inline when the current clock time falls within a division's window.
- **Past stripe** — a diagonal stripe background applied to divisions whose end time has passed for today.

These division times do **not** imply anything about items placed in them. An item in "Morning" with a `startTime` of `"14:00"` is not a conflict — it's user-annotated data. Division time ranges are purely for the visual indicators.

The division list is ordered. `Cmd+Shift+↑/↓` moves items across division boundaries in this order. Items with no `division` fall into an "Anytime" band beneath all named divisions.

**Future (Phase 7):** User-editable division config (add/remove/reorder/rename/recolor divisions, set start/end times, configure day-start hour). Use case: a graveyard-shift worker might want Afternoon first, define a "Work" block spanning 9 PM–6 AM (30:00), and set their day to start at 2 PM.

### Loose Placement

All items are "loose" — there is no pinned or scheduled mode. An item's `startTime` and `division` are both optional annotations that influence where it appears visually, but neither locks it to that position. An item in the Morning division with `startTime: "09:00"` is displayed at the top of the Morning band with a time label; nothing prevents another item from also having `startTime: "09:00"`. The user resolves conflicts manually.

- Moving an item to a new division sets `division` but preserves `startTime`.
- Nesting an item into a block preserves both `startTime` and `division`.
- Only `moveItemToHolding` clears `startTime` and `division` (the item is removed from the day entirely).

### Holding Area

A staging panel for items that exist but aren't scheduled yet. Like the "This Evening" bucket in Things — somewhere to put "fix the car seat covers" without polluting today's actual schedule.

Items in Holding can be dragged onto the timeline (exact time), into a loose division, or left there indefinitely. Holding items support full nesting via `SplitDropZone`.

### Item Types

Every item has a **type** that determines its bullet marker and behavior:

| Type (code) | UI label | Bullet | Behavior |
|---|---|---|---|
| `task` | To-Do | ☐ checkbox | Can be checked off (strikethrough + done state) |
| `note` | Note | — dash | Free-form text. Has done state (strikethrough) |
| `block` | Block | ▌ accent bar | Named context container with start/end time and children |

A context menu appears on hover. The first item is a horizontal type-picker. Typing `# `, `- `, or `* ` at the start of a new item's text auto-converts type on space.

Nesting depth is **infinite** (Workflowy model). A note sub-item inside a task parent does not inherit the task's checkable behavior.

### Tags (`#tag`)

Typing `#` opens an inline tag pill. Tags enable cross-day filtering. (Implementation: future.)

---

## Use Cases

Each use case includes acceptance criteria for automated testing.

### UC-1: Drag item to a division band
Move an item from Holding or another division into a named band (e.g. Morning).

**Acceptance criteria:**
- Item appears in destination division
- Item is removed from source (Holding or original division)
- `division` field set to target division ID
- `startTime` preserved if item had one
- **Test type:** E2E (Playwright) — requires real drag coordinates

### UC-2: Schedule item to an exact time
Drag or type-prefix an item to pin it to a clock slot (e.g. 9:00 AM).

**Acceptance criteria:**
- `startTime` set to `"HH:MM"` format
- Item appears in the block whose time window contains that slot, or in the correct division
- Duration line renders
- **Test type:** Store unit test for `moveItemToSlot`; E2E for drag

### UC-3: Set item end time
Click the end-time label (or type an end time via prefix) to set or adjust `endTime`.

**Acceptance criteria:**
- `endTime` updated via `setItemTime`
- End-time label reflects new value
- **Test type:** Store unit test for `setItemTime`; Component test for TimeField

### UC-4: Reorder items within the same division
Drag one item above another in the same band to change visual order without changing time.

**Acceptance criteria:**
- Order in `DayData.items[]` changes
- `startTime` and `division` of both items unchanged
- **Test type:** Store unit test for `reorderDivisionItems`; E2E for drag

### UC-5: Promote from Holding to timeline
Drag item from Holding sidebar to a division band or exact slot.

**Acceptance criteria:**
- Item removed from `holdingItems`
- Item added to selected day's `items`
- `startTime` or `division` set appropriately
- **Test type:** Store unit test for `moveItemToSlot` / `moveItemToDivision`; E2E for drag

### UC-6: Send item back to Holding
Drag any day item to the Holding sidebar.

**Acceptance criteria:**
- Item removed from `DayData.items`
- Item added to `holdingItems`
- `startTime` and `division` cleared
- **Test type:** Store unit test for `moveItemToHolding`; E2E for drag

### UC-7: Nest items
Drag one item onto another to create a parent-child relationship. Tab to indent into previous sibling.

**Acceptance criteria:**
- Dragged item becomes last child of target
- Target's `expanded` set to `true`
- Item is removed from its original position
- Tab (keyboard): item becomes child of immediately preceding sibling in same division
- Cross-division indenting: blocked at top-level (items must share `division` to indent)
- **Test type:** Store unit test for `nestItemInto`, `indentItem`; E2E for drag

### UC-8: Dedent item
Shift+Tab promotes a nested item out of its parent.

**Acceptance criteria:**
- Item becomes next sibling of former parent in the sibling list
- Inherits parent's `division` if it had none
- **Test type:** Store unit test for `dedentItem`

### UC-9: Keyboard creation and deletion
Enter creates a new sibling below. Backspace on empty item deletes it.

**Acceptance criteria:**
- Enter at end of text: new empty item inserted below, focus moves to it
- Enter mid-text: text splits at cursor; suffix becomes new item's text
- Backspace on empty item: item removed, focus moves to previous item
- Cmd+Delete: always deletes regardless of content
- **Test type:** Component test (ItemRow keyboard events)

### UC-10: Toggle done
Cmd+Enter or click bullet marks item done. Click again resets to todo.

**Acceptance criteria:**
- `state` cycles: `todo` → `done` (clicking done → `todo`)
- Done items show strikethrough text and dimmed duration line
- Block title struck through when done
- **Test type:** Store unit test for `toggleDone`; Component test (Cmd+Enter in ItemRow)

### UC-11: Time entry via prefix
Typing `3pm `, `3pm-9pm `, or `- 9pm ` at the start of an item's text field auto-extracts the time.

**Acceptance criteria:**
- After typing a valid time prefix followed by a space, `startTime` and/or `endTime` are set
- Remaining text becomes the item's text
- Ambiguous times like bare `3:00` are rejected (no AM/PM suffix)
- **Test type:** Unit test for `parseTimeString`, `extractTimePrefixFromInput`; Component test for ItemRow time-prefix behavior

### UC-12: Backfill / akrasic bankruptcy (future)
Mark a period as "lost" — collapses to a greyed-out bullet.

---

## Visual Design Principles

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

---

## UX Invariants

Non-negotiable interaction rules that all code must respect. These are the behavioral contracts that tests verify.

| Invariant | Description |
|---|---|
| **No drag dead zones** | All screen area in the main view resolves to a drop target during drag. Dropping anywhere produces a deterministic result. |
| **Cancel = original position** | The only way to cancel a drag is to drop the item on its original location. There is no "press Escape to cancel" (dnd-kit default). |
| **Keyboard focus follows visual order** | ↑/↓ keys navigate items in the same order they appear on screen (`flatDayOrder` / `flatHoldingOrder`). |
| **Time parsing is explicit** | Ambiguous time strings (e.g. `"3:00"` without AM/PM) are rejected, not guessed. |
| **startTime survives structural moves** | Moving an item to a new division or nesting it does not clear its `startTime`. Only `moveItemToHolding` clears it. |
| **Empty item + Backspace = delete** | An item with no text is deleted on Backspace, and focus moves to the previous item. |
| **Enter splits or creates** | Enter at end = new sibling below. Enter mid-text = split at cursor. |
| **Tab is cross-band-blocked** | At the top level of a day, Tab (indent) only works if the item and its preceding sibling share the same `division`. |
| **Item appears exactly once** | No item ID can appear in both `holdingItems` and any `DayData.items`, or appear in two different days. |

---

## Key Architecture Decisions

- **Everything is a `CalendarItem`** — blocks, tasks, and notes share one type, differentiated by `type: 'task' | 'note' | 'block'`
- **Single tree** — `DayData.items[]` holds top-level items; blocks contain their children in `children[]`. Holding is a separate flat list.
- **All items are loose** — `startTime`, `endTime`, and `division` are annotations, not structural placements. No pinning, no enforcement.
- **Unified `startTime`** — tasks and blocks both use `startTime`. `endTime` is optional on both. There is no `durationMinutes` field; end time is always explicit.
- **Holding is a first-class column** — uses the same components and D&D code paths as the day view.
- **SplitDropZone** shared between `BlockItem` and `HoldingArea` — "beside" = place after; "inside" = nest into item.
- **No `Zone` type** — the old `Zone` interface is gone; any `CalendarItem` with `type:'block'` acts as a container.
- **`localStorage` key versioning** — current key: `hissycal-state-v8`. Bump the key on any breaking schema change.

---

## Testing Strategy

### Layers

**Unit tests (Vitest + jsdom)**
- `utils.test.ts` — all pure functions (time formatting, parsing, navigation order)
- `store.test.ts` — all store actions via `renderHook` + `act`
- Target: fast, no I/O, no rendering required

**Component tests (Vitest + @testing-library/react + @testing-library/user-event)**
- `ItemRow.test.tsx` — keyboard behavior (Enter, Backspace, Tab, Cmd+Enter, ↑/↓)
- `BlockItem.test.tsx` — time field editing, conflict detection
- Target: verify DOM updates and event-driven state changes

**E2E tests (Playwright — future phase)**
- Drag-and-drop flows (UC-1 through UC-6)
- "No dead zones" drag surface validation
- Visual regression snapshots
- Why Playwright: dnd-kit uses real pointer coordinates; jsdom has no layout engine so drag targets always have zero dimensions, making unit/component drag simulation unreliable.

### Test file locations
```
frontend/src/
  utils.test.ts
  store.test.ts
  components/
    ItemRow.test.tsx
    BlockItem.test.tsx
```

### Setup
- Runner: Vitest (Vite-native; zero config overlap with the build)
- Environment: jsdom
- Matchers: @testing-library/jest-dom
- Config: `frontend/vitest.config.ts`
- Scripts: `npm test` (watch), `npm run test:run` (CI)

---

## Roadmap

### Phase 1 — Frontend POC ✅ (2026-04-08)
- Vite + React + TypeScript + dnd-kit + Tailwind
- Day view with mode zones and 15-min slots
- Drag items between slots, to/from Holding, to/from loose timeframes
- Resize duration via drag handle
- Nested bullet points (expand/collapse)
- Item state cycling (todo/doing/done)
- Priority badges
- Current-time red line
- localStorage persistence + JSON export

### Phase 1b — POC Revamp ✅ (2026-04-08)
- **Duration lines:** spaced (not overlapping), resize handle at line tip, ghost drop zone on move and resize
- **Layout:** bulleted-list-first, rows expand to content, no fixed-height dead zones
- **Bullets not checkboxes:** Workflowy-style dot; click = done / strikethrough
- **Flat nesting:** dragging a sub-item out promotes it to top-level; dragging an item onto another makes it a sub-item
- **Holding area:** reorderable; Workflowy-style drop zone to nest items into each other
- **Multi-day:** multiple day pages; sample data = April 8 (Cubao day trip) + April 7

### Phase 1c — Visual & UX Polish ✅ (2026-04-08)
- **Duration lines span full visual height** of item (including notes and expanded children)
- **Bullet size = line width** (small, consistent dot)
- **End-time labels** for items ≥ 60 min
- **Scroll-to-now** on load
- **Now indicator** inserted inline in the list
- **Holding Area:** renamed, sidebar, resizable

### Phase 1d — D&D Unification ✅ (2026-04-10)
- **Block as Item Type:** zones are now `type: 'block'` `CalendarItem`s in `DayData.items[]`
- **Unified D&D:** `HoldingArea` uses the same `CalendarItemComponent` + `SplitDropZone` as day blocks
- **SplitDropZone in holding:** "beside" reorders; "inside" nests

### Phase 2 — Keyboard + Editing ✅
- **Click text to edit** inline (`contenteditable`)
- **Arrow keys** navigate between items (Workflowy model)
- **Cmd+Enter** marks done and moves to next item
- **Tab / Shift+Tab** indent / dedent
- **Enter** creates a new item below (or splits mid-text)
- **Backspace on empty** deletes item
- **Expand/collapse arrow** always visible
- **Item type picker** — context menu, type-prefix shortcuts (`# `, `- `, `* `)

### Phase 2b — Time Entry ✅
- **Inline time prefix parsing**: `3pm `, `3pm-9pm `, `- 9pm ` auto-extracts time on space
  - Explicit AM/PM required for hours 1–12; 24-hr (13–23) accepted
  - Bare `3:00` without AM/PM rejected
- **Combined time field** (`TimeField`): editable in both task rows and block headers
  - Click to edit; Left arrow from position 0 navigates into it; Right arrow returns to text
  - Enter/blur commits; Escape discards

### Phase 2c — Test Suite ✅ (2026-04-20)
- Vitest infrastructure (jsdom, @testing-library/react)
- `utils.test.ts` — full pure-function coverage
- `store.test.ts` — all store action tests
- `ItemRow.test.tsx` — keyboard behavior

### Phase 3 — Multi-day & Navigation
- Scroll up for past days, down for future
- "Lost period" / akrasic bankruptcy marker
- Date switcher view
- Recurring items
- Backfill mode (add items to past dates without a specific time)

### Phase 4 — Tags & Search
- `#tag` inline pill system
- Tag search / filter view
- Tag-based context lists (GTD contexts as tags)

### Phase 5 — Backend & Sync
- User accounts
- Cloud sync (PostgreSQL or similar)
- REST or tRPC API
- Multi-device

### Phase 6 — Social Layer
- Shared family/team calendars
- Appointment booking on your public calendar
- Shared mode visibility ("Kevin is in Deep Work until 12pm")

---

## Frontend Architecture

### Component Structure

```
src/
  types.ts              ← CalendarItem, DayData, AppState, Division
  utils.ts              ← timeToMinutes, formatTime, parseTimeString, DIVISIONS, flatDayOrder
  sampleData.ts         ← demo state
  store.ts              ← useCalendarStore: all state + all actions
  context/
    ItemCallbacks.tsx   ← React context: callbacks + drag state (avoids prop drilling)
  App.tsx               ← DndContext, drag handlers, ItemCallbacks provider, layout shell
  components/
    DayView.tsx         ← division grouping, scroll-to-now, now-zone detection
    Division.tsx        ← band wrapper, division-level loose items + drop target
    BlockItem.tsx       ← block header, drop lines, now indicator, children list
    CalendarItem.tsx    ← drag shell; dispatches to BlockItem (block) or ItemRow+loop (task)
    ItemRow.tsx         ← header row: bullet, time label, text/inline-edit, priority badge
    SplitDropZone.tsx   ← shared "beside / inside" dual-target drop zone
    DurationLine.tsx    ← colored bar and start/end time labels (never rendered directly; only its constants BULLET_SIZE/LINE_WIDTH are imported)
    HoldingArea.tsx     ← holding panel, SortableContext, CalendarItemComponent + SplitDropZone
    TimeField.tsx       ← combined time input (start-end or start-only)
    ItemMenu.tsx        ← context menu (type picker, etc.)
    AddItemRow.tsx      ← "add item" row
```

### Key Design Rationales

**`ItemCallbacks` context** eliminates prop drilling through the layout stack. New item actions require only two changes: `store.ts` (new action) and the component that triggers it.

**`ItemRow.tsx` split** keeps `CalendarItem.tsx` focused on structural concerns (drag, gutter, children loop) while `ItemRow.tsx` owns the visual header.

**`utils.ts`** is the single source of truth for time math and division config. No duplication across components.

---

## Open Questions

- **Time resolution:** 25-minute meetings are real. Snap to 15-min for now; revisit.
- **Zone architecture across days:** Each day has its own zone config. How to efficiently copy/template zones across days? "Copy from yesterday" button? Global zone templates as defaults?
- **Multi-location days:** Could represent as separate zones or as a location switch event in the list. Unresolved.
- **Category zones vs. time-block zones:** Should a "Focus Zone" (time block) and "Personal Projects" (category list) be the same type of object?
- **Every pixel = drop target:** Still need to work out the collision detection logic for drops between divisions or at the end of a division. Playwright tests should validate no dead zones exist.
- **Why did Kevin stop using Workflowy?** (Design research. Archive weight? Lack of restrictions? Mode-switching? Solve that here.)
