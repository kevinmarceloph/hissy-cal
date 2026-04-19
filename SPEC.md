# HissyCal — Product Spec

> Last updated: 2026-04-10 (Phase 1d complete)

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

| Field | Description |
|---|---|
| `text` | The item's content. Free-form, supports `#tags` |
| `children` | Nested sub-items (bullet points within the item) |
| `scheduledTime` | Exact time on the timeline, e.g. `"09:00"` |
| `durationMinutes` | How long it lasts. Default 30 min. Snaps to 15-min increments |
| `timeframe` | Loose bucket: AM / PM / Evening / BeforeSleep / OnWakeup |
| `holding` | In the Holding Area — not yet scheduled |
| `state` | `todo` → `doing` → `done` |
| `priority` | `0` = normal, `1` = `!`, `2` = `!!` |
| `modeId` | Which Mode context this item belongs to |

An item can be in exactly one of three locations: **scheduled** (has `scheduledTime`), **loose** (has `timeframe`), or **holding**.

### Time Block

A time slot on the vertical timeline. Slots **expand vertically** to fit however many items they contain — there are no fixed-height dead zones. The zebra-stripe concept is deferred; zone backgrounds (Mode colors) provide sufficient rhythm for now.

When a slot is dense, this is intentional and useful: it prompts you to either accept the density or spread things out.

### Duration Line

A colored vertical bar on the **left edge** of an item. The line spans the full **visual height** of the item — including any note text and expanded children — so the line visually brackets the entire block. Duration information is communicated separately via an end-time label for longer items.

- Color comes from the item's `modeId` (its context color), not necessarily its parent zone.
- When multiple items share the same start time, their lines stack left-to-right with **visible spacing between them** (not overlapping) so each line is clearly legible. The gutter is wide enough to accommodate several stacked lines.
- The **resize drag handle** lives at the **bottom tip of the duration line**. Dragging it extends or shrinks `durationMinutes` (snaps to 15-min increments). A dashed ghost line shows the preview.
- **End-time label:** items with `durationMinutes ≥ 60` show a small start–end timestamp below the item text (e.g. "9 AM – 4:30 PM" for the Cubao trip, "12 AM – 5:30 AM" for Sleep).
- Done items show a gray, dimmed line.
- Items with a "fuzzy" end time (future feature) show the line fading out at the bottom.

### Block (formerly "Zone")

A **named context block** that groups a stretch of the day. Blocks are **per-day** — two different days can have completely different block configurations. Examples: Wakeup, Morning Routine, Trip, Work, Focus Zone, Wind-Down.

- Each block has a start time, approximate end time, background color, and left accent bar.
- Blocks can be moved or resized by drag (future). For now they have fixed times per day.
- Items within a block inherit its color for their duration lines, unless the item has its own `modeId` override (e.g. a Housework item inside a Work block shows a green line).
- Some blocks (Sleep, Driving) collapse to a single faded bullet rather than a detailed list.
- Blocks can be either **time blocks** (bound to a clock range) or **category lists** (a named group of items without a specific time, e.g. "Personal Projects").
- Blocks map onto GTD context lists and Apple Focus modes. (Integration: future.)
- **Implementation:** Blocks are `CalendarItem` objects with `type: 'block'`. They live in `DayData.items[]` alongside task items. Fields: `blockColor`, `blockBgClass`, `startTime`, `endTime`, `children[]`.
- **Time display:** `startTime` and `endTime` are shown combined in the left gutter as `3pm-9pm` (no space). This field is editable — click or press Left from the block title to edit.

### Time-of-Day Bands (AM / NN / PM / EM / MN)

Always-present background bands that provide visual rhythm across the full day, regardless of what zones exist. Think of them as a permanent, non-interactive zebra layer.

| Band | Approximate range | Meaning |
|---|---|---|
| AM | 6 AM – 12 PM | Morning |
| NN | 12 PM – 1 PM | Noon / early afternoon squeeze |
| PM | 1 PM – 6 PM | Afternoon |
| EM | 6 PM – 12 AM | Evening / night (was "Evening") |
| MN | 12 AM – 6 AM | Midnight / night meridian |

These are **not user-configurable** and are never strict drop targets. Items and zones visually float inside whichever band their time falls in. The bands provide orientation when zones aren't defined for a period.

### Loose Placement

Items without an exact scheduled time are "loosely placed" in a band (AM, NN, PM, EM, MN). They appear in the band's section of the day without a specific clock position. This replaces the old Timeframe concept and uses the same AM/NN/PM/EM/MN vocabulary.

### Holding Area

A staging panel for items that exist but aren't scheduled yet. Like the "This Evening" bucket in Things — somewhere to put "fix the car seat covers" without polluting today's actual schedule.

Items in Holding can be dragged onto the timeline (exact time), into a loose timeframe, or left there indefinitely.

### Item Types

Every item has a **type** that determines its bullet marker and behavior:

| Type | Bullet | Behavior |
|---|---|---|
| **Event** | ● round dot | The default. Represents a calendar event or activity. Bullet gets a faint outer ring when it has collapsed children. |
| **To-Do** | ☐ checkbox | A task to complete. Can be checked off (strikethrough). Activates when text starts with `[ ] `. |
| **Note** | — dash | Free-form text, not a task. No done state. Good for sub-notes, observations, numbers. |

A three-dot menu appears to the **left** of the bullet on hover. The first item in that menu is a horizontal type-picker (Event / To-Do / Note). This is also how Workflowy exposes its bullet/to-do toggle.

Nesting depth is **infinite** (Workflowy model), but not everything in a nesting tree is necessarily a task — a note sub-item lives inside an event parent without implying it should be checked off.

### Tags (`#tag`)

Typing `#` opens an inline tag pill. Tags enable cross-day filtering: searching `#KMU` shows all items tagged with that context across any date. (Implementation: future.)

---

## Use Cases

### 1. Drag item to a different time
Move a meeting from 2pm to 3pm by dragging it to the 3pm slot. The duration line follows.

### 2. Resize item duration
Hover an item to reveal a drag handle at the bottom of its duration line. Drag down to extend (snaps to 15-min), drag up to shorten.

### 3. Reorder items within the same slot
Two tasks at 9am — drag one above the other to change visual order without changing their scheduled time.

### 4. Promote from Holding to timeline
Drag "Write next renovation check" from the Holding sidebar to the 3pm slot. It gains a scheduled time and shows up on the timeline with its `!!` badge.

### 5. Move to a loose timeframe
Drag "Review tomorrow's schedule" to the Evening zone. It leaves the timeline and sits in the Evening bucket — still committed, just not clock-pinned.

### 6. Send back to Holding
Drag any scheduled item back to the Holding sidebar to unschedule it.

### 7. Nested bullets
Click the expand arrow on "Breakfast" to reveal sub-items (Coffee, Read news). Sub-items don't have their own duration lines — they belong to the parent item's block.

### 8. Cycle item state
Click the checkbox to cycle: `todo` → `doing ▶` → `done ✓`. Done items get a strikethrough. A meeting that was scheduled for 30 min but ended in 5 — mark it done and feel satisfied.

### 9. Priority badges
`!!` = urgent (red), `!` = elevated (orange). Visible at a glance in both the timeline and Holding.

### 10. Backfill / akrasic bankruptcy (future)
Lost a whole afternoon to the void? Mark a period as "lost" — it collapses to a single greyed-out bullet. No long empty stretches, no shame spiral. Just move on.

---

## Visual Design Principles

1. **Bullet list first.** The primary interface is a list, not a grid. Time axis and zone backgrounds provide structure without imposing dead space.
2. **No dead zones.** Rows expand to fit their content. Empty time is simply absent from the list.
3. **No distinction between items and sub-items.** Nesting is a relationship, not a type. Dragging a child item out promotes it. Dragging onto another item nests it. (Workflowy model.)
4. **Item type determines the bullet marker.** Event = dot, To-Do = checkbox, Note = dash. Three-dot context menu on hover selects type.
5. **Bullets as drag handles.** The bullet is the primary drag affordance. No separate drag-handle chrome.
6. **Color encodes context.** Zone colors communicate which life-context you're in. An item's `modeId` can override the zone color for its duration line (e.g. a housework item inside a work zone shows a green line).
7. **Duration lines span visual height.** The line brackets the full rendered block — notes and children included. An end-time label communicates actual duration for long items.
8. **AM/NN/PM/EM/MN are permanent background bands**, not drop targets. They're always visible and provide day-wide orientation.
9. **Zones are per-day.** Two days can look completely different. Zones are named context blocks, not global templates.
10. **Every pixel in the main view is a potential drop target.** No dead zones in the drag surface.
11. **Done should feel good.** Micro-satisfaction from checking off a short meeting matters. Animate it.
12. **Game UI inspiration.** Persona-style: snappy, colorful, opinionated. This is allowed to have personality.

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
- **Layout:** bulleted-list-first, rows expand to content, no fixed-height dead zones, zebra deferred
- **Bullets not checkboxes:** Workflowy-style dot; click = done / strikethrough
- **Flat nesting:** dragging a sub-item out promotes it to top-level; dragging an item onto another makes it a sub-item
- **Holding area:** reorderable; Workflowy-style drop zone to nest items into each other
- **Multi-day:** multiple day pages; sample data = April 8 (Cubao day trip) + April 7

### Phase 1c — Visual & UX Polish (2026-04-08)
- **Duration lines span full visual height** of item (including notes and expanded children)
- **Bullet size = line width** (small, consistent dot)
- **End-time labels** for items ≥ 60 min ("9 AM – 4:30 PM")
- **Scroll-to-now** on load (finds the zone containing current time and scrolls into view)
- **Now indicator** inserted inline in the list (not pixel-positioned)
- **Holding Area:** renamed, no subtitle, no box chrome, bullet = drag handle, no self-nest zone, draggable sub-items
- **Resizable Holding Area** sidebar (drag the left edge)
- **Time-of-day bands** renamed: AM / NN / PM / EM / MN (EM replaces Evening)

### Phase 1d — D&D Unification ✅ (2026-04-10)
- **Block as Item Type:** `Zone` interface retired; zones are now `type: 'block'` `CalendarItem`s living in `DayData.items[]`
- **Unified D&D:** `HoldingArea` uses the same `CalendarItemComponent` + `SplitDropZone` as day blocks — no special `source: 'holding'` code path
- **SplitDropZone in holding:** "beside" reorders in holding list; "inside" nests into holding item

### Phase 2 — Keyboard + Editing ✅
- **Click text to edit** inline (I-beam cursor, `contenteditable`)
- **Arrow keys** navigate between items (up/down, ignoring nesting level — Workflowy model)
- **Cmd+Enter** marks done and moves to next item
- **Tab** indents item (becomes child of previous sibling; no-op if no valid parent)
- **Shift+Tab** dedents item (promotes out of nesting; placed after the full nested block)
- **Enter** creates a new item below
- **Backspace on empty** deletes item
- **Expand/collapse arrow** always visible to the left of the bullet (▶ / ▼, animated)
- **Item type picker** — three-dot menu left of bullet on hover; horizontal picker: Event / To-Do / Note

### Phase 2b — Time Entry ✅
- **Inline time prefix parsing**: typing `3pm `, `3pm-9pm `, or `- 9pm ` at the start of an item's text field auto-extracts the time and sets `scheduledTime` / `startTime`+`endTime` on space
  - Explicit AM/PM required for hours 1–12; unambiguous 24-hr (13–23) accepted without suffix
  - Bare `3:00` without AM/PM is rejected
- **Combined time field** (`TimeField`): replaces the static read-only time gutter in both task rows and block headers
  - Blocks show `startTime-endTime` combined (e.g. `3pm-9pm`); tasks show start only unless duration > 60 min
  - Click to edit; Left arrow from position 0 of text navigates into it; Right arrow returns to text
  - Enter/blur commits; Escape discards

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

### Target Component Structure

```
src/
  types.ts              ← CalendarItem (type: 'task'|'block'), DayData, AppState, Division
  utils.ts              ← timeToMinutes, formatTime, computeEndTime  (shared; no duplication)
  sampleData.ts         ← demo state
  store.ts              ← useCalendarStore: all state + all actions
  context/
    ItemCallbacks.tsx   ← React context: onToggleDone, onToggleExpanded, onEdit,
                           onResizeStart, ghostExtensions, activeDragId, overItemId, nestTargetId
  App.tsx               ← DndContext, drag handlers, ItemCallbacks provider, layout shell
  components/
    DayView.tsx         ← division grouping, scroll-to-now, now-zone detection
    Division.tsx        ← band wrapper (AM/NN/PM/EM/MN), division-level loose items
    BlockItem.tsx       ← block header, drop lines, now indicator, children list
    CalendarItem.tsx    ← drag shell; dispatches to BlockItem for type:'block',
                           or ItemRow + children loop for type:'task'
    ItemRow.tsx         ← header row: bullet (done toggle), time label, text / inline edit
                           input, priority badge, expand toggle
    SplitDropZone.tsx   ← shared "beside / inside" dual-target drop zone
    DurationLine.tsx    ← colored bar, start/end time labels, resize handle, ghost extension
    HoldingArea.tsx     ← holding panel, SortableContext, CalendarItemComponent + SplitDropZone
```

### Key Design Rationales

**`ItemCallbacks` context** eliminates prop drilling through the layout stack. Currently every new item action (delete, tag, type-change, etc.) requires threading props through App → DayView → Division → ZoneBlock → CalendarItem — five files. With the context, only two files change: `store.ts` (new action) and `ItemRow.tsx` (new UI trigger). Layout components become purely structural.

**`ItemRow.tsx` split** keeps `CalendarItem.tsx` focused on structural concerns (drag, gutter, connector line, children loop) while `ItemRow.tsx` owns the visual header. Changes to how items look (new bullet styles, editing UX, priority display) don't touch drag/layout logic.

**`utils.ts`** prevents `timeToMinutes` and `formatTime` from being redefined in every file that needs time math.

---

## Open Questions

- **Nesting depth:** Decided → infinite (Workflowy model). Notes on when to limit depth per item: future.
- **Time resolution exceptions:** 25-minute meetings are real. Snap to 15-min for now; revisit.
- **Zone architecture across days:** Each day has its own zone config. How to efficiently copy/template zones across days? "Copy from yesterday" button? Global zone templates as defaults?
- **Multi-location days (like Yesterday):** WC/CF (Laguna) and HP (QC) are effectively different contexts with different schedules. Could represent as separate zones or as a location switch event in the list. Unresolved.
- **Category zones vs. time-block zones:** Sometimes a zone is "Focus Zone" (time block, 3hrs) and sometimes it's "Personal Projects" (category list, no specific time). Should these be the same type of object? Can a category zone have items that span across days?
- **AM/NN/PM/EM/MN as permanent background vs. loose-placement targets:** Confirmed — they are always-present background bands. Items placed "loosely" in EM sit in the EM section without a specific clock time.
- **Every pixel = drop target:** The whole main view should be a valid drag surface. Still need to work out the logic for what time a drop between zones / at the end of a zone implies.
- **Why did Kevin stop using Workflowy?** (Design research. Archive weight? Lack of restrictions? Mode-switching? Solve that here.)
