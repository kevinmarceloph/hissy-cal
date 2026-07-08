export type ItemType = 'task' | 'note' | 'block'
export type ItemState = 'todo' | 'doing' | 'done' | 'cancelled'
export type Priority = 0 | 1 | 2 | 3
export type Division = string   // division id; user-configurable, matches DivisionConfig.id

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
