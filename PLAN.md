# HissyCal — Implementation Plan

> Last updated: 2026-04-10 (cleanup pre-Phase 3)

## Execution Order

| Phase | Status | Summary |
|---|---|---|
| Phase 0 | ✅ Done | Zone body fully droppable; holding→zone drops work |
| Phase 1 | ⚠️ Partial | SplitDropZone, scoped drop zones, debug overlay done. Un-nesting and holding D&D deferred to Phase 1b. |
| Phase 2 | ✅ Done | Block as Item Type — `Zone` interface retired; zones are `type:'block'` `CalendarItem`s |
| Phase 1b | ✅ Done | Unified D&D — `HoldingArea` uses `CalendarItemComponent` + `SplitDropZone`; no special `source:'holding'` path |
| Phase 3 | ✅ Done | Conflict detection: `startTime` outside parent block's range → red time + ⚠ |
| Phase 4 | ✅ Done | Keyboard navigation + editing (Workflowy-style) |
| Phase 5 | ✅ Done | Time entry — inline prefix parsing, combined time field, Left/Right keyboard nav |

---

## Phase 3 — Conflict Detection

- `startTime` is always user-set; no inheritance from parent block
- If item's `startTime` falls outside its parent block's range → red time label + ⚠ icon
- `moveItemToSlot` extracts item from parent and places as top-level day item when scheduling at a different time

---

## Phase 4 — Keyboard Navigation + Editing (Workflowy-style)

### Goal

Every item in both the day view and holding area is keyboard-navigable. Mouse click focuses an item; keyboard drives everything from there.

### Focus Model

- `focusedItemId: string | null` lives in App state, passed via `ItemCallbacksContext` alongside a `setFocusedItemId` callback.
- Clicking the text area of any item sets focus. Pressing Escape clears it.
- When focused, the item's text field is active and receives key events.
- Focus always follows the *visual* (rendered top-to-bottom) order, not tree depth-first order — i.e. a collapsed item's children are skipped.

### Key Bindings

| Key | Action |
|---|---|
| **↑ / ↓** | Move focus to previous/next item in visual order |
| **Enter** | Create new sibling item immediately below; if cursor is mid-text, split at cursor |
| **Tab** | Indent: make current item a child of the item above it in visual order |
| **Shift+Tab** | Dedent: promote item out of its parent (becomes next sibling of parent) |
| **Cmd+Enter** | Toggle done on focused item |
| **Cmd+Delete** | Delete focused item (with children); focus moves to item above |
| **Escape** | Commit edit, clear focus |

### Visual Order Traversal

Flatten the rendered tree into a list for ↑/↓ navigation:
- Day view: for each division band (MN→EM), first its blocks (DFS: block header, then expanded children recursively), then loose items in that band.
- Holding area: holding items and their expanded children (DFS).
- Cross-area navigation (day ↔ holding) is NOT supported in Phase 4.

A `flatVisualOrder(dayItems, holdingItems): string[]` utility (array of item IDs) can be computed on-demand when needed for ↑/↓.

### Store Actions Needed

| Action | Notes |
|---|---|
| `createItem(afterId, parentId?, text?)` | Inserts empty (or pre-filled) item after `afterId` inside `parentId`; if `parentId` is null, inserts at day top-level |
| `deleteItem(id)` | Removes item + all its children from wherever it lives |
| `indentItem(id)` | Makes item child of the item immediately above it in its current siblings list — same as `nestItemInto(id, prevSiblingId)` |
| `dedentItem(id)` | Promotes item to sibling of its parent — same as `unnestItem(id)` but for day items too (not just holding) |
| `splitItem(id, splitIndex)` | Splits text at `splitIndex`: keeps prefix in original, creates new sibling with suffix |

`indentItem` and `dedentItem` can reuse / generalise `nestItemInto` and `unnestItem` once those are extended to handle day items in addition to holding items.

### `unnestItem` Extension

Currently `unnestItem` only searches `holdingItems`. It needs to also handle items nested inside day blocks. Rename to `dedentItem` or add a day-aware variant.

### ItemRow / ItemCallbacks Changes

- `ItemRow` gains an `onKeyDown` prop (or reads from context) for Enter/Tab/Shift+Tab/Cmd+Enter/Cmd+Delete.
- `ItemCallbacksContext` gains `focusedItemId` and `onFocusItem(id)`.
- `ItemRow` calls `onFocusItem(item.id)` when its input receives focus.
- `ItemRow` receives a `focused` prop (derived from `focusedItemId === item.id`) to auto-focus the input.

### Open Questions

- **Enter in holding vs day:** Creating a new item in the holding area via Enter inserts into `holdingItems`. Creating via Enter on a day item inserts into the day (or into the block if the item is inside a block). The `createItem` action needs to know the container.
- **Cross-block Enter:** If the focused item is the last child of a block and the user presses Enter, does the new item go inside the block (as next child) or outside (as a loose day item after the block)? Workflowy would keep it inside. HissyCal could go either way — decide at implementation time.
- **Block items:** Block items (`type:'block'`) are not text-editable via keyboard in Phase 4 — only task items.

---

## Phase 5 — Time Entry

### Goal
Fast keyboard-first time assignment. Type a time prefix before an item name, or navigate Left from the text to an editable time field.

### Inline Prefix Parsing
- `extractTimePrefixFromInput(value)` in `utils.ts` detects when the input starts with a time or range followed by a space
- Fires in `onChange` for both `ItemRow` and `BlockItem`
- Patterns: `3pm `, `3pm-9pm `, `- 9pm ` (end-only, after start was already set), `15:00 ` (unambiguous 24-hr)
- Ambiguous bare times like `3:00` (no AM/PM) are rejected — require explicit `am`/`pm` suffix

### Time Field (TimeField.tsx)
- Replaces the static read-only time label in both `ItemRow` and `BlockItem`
- Displays `formatTimeCompact()` output: `"3pm"`, `"3pm-9pm"`, empty
- Click or Left-arrow-from-position-0 enters edit mode; blur/Enter commits; Escape discards
- Right arrow from end of time input returns focus to the text input
- `TimeFieldHandle.enterEditMode()` exposed via `forwardRef` / `useImperativeHandle`
- Blocks: always show start–end combined; tasks: show start only, unless `endTime` is also set

### Store Action: `setItemTime(itemId, { start?, end? })`
- Partial update: only sets the fields provided
- Sets `startTime` and/or `endTime` on any item type
- Does **not** clear `division` (unlike `moveItemToSlot`)

### Parsing Rules
- Requires explicit AM/PM for hours 1–12
- Accepts unambiguous 24-hr (hour 13–23) without suffix
- `parseTimeString(s): number | null` — returns minutes since midnight or null

---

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

---

## Future

Items in this section are ideas and constraints noted during development — not yet planned for implementation. Review before starting each new phase.

1. **Now-line logic for mismatched start times.** When items in a division have different `startTime` values, deciding which one is "current" is non-trivial. One heuristic: the last item whose `startTime ≤ now` is highlighted as current; earlier ones are conflicts. Edge cases: items without `startTime`, items past midnight.

2. **Conflict detection rules.** The rules differ by relationship:
   - Parent-child: child `startTime` outside parent block's `startTime`–`endTime` window → red label + ⚠
   - Sibling: two siblings with overlapping `startTime`–`endTime` ranges → some conflict visual
   - Cross-division: no current conflict rule; items in wrong division are not flagged

3. **`estimatedMinutes` field.** A separate duration estimate that persists across moves (including moves to Holding). Distinct from `endTime`: `endTime` is a scheduled end; `estimatedMinutes` is "how long do I think this will take" — survives `moveItemToHolding`. Add when task-estimation features are scoped.
