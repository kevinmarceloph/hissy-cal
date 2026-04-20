# HissyCal — Implementation Plan

> Last updated: 2026-04-20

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

---

## Phase 0b — Document Consolidation *(active)*

### Goal
Process NOTES and FEEDBACK files alongside ongoing doc maintenance. Keep SPEC.md, PLAN.md, CLAUDE.md, and TESTING.md current and consistent.

### Tasks
- Process NOTES file: extract actionable items into PLAN.md (Future or active phases) and delete resolved entries
- Process FEEDBACK file: extract behavioral rules into CLAUDE.md or memory, close out resolved items
- Ensure all four core docs reflect current codebase state
- Audit codebase against SPEC.md to verify all stated invariants and behaviors are actually implemented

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
| **Enter splits or creates** | Enter at end = new sibling below. Enter mid-text = split at cursor. |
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

---

## Long-term Product Milestones

| Milestone | Summary |
|---|---|
| Multi-day & Navigation | Scroll past/future days, date switcher, recurring items, backfill mode, akrasic bankruptcy marker |
| Tags & Search | Inline tag system, cross-day filter view, GTD context lists |
| Backend & Sync | User accounts, cloud sync, REST/tRPC API, multi-device |
| Social Layer | Shared calendars, appointment booking, shared mode visibility |

---

## Future

Items in this section are ideas noted during development — not yet planned for implementation. Review before starting each new phase.

1. **Now-line logic for mismatched start times.** When items in a division have different `startTime` values, deciding which one is "current" is non-trivial. One heuristic: the last item whose `startTime ≤ now` is highlighted as current; earlier ones are conflicts. Edge cases: items without `startTime`, items past midnight.

2. **Conflict detection rules.** The rules differ by relationship:
   - Parent-child: child `startTime` outside parent block's `startTime`–`endTime` window → red label + ⚠
   - Sibling: two siblings with overlapping `startTime`–`endTime` ranges → some conflict visual
   - Cross-division: no current conflict rule; items in wrong division are not flagged

3. **`estimatedMinutes` field.** A separate duration estimate that persists across moves (including moves to Holding). Distinct from `endTime`: `endTime` is a scheduled end; `estimatedMinutes` is "how long do I think this will take" — survives `moveItemToHolding`. Add when task-estimation features are scoped.

4. **Tags.** Cross-day filtering via inline tags. The `# ` prefix is taken by block type conversion, so it can't be the tag sigil. Leading candidate: `[tag name]` bracket syntax. Also consider: `[ ]` as a literal Markdown-style checkbox (Workflowy does this), but clicking bullets already toggles done state in HissyCal so this may conflict — decide when tags are scoped.

5. **E2E test suite (Playwright).** When the drag surface is stable enough, add Playwright tests for UC-1 through UC-6. These are the only reliable way to validate "no dead zones" — jsdom has no layout engine. Consider also: structured user-scenario documents (like the graveyard-shift worker walkthrough) as a separate product doc to accompany E2E tests.

6. **The Undo (and Redo) Phase.** Full undo/redo support for all state mutations.

7. **The Holding Phase.** Multiple holding areas, all draggable to and from the day. Button to fully collapse a holding area.

8. **Checkbox bullet for `[ ] ` prefix.** If `[ ] ` is decided to mean "switch back to the then-default task type," change the visual bullet to a checkbox accordingly.

9. **Rethink SplitDropZone.** Another dedicated drag-and-drop phase to replace/unify `SplitDropZone` with our own coherent design language around drop targets.

10. **Better interface to edit item's start/end dates.** Current `TimeField` is functional but could be improved — scope in a dedicated editing phase.

11. **Are user-configurable Day Divisions versioned?** Any edits to division config should not retroactively affect previous dates. Decide whether division configs are per-day snapshots or global with a history.

12. **Phase 6b — Left column cleanup.** Menu on hover (also change item type) and/or expand/collapse icon; merge start/end into original start time (audit `TimeField`, `ItemRow`, `DurationLine` for specific component names); combine nested times to the left; vertical lines.

13. **Phase 6c — Theme experiments.** Use the Frontend Design skill to explore Persona-style themes and color systems.

14. Keyboard guide + Windows / Linux keyboard shortcuts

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
