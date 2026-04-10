export type ItemType = 'task' | 'note' | 'block'
export type ItemState = 'todo' | 'doing' | 'done'
export type Priority = 0 | 1 | 2
export type Division = 'MN' | 'AM' | 'NN' | 'PM' | 'EM'

export interface CalendarItem {
  id: string
  type: ItemType
  text: string
  children: CalendarItem[]
  // Block-specific (type === 'block')
  blockColor?: string         // accent color (was Zone.color)
  blockBgClass?: string       // bg CSS class (was Zone.bgClass)
  startTime?: string          // block window start, e.g. "09:00"
  endTime?: string            // block window end, e.g. "17:00"
  divisionOverride?: Division // force block into a specific band
  // Task scheduling
  scheduledTime?: string      // exact time slot, e.g. "09:00"
  durationMinutes: number
  state: ItemState
  priority: Priority
  expanded: boolean
  division?: Division         // visual band placement; no time implied, coexists with scheduledTime
}

export interface DayData {
  items: CalendarItem[]       // blocks + loose tasks at day level
}

export interface AppState {
  days: Record<string, DayData>
  holdingItems: CalendarItem[]
  selectedDate: string
}
