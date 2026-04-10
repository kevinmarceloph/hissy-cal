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
- `Division.tsx` — band wrapper (AM/NN/PM/EM/MN), always visible, loose items + drop target
- `BlockItem.tsx` — block header, drop lines, now indicator, children list
- `CalendarItem.tsx` — drag shell; dispatches to BlockItem for `type:'block'`, or ItemRow + children loop for `type:'task'`
- `ItemRow.tsx` — header row: bullet, time label, text/inline-edit, priority badge, expand toggle
- `SplitDropZone.tsx` — shared "beside / inside" dual-target drop zone
- `DurationLine.tsx` — colored bar, start/end time labels, resize handle, ghost extension
- `HoldingArea.tsx` — holding panel, SortableContext, CalendarItemComponent + SplitDropZone
- `store.ts` — all state and actions via `useCalendarStore()`
- `context/ItemCallbacks.tsx` — shared callbacks + drag state (avoids prop drilling)
- `utils.ts` — `timeToMinutes`, `minutesToTime`, `formatTime`, `computeEndTime`, `PAST_STRIPES`

### Data model

- Items are `CalendarItem` with `type: 'task' | 'block'`. Everything is a node in a tree.
- `DayData.items[]` holds top-level day items (blocks + loose tasks). Blocks contain children.
- Items have `scheduledTime` (exact time) OR `division` (visual band) OR neither (holding).
- `division` is visual placement only — it does NOT imply a start/end time.
- `localStorage` key: `hissycal-state-v4`. On load, always resets `selectedDate` to today.

## Code Style

- No unnecessary abstractions. Three similar lines > a premature helper.
- No error handling for impossible states.
- Tailwind for layout/color; inline `style` for dynamic values.
- `useCallback` on store actions, local state for UI-only concerns.
