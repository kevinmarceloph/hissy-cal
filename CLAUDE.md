# HissyCal — Claude Code Instructions

## Project Overview

HissyCal is a frontend-only calendar POC (React + TypeScript + Vite + Tailwind + dnd-kit). State persists to `localStorage`. No backend. Code lives in `frontend/`.

Read `SPEC.md` for the full product spec and architecture decisions.

## Working Directory

Always work inside `frontend/`. Run type checks with `npx tsc --noEmit` and builds with `npx vite build` from that directory.

## Architecture

### Pending refactor (not yet done — do this before adding features)

The current component structure has prop drilling that makes adding new item actions expensive. The planned structure is documented in SPEC.md under "Frontend Architecture". Key changes:

1. **Extract `src/context/ItemCallbacks.tsx`** — React context for `onToggleDone`, `onToggleExpanded`, `onEdit`, `onResizeStart`, `ghostExtensions`, `activeDragId`. Eliminates threading these through DayView → Division → ZoneBlock → CalendarItem.

2. **Extract `src/utils.ts`** — `timeToMinutes`, `formatTime`, `computeEndTime`. Currently duplicated in `ZoneBlock.tsx` and `CalendarItem.tsx`.

3. **Split `CalendarItem.tsx` → `CalendarItem.tsx` + `ItemRow.tsx`** — `CalendarItem` owns drag shell / duration line / connector line / children loop; `ItemRow` owns the header row (bullet, time label, text/edit input, priority badge, expand toggle).

### Current component responsibilities

- `App.tsx` — DndContext, drag handlers, layout shell, sidebar resize
- `DayView.tsx` — division grouping, scroll-to-now, now-zone detection
- `Division.tsx` — band wrapper (AM/NN/PM/EM/MN), division-level loose items
- `ZoneBlock.tsx` — zone header, drop lines, now line, item list
- `CalendarItem.tsx` — drag shell, duration line gutter, connector line, children loop, inline editing
- `DurationLine.tsx` — colored bar, start/end time labels, resize handle, ghost extension
- `HoldingArea.tsx` — holding panel, sortable list, nest drop targets
- `store.ts` — all state and actions via `useCalendarStore()`

### Data model

- Items have `scheduledTime` (clocked) OR `zoneId` (zone-loose) OR `division` (band-loose) OR none (holding).
- Zones are **per-day** inside `state.days[date].zones`. Global context-only zones in `state.globalZones`.
- `localStorage` key: `hissycal-state-v3`. On load, always resets `selectedDate` to today.

## Code Style

- No unnecessary abstractions. Three similar lines > a premature helper.
- No error handling for impossible states.
- Tailwind for layout/color; inline `style` for dynamic values.
- `useCallback` on store actions, local state for UI-only concerns.
