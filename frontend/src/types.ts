export type ItemType = 'task' | 'note' | 'block'
export type ItemState = 'todo' | 'doing' | 'done'
export type Priority = 0 | 1 | 2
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
  // Duration (all types)
  durationMinutes: number
  state: ItemState
  priority: Priority
  expanded: boolean
  division?: Division          // visual band placement; coexists with startTime
}

export interface DayData {
  items: CalendarItem[]        // blocks + loose tasks at day level
}

export interface AppState {
  days: Record<string, DayData>
  holdingItems: CalendarItem[]
  selectedDate: string
}
