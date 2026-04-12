import type React from 'react'
import type { CalendarItem, ItemType } from './types'

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  const ampm = h < 12 ? 'AM' : 'PM'
  const displayH = h % 12 === 0 ? 12 : h % 12
  return m === 0 ? `${displayH} ${ampm}` : `${displayH}:${String(m).padStart(2, '0')}`
}

export function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export const PAST_STRIPES: React.CSSProperties = {
  background: 'repeating-linear-gradient(-45deg, transparent, transparent 5px, rgba(100,116,139,0.09) 5px, rgba(100,116,139,0.09) 10px)',
  backgroundAttachment: 'fixed',
}

export interface DivisionConfig {
  id: string
  name: string
  color: string
  bg: string
}

// Ordered list of divisions; drives DayView layout and sibling-move band traversal.
// Future: load from user settings instead of this constant.
export const DIVISIONS: DivisionConfig[] = [
  { id: 'morning',   name: 'Morning',   color: '#059669', bg: 'bg-emerald-50' },
  { id: 'noon',      name: 'Noon',      color: '#d97706', bg: 'bg-amber-50'   },
  { id: 'afternoon', name: 'Afternoon', color: '#2563eb', bg: 'bg-blue-50'    },
  { id: 'twilight',  name: 'Twilight',  color: '#f97316', bg: 'bg-orange-50'  },
  { id: 'evening',   name: 'Evening',   color: '#7c3aed', bg: 'bg-violet-50'  },
  { id: 'midnight',  name: 'Midnight',  color: '#64748b', bg: 'bg-slate-50'   },
  { id: 'graveyard', name: 'Graveyard', color: '#475569', bg: 'bg-slate-100'  },
]

export function stripPrefix(text: string): { stripped: string; newType: ItemType | null } {
  if (text.startsWith('# ')) return { stripped: text.slice(2), newType: 'block' }
  if (text.startsWith('- ')) return { stripped: text.slice(2), newType: 'note' }
  if (text.startsWith('* ')) return { stripped: text.slice(2), newType: 'task' }
  return { stripped: text, newType: null }
}

function flattenItem(item: CalendarItem, result: string[]) {
  result.push(item.id)
  if (item.expanded) {
    for (const child of item.children) flattenItem(child, result)
  }
}

// Ordered list of navigable item IDs as they appear top-to-bottom in DayView.
export function flatDayOrder(dayItems: CalendarItem[]): string[] {
  const result: string[] = []
  const byDiv: Record<string, CalendarItem[]> = {}
  for (const item of dayItems) {
    const key = item.division ?? 'anytime'
    ;(byDiv[key] ??= []).push(item)
  }
  for (const div of DIVISIONS) {
    for (const item of byDiv[div.id] ?? []) flattenItem(item, result)
  }
  for (const item of byDiv.anytime ?? []) flattenItem(item, result)
  return result
}

// Ordered list of navigable item IDs as they appear top-to-bottom in HoldingArea.
export function flatHoldingOrder(holdingItems: CalendarItem[]): string[] {
  const result: string[] = []
  for (const item of holdingItems) flattenItem(item, result)
  return result
}

export function computeEndTime(scheduledTime: string, durationMinutes: number): string {
  const [h, m] = scheduledTime.split(':').map(Number)
  const totalMin = h * 60 + m + durationMinutes
  const endH = Math.floor(totalMin / 60) % 24
  const endM = totalMin % 60
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`
}
