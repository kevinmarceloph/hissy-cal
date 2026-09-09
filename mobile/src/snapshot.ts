// Pure builder for the widget's compact today-document (no native imports — vitest-able).
// The row shape matches GET /api/today: id/text/type/done/depth/times/division.
import { todayISO, type CalendarItem, type DayData } from 'hissycal-shared'

export interface WidgetSnapshotItem {
  id: string
  text: string
  type: string
  done: boolean
  depth: number
  startTime?: string
  endTime?: string
  division?: string
}

export interface WidgetSnapshot {
  date: string
  items: WidgetSnapshotItem[]
  inboxCount: number
}

export function buildWidgetSnapshot(day: DayData | undefined, inboxCount: number): WidgetSnapshot {
  const flat: WidgetSnapshotItem[] = []
  const walk = (items: CalendarItem[], depth: number) => {
    for (const it of items) {
      flat.push({
        id: it.id, text: it.text, type: it.type,
        done: it.state === 'done' || it.state === 'cancelled',
        depth,
        startTime: it.startTime, endTime: it.endTime, division: it.division,
      })
      walk(it.children, depth + 1)
    }
  }
  walk(day?.items ?? [], 0)
  return { date: todayISO(), items: flat, inboxCount }
}
