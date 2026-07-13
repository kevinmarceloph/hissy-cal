export type ItemType = 'task' | 'note' | 'block'
export type ItemState = 'todo' | 'doing' | 'done' | 'cancelled'
export type Priority = 0 | 1 | 2 | 3
export type Division = string   // division id; user-configurable, matches DivisionConfig.id

// Where an item lived at a point in time — day-and-division, or a named inbox (snapshotted
// by name at the time of the event, so a later rename/delete doesn't retroactively change
// past entries). See `HistoryEntry`.
export type HistoryLocation =
  | { kind: 'day'; date: string; division?: string }
  | { kind: 'inbox'; inboxId: string; inboxName: string }

// One provenance entry (Phase 21): created, or moved across a day/inbox boundary. This is
// intentionally NOT a full audit trail — same-day division/time tweaks, priority, text
// edits, etc. are not logged, only creation and day-or-inbox-identity-changing moves
// (including the Vacuum sweep, logged as its own `vacuumed` type since "where was this
// vacuumed from" was the motivating use case). Capped to the most recent entries
// (`appendHistory` in utils.ts) so the synced JSON blob doesn't grow unboundedly.
export interface HistoryEntry {
  type: 'created' | 'moved' | 'vacuumed'
  at: string              // ISO timestamp
  from?: HistoryLocation  // absent for 'created'
  to?: HistoryLocation    // absent for 'created' (current location is self-evident)
}

export interface CalendarItem {
  id: string
  type: ItemType
  text: string
  children: CalendarItem[]
  // Shared time placement (tasks: pin time; blocks: window start)
  startTime?: string           // "HH:MM", e.g. "09:00"
  // Block-specific (type === 'block')
  blockColor?: string          // accent color (was Zone.color)
  blockBgClass?: string        // bg CSS class (was Zone.bgClass)
  endTime?: string             // block window end, e.g. "17:00"
  state: ItemState
  priority: Priority
  expanded: boolean
  division?: Division          // visual band placement; coexists with startTime
  linked?: boolean             // linked to the previous visual sibling ("elder"); locked (greyed) until that elder is done/cancelled
  history?: HistoryEntry[]     // provenance log (Phase 21) — see HistoryEntry
}

// A day division band: a named, colored time window of the day.
// The user's list lives in settings (the template for un-edited days); a day that has
// been customized carries its own snapshot in DayData.divisions.
export interface DivisionConfig {
  id: string
  name: string
  color: string         // accent hex; band background is derived from it at render time
  startMinutes: number  // inclusive
  endMinutes: number    // exclusive
}

export interface DayData {
  items: CalendarItem[]        // blocks + loose tasks at day level
  // Per-day division snapshot (Phase 14). Absent ⇒ the day *tracks* the settings
  // template. Written copy-on-write: by an in-place window edit on this day, or by a
  // settings change stamping the outgoing config into today + materialized past days.
  divisions?: DivisionConfig[]
}

// A named, switchable holding area (Phase 19). `id`/`name` mirror DivisionConfig's
// array-of-id'd-objects convention. Exactly one inbox is ever rendered/interactive at a
// time (AppState.activeInboxId) — the others are inert data at rest.
export interface InboxData {
  id: string
  name: string
  items: CalendarItem[]
}

export interface AppState {
  days: Record<string, DayData>
  inboxes: InboxData[]          // ordered, always >=1 entry
  activeInboxId: string         // device-local view state — same treatment as selectedDate
  selectedDate: string
}

// A single day's items, decoupled from its source date, for export/import between
// instances (e.g. local → prod). The marker version-stamps the file format.
export interface DayTemplate {
  hissycalDayTemplate: 1
  items: CalendarItem[]
}
