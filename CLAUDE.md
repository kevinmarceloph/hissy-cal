# HissyCal — Claude Code Instructions

## Project Overview

HissyCal is a frontend-only calendar POC (React + TypeScript + Vite + Tailwind + dnd-kit). State persists to `localStorage`. No backend. Code lives in `frontend/`.

- [`SPEC.md`](SPEC.md) — product model (core concepts, data model, architecture decisions)
- [`PLAN.md`](PLAN.md) — implementation phases, roadmap, future items, vision
- [`TESTING.md`](TESTING.md) — use cases with acceptance criteria, testing strategy

## Working Directory

Always work inside `frontend/`. Run type checks with `npx tsc --noEmit` and builds with `npx vite build` from that directory.

## Architecture

### Component structure

```
src/
  types.ts              ← CalendarItem, DayData, AppState, Division
  utils.ts              ← time math, parseTimeString/parseDivisionTime, DEFAULT_DIVISIONS, divisionBg, flatDayOrder
  sampleData.ts         ← demo state
  store.ts              ← useCalendarStore: all state + all actions
  hooks/
    useTheme.ts         ← theme pref (default/dark/soft); shared hissycal-prefs-v1 blob
    useSettings.ts      ← user division config + day-start hour; same prefs blob
  context/
    ItemCallbacks.tsx   ← React context: callbacks + drag state (avoids prop drilling)
  App.tsx               ← DndContext, drag handlers, ItemCallbacks provider, layout shell, sidebar resize
  components/
    DayView.tsx         ← division grouping, scroll-to-now / day-start scroll, now-zone detection
    Division.tsx        ← band wrapper (user-configured), color-derived bg, always visible, drop target
    SettingsPanel.tsx   ← ⚙ modal: edit divisions (add/remove/reorder/rename/recolor/times) + day-start hour
    BlockItem.tsx       ← block header, drop lines, now indicator, children list
    CalendarItem.tsx    ← drag shell; dispatches to BlockItem (block) or ItemRow+loop (task/note)
    ItemRow.tsx         ← header row: bullet, time gutter, text/inline-edit, priority badge, expand toggle
    SplitDropZone.tsx   ← shared "beside / inside" dual-target drop zone
    DurationLine.tsx    ← never rendered directly; only BULLET_SIZE/LINE_WIDTH constants imported
    HoldingArea.tsx     ← holding panel, SortableContext, CalendarItemComponent + SplitDropZone
    TimeField.tsx       ← combined time input (start-end or start-only); Left/Right nav
    ItemMenu.tsx        ← context menu (type picker, etc.)
    AddItemRow.tsx      ← "add item" row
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

When the user mentions "in the future" or "eventually" or describes a feature not being built now, add it to the **Future** section at the end of `PLAN.md` — not inline in the current work. Do not implement it; just record it there for later review.
