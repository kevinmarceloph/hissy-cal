// M2 snapshot-bridge skeleton. In M2 this becomes an Expo native module that writes the
// compact today-document to the iOS App Group container (+ WidgetCenter reload) and
// Android SharedPreferences (+ Glance update), so home-screen widgets render offline.
// For M1b it only shapes the document, so the write sites are already in place.
import { todayISO, type CalendarItem, type DayData } from 'hissycal-shared'

export interface WidgetSnapshotItem {
  id: string
  text: string
  type: string
  done: boolean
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
  const walk = (items: CalendarItem[]) => {
    for (const it of items) {
      flat.push({
        id: it.id, text: it.text, type: it.type,
        done: it.state === 'done' || it.state === 'cancelled',
        startTime: it.startTime, endTime: it.endTime, division: it.division,
      })
      walk(it.children)
    }
  }
  walk(day?.items ?? [])
  return { date: todayISO(), items: flat, inboxCount }
}

export function writeWidgetSnapshot(_snapshot: WidgetSnapshot): void {
  // no-op until M2 (native module: App Group / SharedPreferences + widget reload)
}
