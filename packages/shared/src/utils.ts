// Platform-neutral core helpers. No React, no DOM, no localStorage — usable from the
// Vite web app, the React Native app, and (via vitest) plain Node. Web-only helpers
// (CSS styles, prefs reads) live in frontend/src/utils.ts, which re-exports this module.
import type { AppState, CalendarItem, DayData, DivisionConfig, HistoryEntry, InboxData, ItemState, ItemType, Priority } from './types'

const VALID_ITEM_TYPES: ItemType[] = ['task', 'note', 'block']

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  const clockH = h % 24  // support extended hours (24:00 = next midnight, 30:00 = next 6am)
  const ampm = clockH < 12 ? 'AM' : 'PM'
  const displayH = clockH % 12 === 0 ? 12 : clockH % 12
  return m === 0 ? `${displayH} ${ampm}` : `${displayH}:${String(m).padStart(2, '0')} ${ampm}`
}

export function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export const DEFAULT_DAY_START_HOUR = 6

// Each platform tells the shared core how to read the user's day-start setting (web:
// the localStorage prefs blob; mobile: its settings cache). Plain call sites can then
// use `todayISO()` with no argument and still respect the user's setting.
let dayStartHourProvider: () => number = () => DEFAULT_DAY_START_HOUR

export function setDayStartHourProvider(fn: () => number): void {
  dayStartHourProvider = fn
}

export function readDayStartHour(): number {
  return dayStartHourProvider()
}

// Logical "today" as a local-time ISO date (YYYY-MM-DD) — not toISOString(), which shifts
// days in non-UTC zones. A day's page runs until the day-start hour the next morning
// (extended hours 24:00–30:00), so before that hour "today" is still yesterday's date.
export function todayISO(dayStartHour: number = readDayStartHour(), now: Date = new Date()): string {
  const d = new Date(now)
  if (d.getHours() < dayStartHour) d.setDate(d.getDate() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Add n days to a YYYY-MM-DD date (UTC math, so it never crosses DST seams).
export function addDaysISO(date: string, n: number): string {
  const [y, mo, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10)
}

// Flow view (Phase 18) namespaces division container/droppable ids per day as
// "<id>@<date>" so the same band on different days stays a distinct drop target.
export function splitDateSuffix(id: string): { base: string; date?: string } {
  const at = id.indexOf('@')
  return at === -1 ? { base: id } : { base: id.slice(0, at), date: id.slice(at + 1) }
}

// Minutes since the logical day's midnight: past real midnight but before the day-start
// hour this lands in the extended 1440–1800 range, matching divisions like 24:00–30:00.
export function logicalNowMinutes(dayStartHour: number, now: Date = new Date()): number {
  const mins = now.getHours() * 60 + now.getMinutes()
  return now.getHours() < dayStartHour ? mins + 1440 : mins
}

// DivisionConfig lives in types.ts (DayData embeds per-day snapshots); re-exported here
// so existing `from './utils'` imports keep working.
export type { DivisionConfig } from './types'

// Resolve the division list for a day: its own snapshot if it has one, else the
// settings template. Every divisions consumer goes through this.
export function effectiveDivisions(
  day: DayData | undefined, settingsDivisions: DivisionConfig[],
): DivisionConfig[] {
  return day?.divisions ?? settingsDivisions
}

// Default division set. User config (in the prefs store) overrides this; it is also
// the fallback when no config is persisted, and the fixture used by tests.
export const DEFAULT_DIVISIONS: DivisionConfig[] = [
  { id: 'morning',   name: 'Morning',   color: '#059669', startMinutes: 360,  endMinutes: 720  }, // 6am–noon
  { id: 'noon',      name: 'Noon',      color: '#d97706', startMinutes: 720,  endMinutes: 780  }, // noon–1pm
  { id: 'afternoon', name: 'Afternoon', color: '#2563eb', startMinutes: 780,  endMinutes: 1020 }, // 1pm–5pm
  { id: 'twilight',  name: 'Twilight',  color: '#f97316', startMinutes: 1020, endMinutes: 1080 }, // 5pm–6pm
  { id: 'evening',   name: 'Evening',   color: '#7c3aed', startMinutes: 1080, endMinutes: 1440 }, // 6pm–midnight
  { id: 'midnight',  name: 'Midnight',  color: '#64748b', startMinutes: 1440, endMinutes: 1500 }, // 24:00–25:00 (next midnight–1am)
  { id: 'graveyard', name: 'Graveyard', color: '#475569', startMinutes: 1500, endMinutes: 1800 }, // 25:00–30:00 (next 1am–6am)
]

// A category (prefix tag): when an item's text starts with `shortcode + space`, the
// shortcode renders as a colored pill. Config lives in the prefs blob (device/user
// settings), NOT on the item — the shortcode stays literal text inside item.text.
export interface CategoryConfig {
  id: string
  shortcode: string   // e.g. "HC" — matched case-sensitively as a "shortcode " prefix
  name: string        // e.g. "HissyCal"
  color: string       // pill color hex; fill/text/edge are derived (see categoryPillStyle)
}

// No default categories: this is shared, public-facing config, so nothing is seeded for
// everyone. Categories are opt-in — each user adds their own in Settings.
export const DEFAULT_CATEGORIES: CategoryConfig[] = []

// Returns the matched category + the text after "shortcode " if `text` begins with a
// category's shortcode followed by a space. Case-sensitive, first match wins; null otherwise.
export function matchCategoryPrefix(
  text: string, categories: CategoryConfig[],
): { category: CategoryConfig; rest: string } | null {
  for (const c of categories) {
    if (c.shortcode && text.startsWith(c.shortcode + ' '))
      return { category: c, rest: text.slice(c.shortcode.length + 1) }
  }
  return null
}

export function extractPriorityPrefix(value: string): { priority: Priority; rest: string } | null {
  if (value.startsWith('!!! ')) return { priority: 3, rest: value.slice(4) }
  if (value.startsWith('!! '))  return { priority: 2, rest: value.slice(3) }
  if (value.startsWith('! '))   return { priority: 1, rest: value.slice(2) }
  if (value.startsWith('0! '))  return { priority: 0, rest: value.slice(3) }
  return null
}

// Link prefix (Phase 15): `+ ` links an item to the one above ("elder"); `0+ ` unlinks.
// Explicit set/clear, mirroring the priority prefix (`!`…/`0! `) — not a same-code toggle.
export function extractLinkPrefix(value: string): { linked: boolean } | null {
  if (value.startsWith('0+ ')) return { linked: false }
  if (value.startsWith('+ '))  return { linked: true }
  return null
}

// A linked ("younger") item unlocks once its elder reaches a terminal state.
export function isTerminalState(state: ItemState): boolean {
  return state === 'done' || state === 'cancelled'
}

export function stripPrefix(text: string): { stripped: string; newType: ItemType | null; markDone?: true; markUndone?: true; markDoing?: true } {
  if (text.startsWith('# ')) return { stripped: text.slice(2), newType: 'block' }
  if (text.startsWith('- ')) return { stripped: text.slice(2), newType: 'note' }
  if (text.startsWith('* ')) return { stripped: text.slice(2), newType: 'task' }
  if (text.startsWith('[x] ')) return { stripped: text.slice(4), newType: 'task', markDone: true }
  if (text.startsWith('[.] ')) return { stripped: text.slice(4), newType: 'task', markDoing: true }
  if (text.startsWith('[ ] ')) return { stripped: text.slice(4), newType: 'task', markUndone: true }
  return { stripped: text, newType: null }
}

// Globally-unique, merge-safe id. Used everywhere items are created. The `${prefix}-`
// keeps ids human-readable; the UUID makes them collision-free even within one ms (a
// `Date.now()` scheme is neither unique nor safe for future multi-device/CRDT sync).
// Hermes (React Native) may lack crypto.randomUUID, hence the v4 fallback.
export function newId(prefix = 'item'): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (c?.randomUUID) return `${prefix}-${c.randomUUID()}`
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  const v = (Math.floor(Math.random() * 4) + 8).toString(16) // variant nibble: 8-b
  return `${prefix}-${hex(8)}-${hex(4)}-4${hex(3)}-${v}${hex(3)}-${hex(12)}`
}

// Deep-clones an item tree, regenerating every id (including nested children) so the
// result can be appended anywhere without colliding with existing ids. Used by day import.
export function cloneItemsWithNewIds(items: CalendarItem[]): CalendarItem[] {
  return items.map(item => ({
    ...item,
    id: newId('import'),
    children: cloneItemsWithNewIds(item.children),
  }))
}

// ── View-state eviction (forward-compat for multi-device sync) ─────────────────
// `expanded` (and `selectedDate`) are per-device view state, not shared content. They
// are kept device-local (localStorage cache) and stripped from the synced document so
// toggling a bullet on one device never appears as — or clobbers — content on another.

// Returns the content-only payload for the server: every item's `expanded` removed and
// `selectedDate`/`activeInboxId` dropped. (Deep, immutable.)
export function stripViewState(state: AppState): Omit<AppState, 'selectedDate' | 'activeInboxId'> {
  const strip = (items: CalendarItem[]): CalendarItem[] =>
    items.map(({ expanded: _drop, ...rest }) => ({ ...rest, children: strip(rest.children) }) as CalendarItem)
  const days: Record<string, DayData> = {}
  for (const [date, d] of Object.entries(state.days)) days[date] = { ...d, items: strip(d.items) }
  const inboxes = state.inboxes.map(ib => ({ ...ib, items: strip(ib.items) }))
  return { days, inboxes }
}

// Collects an id→expanded map across all days + every inbox (the device-local view state).
export function collectExpanded(state: AppState): Record<string, boolean> {
  const map: Record<string, boolean> = {}
  const walk = (items: CalendarItem[]) => {
    for (const i of items) { map[i.id] = i.expanded; walk(i.children) }
  }
  for (const d of Object.values(state.days)) walk(d.items)
  for (const ib of state.inboxes) walk(ib.items)
  return map
}

// Re-applies a device-local expanded map onto a (server-hydrated) item tree. Items with
// no local state (e.g. a fresh session/device) default to EXPANDED — better to show
// hydrated content than hide it; the user can collapse, which then persists locally.
// Operates on a single flat item list — callers pass one inbox's items at a time.
export function applyExpanded(items: CalendarItem[], map: Record<string, boolean>): CalendarItem[] {
  return items.map(i => ({ ...i, expanded: map[i.id] ?? i.expanded ?? true, children: applyExpanded(i.children, map) }))
}

// Accepts either the legacy single-inbox shape (`holdingItems`, no `inboxes`) or the
// current multi-inbox shape, and always returns the current shape. Read-time
// normalization (not a stored migration flag) — mirrors the `effectiveDivisions()` /
// `applyExpanded()` precedent: every reader of persisted/server data calls this once, and
// nothing is ever written back in the old shape (see `stripViewState` above).
// `id: 'inbox-default'` is a FIXED id, not a fresh UUID: if two devices independently
// normalize the same not-yet-migrated legacy blob, a fixed id makes both land on the same
// inbox id instead of diverging into two different "Inbox"es. Also guards against a
// corrupt/empty `inboxes: []` (falls back to the safe default), since the rest of the app
// assumes >=1 inbox always exists.
export function normalizeInboxes(
  raw: { holdingItems?: CalendarItem[]; inboxes?: InboxData[] },
): InboxData[] {
  if (Array.isArray(raw.inboxes) && raw.inboxes.length > 0) return raw.inboxes
  return [{ id: 'inbox-default', name: 'Inbox', items: raw.holdingItems ?? [] }]
}

// Provenance log cap (Phase 21) — keeps the per-item `history` array, and thus the synced
// JSON blob, bounded. Oldest entries fall off first.
const MAX_HISTORY_ENTRIES = 20

export function appendHistory(history: HistoryEntry[] | undefined, entry: HistoryEntry): HistoryEntry[] {
  return [...(history ?? []), entry].slice(-MAX_HISTORY_ENTRIES)
}

// Validates a parsed JSON value as a DayTemplate and returns its items, or null if the
// shape is wrong. Lightweight structural check — enough to reject foreign/corrupt files.
export function parseDayTemplate(raw: unknown): CalendarItem[] | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  if (obj.hissycalDayTemplate !== 1 || !Array.isArray(obj.items)) return null
  function isItem(v: unknown): boolean {
    if (!v || typeof v !== 'object') return false
    const i = v as Record<string, unknown>
    return typeof i.id === 'string'
      && typeof i.text === 'string'
      && VALID_ITEM_TYPES.includes(i.type as ItemType)
      && Array.isArray(i.children)
      && (i.children as unknown[]).every(isItem)
  }
  return obj.items.every(isItem) ? (obj.items as CalendarItem[]) : null
}

// Multi-select bulk ops: drop ids whose ancestor is also selected, so a structural op
// (move/delete/duplicate) applied per-id never double-applies to a parent and its child.
// Input order is preserved; ids not found anywhere are kept (the op skips them anyway).
export function pruneNestedIds(state: AppState, ids: string[]): string[] {
  const sel = new Set(ids)
  const nested = new Set<string>()
  const walk = (items: CalendarItem[], underSelected: boolean) => {
    for (const it of items) {
      if (underSelected && sel.has(it.id)) nested.add(it.id)
      walk(it.children, underSelected || sel.has(it.id))
    }
  }
  for (const day of Object.values(state.days)) walk(day.items, false)
  for (const ib of state.inboxes) walk(ib.items, false)
  return ids.filter(id => !nested.has(id))
}

export function findItemById(items: CalendarItem[], id: string): CalendarItem | null {
  for (const item of items) {
    if (item.id === id) return item
    const found = findItemById(item.children, id)
    if (found) return found
  }
  return null
}

// Phase 15: the linked chain containing `id`. A chain is the maximal contiguous run of
// siblings where every item after the head carries `linked === true`. Head-first; returns
// just `[id]` when `id` isn't part of a multi-item chain.
export function chainIds(siblings: CalendarItem[], id: string): string[] {
  const idx = siblings.findIndex(s => s.id === id)
  if (idx === -1) return [id]
  let start = idx
  while (start > 0 && siblings[start].linked) start--          // walk up while *this* item links to the one above
  let end = idx
  while (end + 1 < siblings.length && siblings[end + 1].linked) end++  // walk down while the *next* item links to us
  return siblings.slice(start, end + 1).map(s => s.id)
}

// Resolves `id`'s render-sibling list and its index within it — top-level day items grouped by
// division (the visual grouping, matching DayView), nested children, and the holding tree. The
// single source of truth for "who are X's visual siblings"; `findChain` / `prevSiblingId` build on it.
export function resolveSiblings(
  dayItems: CalendarItem[],
  holdingItems: CalendarItem[],
  divisions: DivisionConfig[],
  id: string,
): { siblings: CalendarItem[]; index: number } | null {
  const top = dayItems.find(i => i.id === id)
  if (top) {
    const known = (d?: string) => !!d && divisions.some(div => div.id === d)
    const siblings = known(top.division)
      ? dayItems.filter(i => i.division === top.division)
      : dayItems.filter(i => !known(i.division))   // Anytime band: no division or an unknown one
    return { siblings, index: siblings.findIndex(i => i.id === id) }
  }
  return resolveNested(dayItems, id)
    ?? (holdingItems.some(i => i.id === id)
      ? { siblings: holdingItems, index: holdingItems.findIndex(i => i.id === id) }
      : null)
    ?? resolveNested(holdingItems, id)
}

function resolveNested(items: CalendarItem[], id: string): { siblings: CalendarItem[]; index: number } | null {
  for (const item of items) {
    const idx = item.children.findIndex(c => c.id === id)
    if (idx !== -1) return { siblings: item.children, index: idx }
    const deeper = resolveNested(item.children, id)
    if (deeper) return deeper
  }
  return null
}

// The linked chain containing `id`, in its render-sibling group. `[id]` if `id` isn't found.
export function findChain(
  dayItems: CalendarItem[],
  holdingItems: CalendarItem[],
  divisions: DivisionConfig[],
  id: string,
): string[] {
  const group = resolveSiblings(dayItems, holdingItems, divisions, id)
  return group ? chainIds(group.siblings, id) : [id]
}

// `id`'s previous visual sibling (its "elder"), or null if it's first in its group / not found.
export function prevSiblingId(
  dayItems: CalendarItem[],
  holdingItems: CalendarItem[],
  divisions: DivisionConfig[],
  id: string,
): string | null {
  const group = resolveSiblings(dayItems, holdingItems, divisions, id)
  if (!group || group.index <= 0) return null
  return group.siblings[group.index - 1].id
}

function flattenItem(item: CalendarItem, result: string[]) {
  result.push(item.id)
  if (item.expanded) {
    for (const child of item.children) flattenItem(child, result)
  }
}

// Ordered list of navigable item IDs as they appear top-to-bottom in DayView.
// The Anytime band renders before all divisions, so it leads the order. Items whose
// division id no longer exists fall into Anytime too (matching DayView's unplacedItems).
export function flatDayOrder(dayItems: CalendarItem[], divisions: DivisionConfig[] = DEFAULT_DIVISIONS): string[] {
  const result: string[] = []
  const known = new Set(divisions.map(d => d.id))
  const byDiv: Record<string, CalendarItem[]> = {}
  const anytime: CalendarItem[] = []
  for (const item of dayItems) {
    if (item.division && known.has(item.division)) (byDiv[item.division] ??= []).push(item)
    else anytime.push(item)
  }
  for (const item of anytime) flattenItem(item, result)
  for (const div of divisions) {
    for (const item of byDiv[div.id] ?? []) flattenItem(item, result)
  }
  return result
}

// Ordered list of navigable item IDs as they appear top-to-bottom in HoldingArea.
export function flatHoldingOrder(holdingItems: CalendarItem[]): string[] {
  const result: string[] = []
  for (const item of holdingItems) flattenItem(item, result)
  return result
}

// IDs between two anchors (inclusive) in a flat visual order — used by Shift-click
// range selection. If either anchor is missing from the order, returns just the anchors.
export function rangeBetween(order: string[], aId: string, bId: string): string[] {
  const a = order.indexOf(aId)
  const b = order.indexOf(bId)
  if (a === -1 || b === -1) return [aId, bId]
  const [lo, hi] = a < b ? [a, b] : [b, a]
  return order.slice(lo, hi + 1)
}

// Phase 17 (modal editing): the next current-item id when the Normal-mode cursor steps
// up or down a flat visual order. Returns null (no move) at the ends or when the current
// id isn't in the order (e.g. its row is collapsed).
export function stepCursor(order: string[], current: string | null, dir: 'up' | 'down'): string | null {
  if (current === null) return null
  const idx = order.indexOf(current)
  if (idx === -1) return null
  const next = dir === 'up' ? idx - 1 : idx + 1
  return next >= 0 && next < order.length ? order[next] : null
}

// Phase 17: where the cursor lands after an item is deleted (Esc on an empty item) — the
// previous item in visual order, else null when it was the first.
export function cursorAfterDelete(order: string[], id: string): string | null {
  const idx = order.indexOf(id)
  return idx > 0 ? order[idx - 1] : null
}

// Parses a user-typed time string into minutes since midnight.
// Requires explicit AM/PM for hours 1-12. Accepts unambiguous 24-hr (13-23).
// Returns null for anything ambiguous or unparseable (e.g. bare "3:00").
export function parseTimeString(s: string): number | null {
  const clean = s.trim()
  // Try with explicit AM/PM first: "3pm", "3:30 pm", "3 p.m.", etc.
  const ampmMatch = clean.match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i)
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10)
    const m = ampmMatch[2] ? parseInt(ampmMatch[2], 10) : 0
    const pm = ampmMatch[3].toLowerCase() === 'p'
    if (h < 1 || h > 12 || m < 0 || m > 59) return null
    if (pm && h !== 12) h += 12
    if (!pm && h === 12) h = 0
    return h * 60 + m
  }
  // Unambiguous 24-hr (hour 13-23, no AM/PM needed)
  const h24Match = clean.match(/^(1[3-9]|2[0-3])(?::(\d{2}))?$/)
  if (h24Match) {
    const h = parseInt(h24Match[1], 10)
    const m = h24Match[2] ? parseInt(h24Match[2], 10) : 0
    if (m < 0 || m > 59) return null
    return h * 60 + m
  }
  return null
}

// Parses a division-window time as minutes since midnight. Accepts 24-hour `HH:MM`
// (or bare `HH`) where HH is 00–30, supporting extended hours past midnight
// ("24:00" → 1440, "30:00" → 1800). Strict and separate from parseTimeString (which
// must stay am/pm-explicit for item time entry). Returns null if out of range/malformed.
export function parseDivisionTime(s: string): number | null {
  const m = s.trim().match(/^(\d{1,2})(?::(\d{2}))?$/)
  if (!m) return null
  const h = parseInt(m[1], 10)
  const min = m[2] ? parseInt(m[2], 10) : 0
  if (h < 0 || h > 30 || min < 0 || min > 59) return null
  const total = h * 60 + min
  return total > 1800 ? null : total
}

// Formats "HH:MM" as a compact lowercase string: "15:00" → "3pm", "15:30" → "3:30pm"
export function formatTimeCompact(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number)
  const suffix = h < 12 ? 'am' : 'pm'
  const displayH = h % 12 === 0 ? 12 : h % 12
  return m === 0 ? `${displayH}${suffix}` : `${displayH}:${String(m).padStart(2, '0')}${suffix}`
}

// Display form for a division window boundary: compact am/pm within the day, raw
// HH:MM for extended past-midnight hours (the `25:00` notation, matching Settings).
// 1440 exactly is the next midnight — show it as 12am, not "24:00".
export function formatDivisionMinutes(m: number): string {
  if (m > 1440) return minutesToTime(m)
  if (m === 1440) return '12am'
  return formatTimeCompact(minutesToTime(m))
}

const _T = '(?:(?:1[3-9]|2[0-3])(?::\\d{2})?|\\d{1,2}(?::\\d{2})?\\s*[ap]\\.?m\\.?)'
const _RANGE_RE = new RegExp(`^(${_T})\\s*[-–]\\s*(${_T})\\s+(.*)$`, 'i')
const _START_RE = new RegExp(`^(${_T})\\s+(.*)$`, 'i')
const _END_RE   = new RegExp(`^-\\s*(${_T})\\s+(.*)$`, 'i')

export function extractTimePrefixFromInput(value: string): { startTime?: string; endTime?: string; rest: string } | null {
  let m: RegExpMatchArray | null

  m = value.match(_RANGE_RE)
  if (m) {
    const start = parseTimeString(m[1])
    const end   = parseTimeString(m[2])
    if (start !== null && end !== null)
      return { startTime: minutesToTime(start), endTime: minutesToTime(end), rest: m[3].trim() }
  }

  m = value.match(_START_RE)
  if (m) {
    const start = parseTimeString(m[1])
    if (start !== null)
      return { startTime: minutesToTime(start), rest: m[2].trim() }
  }

  m = value.match(_END_RE)
  if (m) {
    const end = parseTimeString(m[1])
    if (end !== null)
      return { endTime: minutesToTime(end), rest: m[2].trim() }
  }

  return null
}

