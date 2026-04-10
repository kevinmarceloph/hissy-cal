# HissyCal — Implementation Plan

> Last updated: 2026-04-10 (cleanup pre-Phase 3)

## Execution Order

| Phase | Status | Summary |
|---|---|---|
| Phase 0 | ✅ Done | Zone body fully droppable; holding→zone drops work |
| Phase 1 | ⚠️ Partial | SplitDropZone, scoped drop zones, debug overlay done. Un-nesting and holding D&D deferred to Phase 1b. |
| Phase 2 | ✅ Done | Block as Item Type — `Zone` interface retired; zones are `type:'block'` `CalendarItem`s |
| Phase 1b | ✅ Done | Unified D&D — `HoldingArea` uses `CalendarItemComponent` + `SplitDropZone`; no special `source:'holding'` path |
| Phase 3 | → next | Conflict detection: `scheduledTime` outside parent block's range → warning indicator |
| Phase 4 | planned | Keyboard navigation + editing (Workflowy-style) |

---

## Phase 3 — Conflict Detection

- `scheduledTime` is always user-set; no inheritance from parent block
- If item's `scheduledTime` falls outside its parent block's range → red time label + ⚠ icon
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

## Key Architecture Decisions

- **Everything is a `CalendarItem`** — blocks and tasks share the same type, differentiated by `type: 'task' | 'block'`
- **Single tree** — `DayData.items[]` holds top-level items (blocks + loose tasks); blocks contain their children in `children[]`
- **Holding is a first-class column** — uses the same components and D&D code paths as day blocks
- **SplitDropZone** shared between `BlockItem` and `HoldingArea` — "beside" = place after / schedule at slot; "inside" = nest into item
- **No `Zone` type** — the old separate `Zone` interface is gone; any `CalendarItem` with `type:'block'` acts as a zone

---

## Storage

- `localStorage` key: `hissycal-state-v4`
- Demo key: `hissycal-demo-v4`
- JSON export: "Save JSON" button
