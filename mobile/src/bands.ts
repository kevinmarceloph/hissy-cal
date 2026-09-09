// Mapping between HissyCal day/inbox state and the drag engine's semantics-free bands.
import type { CalendarItem, DivisionConfig, InboxData } from 'hissycal-shared'
import type { Band } from './drag/logic'

export const ANYTIME_ID = 'anytime'
export const ANYTIME_COLOR = '#8a8a94'
export const INBOX_BAND_ID = 'inbox'

// Day → bands: Anytime first (items with no/unknown division, matching web DayView),
// then each division in order. Anytime is ALWAYS emitted, even empty: band headers are
// drag-layout anchors, and a header that appears/disappears with its contents would
// shift every row at drop-commit — breaking the flash-free idle==landed invariant.
// (It also gives "clear my division" a permanent drop target.)
export function dayToBands(items: CalendarItem[], divisions: DivisionConfig[]): Band[] {
  const known = new Set(divisions.map(d => d.id))
  const byDiv: Record<string, CalendarItem[]> = {}
  const anytime: CalendarItem[] = []
  for (const item of items) {
    if (item.division && known.has(item.division)) (byDiv[item.division] ??= []).push(item)
    else anytime.push(item)
  }
  const bands: Band[] = [{ id: ANYTIME_ID, name: 'Anytime', color: ANYTIME_COLOR, items: anytime }]
  for (const d of divisions) bands.push({ id: d.id, name: d.name, color: d.color, items: byDiv[d.id] ?? [] })
  return bands
}

// Bands → the day's top-level items array, normalized to visual order. Only the dragged
// item gets its `division` stamped from the band it landed in (Anytime clears it) —
// untouched items keep their fields verbatim, including unknown division ids sitting in
// Anytime as a safety net (mirrors web semantics: structural moves don't rewrite others).
export function bandsToDayItems(bands: Band[], draggedId: string | null): CalendarItem[] {
  const out: CalendarItem[] = []
  for (const b of bands) {
    for (const item of b.items) {
      if (draggedId !== null && item.id === draggedId) {
        if (b.id === ANYTIME_ID) delete item.division
        else item.division = b.id
      }
      out.push(item)
    }
  }
  return out
}

export function inboxToBands(inbox: InboxData): Band[] {
  return [{ id: INBOX_BAND_ID, name: inbox.name, color: '#7a9bff', items: inbox.items }]
}

// The division whose window contains `nowMinutes` (extended 0–1800), for defaulting
// quick-add placement. Null when none matches.
export function currentDivisionId(divisions: DivisionConfig[], nowMinutes: number): string | null {
  for (const d of divisions) {
    if (nowMinutes >= d.startMinutes && nowMinutes < d.endMinutes) return d.id
  }
  return null
}
