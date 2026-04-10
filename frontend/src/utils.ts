import type React from 'react'
import type { Division, CalendarItem } from './types'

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

// Division boundary minutes (exclusive upper bound), in visual order
export const DIVISION_RANGES: [Division, number][] = [
  ['MN', 330],   // 00:00–05:30
  ['AM', 720],   // 05:30–12:00
  ['NN', 780],   // 12:00–13:00
  ['PM', 1080],  // 13:00–18:00
  ['EM', 1440],  // 18:00–24:00
]

export function divisionForTime(minutes: number): Division {
  for (const [div, end] of DIVISION_RANGES) {
    if (minutes < end) return div
  }
  return 'EM'
}

function flattenTaskItem(item: CalendarItem, result: string[]) {
  if (item.type === 'block') return
  result.push(item.id)
  if (item.expanded) {
    for (const child of item.children) flattenTaskItem(child, result)
  }
}

// Ordered list of task item IDs as they appear top-to-bottom in DayView.
export function flatDayOrder(dayItems: CalendarItem[]): string[] {
  const result: string[] = []
  const blocksByDiv: Record<Division, CalendarItem[]> = { MN: [], AM: [], NN: [], PM: [], EM: [] }
  const looseByDiv: Record<Division, CalendarItem[]> = { MN: [], AM: [], NN: [], PM: [], EM: [] }
  const unplaced: CalendarItem[] = []
  for (const item of dayItems) {
    if (item.type === 'block' && item.startTime) {
      const div = item.divisionOverride ?? divisionForTime(timeToMinutes(item.startTime))
      blocksByDiv[div].push(item)
    } else if (item.type !== 'block' && item.division) {
      looseByDiv[item.division].push(item)
    } else if (item.type !== 'block') {
      unplaced.push(item)
    }
  }
  for (const [div] of DIVISION_RANGES) {
    for (const block of blocksByDiv[div]) {
      if (block.expanded) {
        for (const child of block.children) flattenTaskItem(child, result)
      }
    }
    for (const item of looseByDiv[div]) flattenTaskItem(item, result)
  }
  for (const item of unplaced) flattenTaskItem(item, result)
  return result
}

// Ordered list of task item IDs as they appear top-to-bottom in HoldingArea.
export function flatHoldingOrder(holdingItems: CalendarItem[]): string[] {
  const result: string[] = []
  for (const item of holdingItems) flattenTaskItem(item, result)
  return result
}

export function computeEndTime(scheduledTime: string, durationMinutes: number): string {
  const [h, m] = scheduledTime.split(':').map(Number)
  const totalMin = h * 60 + m + durationMinutes
  const endH = Math.floor(totalMin / 60) % 24
  const endM = totalMin % 60
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`
}
