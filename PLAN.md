# HissyCal — Implementation Plan

> Last updated: 2026-04-10

## Execution Order

| Phase | Status | Summary |
|---|---|---|
| Phase 0 | ✅ Done | Zone body fully droppable; holding→zone drops work |
| Phase 1 | ⚠️ Partial | SplitDropZone, scoped drop zones, debug overlay done. Un-nesting and holding D&D deferred to Phase 1b. |
| Phase 2 | ✅ Done | Block as Item Type — `Zone` interface retired; zones are `type:'block'` `CalendarItem`s |
| Phase 1b | ✅ Done | Unified D&D — `HoldingArea` uses `CalendarItemComponent` + `SplitDropZone`; no special `source:'holding'` path |
| Phase 3 | → next | Conflict detection: `scheduledTime` outside parent block's range → warning indicator |

---

## Phase 3 — Conflict Detection

- `scheduledTime` is always user-set; no inheritance from parent block
- If item's `scheduledTime` falls outside its parent block's range → red time label + ⚠ icon
- `moveItemToSlot` extracts item from parent and places as top-level day item when scheduling at a different time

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
