# HissyCal — Claude Code Instructions

## Project Overview

HissyCal is a frontend-only calendar POC (React + TypeScript + Vite + Tailwind + dnd-kit). State persists to `localStorage`. No backend. Code lives in `frontend/`.

Read `SPEC.md` for the full product spec and architecture decisions.

## Working Directory

Always work inside `frontend/`. Run type checks with `npx tsc --noEmit` and builds with `npx vite build` from that directory.

## Architecture

### Current component responsibilities

- `App.tsx` — DndContext, drag handlers, layout shell, sidebar resize
- `DayView.tsx` — division grouping, scroll-to-now, now-zone detection
- `Division.tsx` — band wrapper (morning/noon/afternoon/twilight/evening/midnight/graveyard), always visible, loose items + drop target
- `BlockItem.tsx` — block header, drop lines, now indicator, children list
- `CalendarItem.tsx` — drag shell; dispatches to BlockItem for `type:'block'`, or ItemRow + children loop for `type:'task'`
- `ItemRow.tsx` — header row: bullet, time label, text/inline-edit, priority badge, expand toggle
- `SplitDropZone.tsx` — shared "beside / inside" dual-target drop zone
- `DurationLine.tsx` — colored bar and start/end time labels (resize handle removed; never rendered directly — only its constants are imported)
- `HoldingArea.tsx` — holding panel, SortableContext, CalendarItemComponent + SplitDropZone
- `store.ts` — all state and actions via `useCalendarStore()`
- `context/ItemCallbacks.tsx` — shared callbacks + drag state (avoids prop drilling)
- `utils.ts` — `timeToMinutes`, `minutesToTime`, `formatTime`, `formatTimeCompact`, `parseTimeString`, `extractTimePrefixFromInput`, `PAST_STRIPES`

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
3. **Git commit** — commit both the code and the docs together. Do not leave uncommitted changes.

When the user mentions "in the future" or "eventually" or describes a feature not being built now, add it to the **Future** section at the end of `PLAN.md` — not inline in the current work. Do not implement it; just record it there for later review.
