import { describe, it, expect, afterEach } from 'vitest'
import {
  todayISO,
  addDaysISO,
  splitDateSuffix,
  logicalNowMinutes,
  readDayStartHour,
  DEFAULT_DAY_START_HOUR,
  timeToMinutes,
  minutesToTime,
  formatTime,
  formatTimeCompact,
  parseTimeString,
  parseDivisionTime,
  extractTimePrefixFromInput,
  extractPriorityPrefix,
  extractLinkPrefix,
  isTerminalState,
  chainIds,
  findChain,
  resolveSiblings,
  prevSiblingId,
  stripPrefix,
  flatDayOrder,
  flatHoldingOrder,
  findItemById,
  rangeBetween,
  stepCursor,
  cursorAfterDelete,
  cloneItemsWithNewIds,
  parseDayTemplate,
  newId,
  stripViewState,
  collectExpanded,
  applyExpanded,
  normalizeInboxes,
  appendHistory,
  DEFAULT_DIVISIONS,
  effectiveDivisions,
  formatDivisionMinutes,
  matchCategoryPrefix,
  categoryPillStyle,
  type CategoryConfig,
} from './utils'
import type { AppState, CalendarItem } from './types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeItem(overrides: Partial<CalendarItem> & { id: string }): CalendarItem {
  return {
    type: 'task',
    text: '',
    children: [],
    state: 'todo',
    priority: 0,
    expanded: false,
    ...overrides,
  }
}

// ── Phase 15: linked items ──────────────────────────────────────────────────

describe('extractLinkPrefix', () => {
  it('links on "+ "', () => expect(extractLinkPrefix('+ buy milk')).toEqual({ linked: true }))
  it('unlinks on "0+ "', () => expect(extractLinkPrefix('0+ buy milk')).toEqual({ linked: false }))
  it('requires the trailing space / exact prefix', () => {
    expect(extractLinkPrefix('+buy')).toBeNull()
    expect(extractLinkPrefix('0+buy')).toBeNull()
    expect(extractLinkPrefix('a + b')).toBeNull()
  })
})

describe('isTerminalState', () => {
  it('done and cancelled are terminal (they unlock the younger)', () => {
    expect(isTerminalState('done')).toBe(true)
    expect(isTerminalState('cancelled')).toBe(true)
  })
  it('todo and doing are not', () => {
    expect(isTerminalState('todo')).toBe(false)
    expect(isTerminalState('doing')).toBe(false)
  })
})

describe('chainIds', () => {
  it('an unlinked item is a chain of just itself', () => {
    const sibs = [makeItem({ id: 'a' }), makeItem({ id: 'b' })]
    expect(chainIds(sibs, 'a')).toEqual(['a'])
  })
  it('walks up and down a contiguous linked run from any member', () => {
    const sibs = [makeItem({ id: 'a' }), makeItem({ id: 'b', linked: true }), makeItem({ id: 'c', linked: true })]
    expect(chainIds(sibs, 'a')).toEqual(['a', 'b', 'c'])
    expect(chainIds(sibs, 'b')).toEqual(['a', 'b', 'c'])
    expect(chainIds(sibs, 'c')).toEqual(['a', 'b', 'c'])
  })
  it('stops at an unlinked boundary (two separate chains)', () => {
    const sibs = [
      makeItem({ id: 'a' }), makeItem({ id: 'b', linked: true }),
      makeItem({ id: 'c' }), makeItem({ id: 'd', linked: true }),
    ]
    expect(chainIds(sibs, 'b')).toEqual(['a', 'b'])
    expect(chainIds(sibs, 'c')).toEqual(['c', 'd'])
  })
  it('returns [id] when the id is absent', () => expect(chainIds([], 'x')).toEqual(['x']))
})

describe('findChain', () => {
  const divs = DEFAULT_DIVISIONS
  it('chains within a division', () => {
    const day = [makeItem({ id: 'a', division: 'morning' }), makeItem({ id: 'b', division: 'morning', linked: true })]
    expect(findChain(day, [], divs, 'b')).toEqual(['a', 'b'])
  })
  it('is division-bounded — neighbors in different divisions do not chain', () => {
    const day = [makeItem({ id: 'a', division: 'morning' }), makeItem({ id: 'b', division: 'noon', linked: true })]
    expect(findChain(day, [], divs, 'b')).toEqual(['b'])
  })
  it('groups unplaced items in the Anytime band', () => {
    const day = [makeItem({ id: 'a' }), makeItem({ id: 'b', linked: true })]
    expect(findChain(day, [], divs, 'a')).toEqual(['a', 'b'])
  })
  it('chains nested children by their parent.children order', () => {
    const parent = makeItem({ id: 'p', children: [makeItem({ id: 'c1' }), makeItem({ id: 'c2', linked: true })] })
    expect(findChain([parent], [], divs, 'c2')).toEqual(['c1', 'c2'])
  })
  it('chains top-level Inbox items', () => {
    const hold = [makeItem({ id: 'h1' }), makeItem({ id: 'h2', linked: true })]
    expect(findChain([], hold, divs, 'h2')).toEqual(['h1', 'h2'])
  })
})

describe('resolveSiblings / prevSiblingId', () => {
  const divs = DEFAULT_DIVISIONS
  it('resolves a top-level division group and index', () => {
    const day = [makeItem({ id: 'a', division: 'morning' }), makeItem({ id: 'b', division: 'morning' }), makeItem({ id: 'x', division: 'noon' })]
    const g = resolveSiblings(day, [], divs, 'b')!
    expect(g.siblings.map(s => s.id)).toEqual(['a', 'b'])
    expect(g.index).toBe(1)
    expect(prevSiblingId(day, [], divs, 'b')).toBe('a')
  })
  it('first-in-group / not-found → null elder', () => {
    const day = [makeItem({ id: 'a', division: 'morning' })]
    expect(prevSiblingId(day, [], divs, 'a')).toBeNull()
    expect(prevSiblingId(day, [], divs, 'zzz')).toBeNull()
  })
  it('resolves nested children and holding', () => {
    const parent = makeItem({ id: 'p', children: [makeItem({ id: 'c1' }), makeItem({ id: 'c2' })] })
    expect(prevSiblingId([parent], [], divs, 'c2')).toBe('c1')
    expect(prevSiblingId([], [makeItem({ id: 'h1' }), makeItem({ id: 'h2' })], divs, 'h2')).toBe('h1')
  })
})

// ── Flow view (Phase 18) date helpers ─────────────────────────────────────────

describe('addDaysISO', () => {
  it('adds days within a month', () => {
    expect(addDaysISO('2026-07-03', 1)).toBe('2026-07-04')
  })
  it('rolls over month and year boundaries', () => {
    expect(addDaysISO('2026-07-31', 1)).toBe('2026-08-01')
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01')
  })
  it('handles larger offsets', () => {
    expect(addDaysISO('2026-07-03', 30)).toBe('2026-08-02')
  })
})

describe('splitDateSuffix', () => {
  it('splits a dated container id', () => {
    expect(splitDateSuffix('morning@2026-07-04')).toEqual({ base: 'morning', date: '2026-07-04' })
    expect(splitDateSuffix('anytime@2026-07-04')).toEqual({ base: 'anytime', date: '2026-07-04' })
  })
  it('returns just the base when there is no suffix', () => {
    expect(splitDateSuffix('morning')).toEqual({ base: 'morning' })
    expect(splitDateSuffix('holding')).toEqual({ base: 'holding' })
  })
})

// ── timeToMinutes ─────────────────────────────────────────────────────────────

describe('timeToMinutes', () => {
  it('converts midnight', () => expect(timeToMinutes('00:00')).toBe(0))
  it('converts 9:30 AM', () => expect(timeToMinutes('09:30')).toBe(570))
  it('converts 23:59', () => expect(timeToMinutes('23:59')).toBe(1439))
  it('converts 12:00 noon', () => expect(timeToMinutes('12:00')).toBe(720))
})

// ── minutesToTime ─────────────────────────────────────────────────────────────

describe('minutesToTime', () => {
  it('converts 0 to midnight', () => expect(minutesToTime(0)).toBe('00:00'))
  it('converts 570 to 09:30', () => expect(minutesToTime(570)).toBe('09:30'))
  it('converts 1439 to 23:59', () => expect(minutesToTime(1439)).toBe('23:59'))
  it('round-trips with timeToMinutes', () => {
    const cases = ['00:00', '09:30', '12:00', '15:45', '23:59']
    for (const t of cases) {
      expect(minutesToTime(timeToMinutes(t))).toBe(t)
    }
  })
})

// ── formatTime ────────────────────────────────────────────────────────────────

describe('formatTime', () => {
  it('formats midnight as 12 AM', () => expect(formatTime('00:00')).toBe('12 AM'))
  it('formats noon as 12 PM', () => expect(formatTime('12:00')).toBe('12 PM'))
  it('formats 9 AM (no minutes)', () => expect(formatTime('09:00')).toBe('9 AM'))
  it('formats 1:30 PM with suffix when minutes present', () => expect(formatTime('13:30')).toBe('1:30 PM'))
  it('formats 11:45 PM with suffix when minutes present', () => expect(formatTime('23:45')).toBe('11:45 PM'))
})

// ── formatTimeCompact ─────────────────────────────────────────────────────────

describe('formatTimeCompact', () => {
  it('formats 9am without minutes', () => expect(formatTimeCompact('09:00')).toBe('9am'))
  it('formats 1:30pm', () => expect(formatTimeCompact('13:30')).toBe('1:30pm'))
  it('formats midnight as 12am', () => expect(formatTimeCompact('00:00')).toBe('12am'))
  it('formats noon as 12pm', () => expect(formatTimeCompact('12:00')).toBe('12pm'))
})

// ── parseDivisionTime ─────────────────────────────────────────────────────────

describe('parseDivisionTime', () => {
  it('parses a morning time', () => expect(parseDivisionTime('06:00')).toBe(360))
  it('parses bare hour', () => expect(parseDivisionTime('9')).toBe(540))
  it('parses midnight boundary 24:00', () => expect(parseDivisionTime('24:00')).toBe(1440))
  it('parses extended hour 30:00', () => expect(parseDivisionTime('30:00')).toBe(1800))
  it('round-trips with minutesToTime', () => {
    expect(parseDivisionTime(minutesToTime(1800))).toBe(1800)
    expect(parseDivisionTime(minutesToTime(1440))).toBe(1440)
  })
  it('rejects beyond 30:00', () => expect(parseDivisionTime('31:00')).toBeNull())
  it('rejects 30:01 (over 1800)', () => expect(parseDivisionTime('30:01')).toBeNull())
  it('rejects am/pm (24h only)', () => expect(parseDivisionTime('6am')).toBeNull())
  it('rejects bad minutes', () => expect(parseDivisionTime('10:99')).toBeNull())
  it('rejects empty', () => expect(parseDivisionTime('')).toBeNull())
})

// ── parseTimeString ───────────────────────────────────────────────────────────

describe('parseTimeString', () => {
  it('parses "3pm" as 15:00', () => expect(parseTimeString('3pm')).toBe(15 * 60))
  it('parses "3am" as 03:00', () => expect(parseTimeString('3am')).toBe(3 * 60))
  it('parses "12pm" as noon', () => expect(parseTimeString('12pm')).toBe(12 * 60))
  it('parses "12am" as midnight', () => expect(parseTimeString('12am')).toBe(0))
  it('parses "3:30 pm"', () => expect(parseTimeString('3:30 pm')).toBe(15 * 60 + 30))
  it('parses "9:15 AM"', () => expect(parseTimeString('9:15 AM')).toBe(9 * 60 + 15))
  it('accepts unambiguous 24-hr "15"', () => expect(parseTimeString('15')).toBe(15 * 60))
  it('accepts unambiguous 24-hr "13:30"', () => expect(parseTimeString('13:30')).toBe(13 * 60 + 30))
  it('rejects ambiguous "3:00" (no AM/PM)', () => expect(parseTimeString('3:00')).toBeNull())
  it('rejects ambiguous "3" (no AM/PM)', () => expect(parseTimeString('3')).toBeNull())
  it('rejects "12" (no AM/PM, 12 is ambiguous)', () => expect(parseTimeString('12')).toBeNull())
  it('rejects non-time strings', () => expect(parseTimeString('abc')).toBeNull())
  it('rejects empty string', () => expect(parseTimeString('')).toBeNull())
  it('rejects invalid hour "13pm"', () => expect(parseTimeString('13pm')).toBeNull())
  it('rejects invalid minute ":99"', () => expect(parseTimeString('3:99pm')).toBeNull())
})

// ── extractTimePrefixFromInput ────────────────────────────────────────────────

describe('extractTimePrefixFromInput', () => {
  it('extracts start time from "3pm task"', () => {
    const r = extractTimePrefixFromInput('3pm task')
    expect(r).toMatchObject({ startTime: '15:00', rest: 'task' })
    expect(r?.endTime).toBeUndefined()
  })

  it('extracts range from "3pm-5pm meeting"', () => {
    const r = extractTimePrefixFromInput('3pm-5pm meeting')
    expect(r).toMatchObject({ startTime: '15:00', endTime: '17:00', rest: 'meeting' })
  })

  it('extracts end-only from "- 5pm task"', () => {
    const r = extractTimePrefixFromInput('- 5pm task')
    expect(r).toMatchObject({ endTime: '17:00', rest: 'task' })
    expect(r?.startTime).toBeUndefined()
  })

  it('uses em-dash as range separator', () => {
    const r = extractTimePrefixFromInput('3pm–5pm meeting')
    expect(r).toMatchObject({ startTime: '15:00', endTime: '17:00' })
  })

  it('returns null for plain text', () => {
    expect(extractTimePrefixFromInput('plain text')).toBeNull()
  })

  it('returns null for ambiguous time', () => {
    expect(extractTimePrefixFromInput('3:00 task')).toBeNull()
  })

  it('handles 24-hr range', () => {
    const r = extractTimePrefixFromInput('13-15 meeting')
    expect(r).toMatchObject({ startTime: '13:00', endTime: '15:00' })
  })
})

// ── stripPrefix ───────────────────────────────────────────────────────────────

describe('stripPrefix', () => {
  it('converts "# foo" to block', () => {
    expect(stripPrefix('# foo')).toEqual({ stripped: 'foo', newType: 'block' })
  })
  it('converts "- foo" to note', () => {
    expect(stripPrefix('- foo')).toEqual({ stripped: 'foo', newType: 'note' })
  })
  it('converts "* foo" to task', () => {
    expect(stripPrefix('* foo')).toEqual({ stripped: 'foo', newType: 'task' })
  })
  it('returns null type for plain text', () => {
    expect(stripPrefix('plain')).toEqual({ stripped: 'plain', newType: null })
  })
  it('requires space after prefix', () => {
    expect(stripPrefix('#foo')).toEqual({ stripped: '#foo', newType: null })
  })
  it('converts "[ ] foo" to task with markUndone', () => {
    expect(stripPrefix('[ ] foo')).toEqual({ stripped: 'foo', newType: 'task', markUndone: true })
  })
  it('converts bare "[ ] " (no trailing text) to task with markUndone', () => {
    expect(stripPrefix('[ ] ')).toEqual({ stripped: '', newType: 'task', markUndone: true })
  })
  it('does not match "[]foo" without space', () => {
    expect(stripPrefix('[]foo')).toEqual({ stripped: '[]foo', newType: null })
  })
  it('converts "[x] foo" to task with markDone', () => {
    expect(stripPrefix('[x] foo')).toEqual({ stripped: 'foo', newType: 'task', markDone: true })
  })
  it('[x] bare strips to empty string with markDone', () => {
    expect(stripPrefix('[x] ')).toMatchObject({ stripped: '', newType: 'task', markDone: true })
  })
  it('converts "[.] foo" to task with markDoing (in progress)', () => {
    expect(stripPrefix('[.] foo')).toEqual({ stripped: 'foo', newType: 'task', markDoing: true })
  })
  it('[.] bare strips to empty string with markDoing', () => {
    expect(stripPrefix('[.] ')).toMatchObject({ stripped: '', newType: 'task', markDoing: true })
  })
})

// ── extractPriorityPrefix ─────────────────────────────────────────────────────

describe('extractPriorityPrefix', () => {
  it('detects ! prefix → priority 1', () => {
    expect(extractPriorityPrefix('! foo')).toEqual({ priority: 1, rest: 'foo' })
  })
  it('detects !! prefix → priority 2', () => {
    expect(extractPriorityPrefix('!! foo')).toEqual({ priority: 2, rest: 'foo' })
  })
  it('detects !!! prefix → priority 3', () => {
    expect(extractPriorityPrefix('!!! foo')).toEqual({ priority: 3, rest: 'foo' })
  })
  it('requires space after !', () => {
    expect(extractPriorityPrefix('!foo')).toBeNull()
  })
  it('detects 0! prefix → priority 0 (clear)', () => {
    expect(extractPriorityPrefix('0! foo')).toEqual({ priority: 0, rest: 'foo' })
  })
  it('returns null for plain text', () => {
    expect(extractPriorityPrefix('hello')).toBeNull()
  })
  it('strips only prefix, leaves rest intact', () => {
    expect(extractPriorityPrefix('! buy milk')).toEqual({ priority: 1, rest: 'buy milk' })
  })
})

// ── flatDayOrder ──────────────────────────────────────────────────────────────

describe('flatDayOrder', () => {
  it('returns empty array for no items', () => {
    expect(flatDayOrder([])).toEqual([])
  })

  it('orders items by division', () => {
    const items = [
      makeItem({ id: 'a2', division: 'afternoon' }),
      makeItem({ id: 'm1', division: 'morning' }),
      makeItem({ id: 'a1', division: 'afternoon' }),
    ]
    expect(flatDayOrder(items)).toEqual(['m1', 'a2', 'a1'])
  })

  it('puts items with no division in Anytime first (before all divisions)', () => {
    const divItem = makeItem({ id: 'div', division: 'morning' })
    const anyItem = makeItem({ id: 'any' })
    expect(flatDayOrder([divItem, anyItem])).toEqual(['any', 'div'])
  })

  it('treats an unknown division id as Anytime (leads the order)', () => {
    const stale = makeItem({ id: 'stale', division: 'deleted-division' })
    const divItem = makeItem({ id: 'div', division: 'morning' })
    expect(flatDayOrder([divItem, stale])).toEqual(['stale', 'div'])
  })

  it('includes expanded children inline', () => {
    const child = makeItem({ id: 'child' })
    const parent = makeItem({ id: 'parent', division: 'morning', expanded: true, children: [child] })
    expect(flatDayOrder([parent])).toEqual(['parent', 'child'])
  })

  it('excludes collapsed children', () => {
    const child = makeItem({ id: 'child' })
    const parent = makeItem({ id: 'parent', division: 'morning', expanded: false, children: [child] })
    expect(flatDayOrder([parent])).toEqual(['parent'])
  })

  it('follows DEFAULT_DIVISIONS order', () => {
    const ids = DEFAULT_DIVISIONS.map(d => d.id)
    const items = [...ids].reverse().map(id => makeItem({ id, division: id }))
    expect(flatDayOrder(items)).toEqual(ids)
  })

  it('follows a custom divisions order when one is passed', () => {
    const custom = [
      { id: 'evening', name: 'Evening', color: '#000', startMinutes: 0, endMinutes: 60 },
      { id: 'morning', name: 'Morning', color: '#000', startMinutes: 60, endMinutes: 120 },
    ]
    const items = [
      makeItem({ id: 'm', division: 'morning' }),
      makeItem({ id: 'e', division: 'evening' }),
    ]
    expect(flatDayOrder(items, custom)).toEqual(['e', 'm'])
  })
})

// ── cloneItemsWithNewIds ──────────────────────────────────────────────────────

describe('cloneItemsWithNewIds', () => {
  function allIds(items: ReturnType<typeof makeItem>[]): string[] {
    return items.flatMap(i => [i.id, ...allIds(i.children)])
  }

  it('regenerates every id including nested children', () => {
    const tree = [
      makeItem({ id: 'a', children: [makeItem({ id: 'b', children: [makeItem({ id: 'c' })] })] }),
      makeItem({ id: 'd' }),
    ]
    const cloned = cloneItemsWithNewIds(tree)
    const oldIds = new Set(allIds(tree))
    for (const id of allIds(cloned)) expect(oldIds.has(id)).toBe(false)
  })

  it('produces globally unique ids (incl. siblings created together)', () => {
    const tree = [makeItem({ id: 'a' }), makeItem({ id: 'b' }), makeItem({ id: 'c' })]
    const ids = allIds(cloneItemsWithNewIds(tree))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('preserves all non-id fields at every depth', () => {
    const tree = [
      makeItem({ id: 'a', text: 'parent', type: 'block', priority: 2, division: 'morning', startTime: '09:00',
        children: [makeItem({ id: 'b', text: 'child', state: 'done', expanded: true })] }),
    ]
    const cloned = cloneItemsWithNewIds(tree)
    expect(cloned[0]).toMatchObject({ text: 'parent', type: 'block', priority: 2, division: 'morning', startTime: '09:00' })
    expect(cloned[0].children[0]).toMatchObject({ text: 'child', state: 'done', expanded: true })
  })

  it('does not mutate the input', () => {
    const tree = [makeItem({ id: 'a', children: [makeItem({ id: 'b' })] })]
    cloneItemsWithNewIds(tree)
    expect(tree[0].id).toBe('a')
    expect(tree[0].children[0].id).toBe('b')
  })
})

// ── newId ─────────────────────────────────────────────────────────────────────

describe('newId', () => {
  it('uses the given prefix and is unique across calls', () => {
    const a = newId('item')
    const b = newId('item')
    expect(a.startsWith('item-')).toBe(true)
    expect(a).not.toBe(b)
  })
  it('defaults to the item prefix', () => {
    expect(newId().startsWith('item-')).toBe(true)
  })
})

// ── view-state eviction (stripViewState / collectExpanded / applyExpanded) ─────

describe('view-state eviction', () => {
  function state(): AppState {
    return {
      days: { '2026-05-30': { items: [
        makeItem({ id: 'a', expanded: true, children: [makeItem({ id: 'b', expanded: false })] }),
      ] } },
      inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [makeItem({ id: 'h', expanded: true })] }],
      activeInboxId: 'inbox-default',
      selectedDate: '2026-05-30',
    }
  }

  it('stripViewState removes expanded everywhere and drops selectedDate', () => {
    const stripped = stripViewState(state())
    expect('selectedDate' in stripped).toBe(false)
    const a = stripped.days['2026-05-30'].items[0]
    expect('expanded' in a).toBe(false)
    expect('expanded' in a.children[0]).toBe(false)
    expect('expanded' in stripped.inboxes[0].items[0]).toBe(false)
  })

  it('stripViewState does not mutate the input', () => {
    const s = state()
    stripViewState(s)
    expect(s.days['2026-05-30'].items[0].expanded).toBe(true)
  })

  it('collectExpanded + applyExpanded round-trips expand state by id', () => {
    const map = collectExpanded(state())
    expect(map).toMatchObject({ a: true, b: false, h: true })
    // Simulate server items (content-only) and re-apply the device-local map.
    const serverItems = [makeItem({ id: 'a', expanded: false, children: [makeItem({ id: 'b', expanded: false })] })]
    const restored = applyExpanded(serverItems, map)
    expect(restored[0].expanded).toBe(true)
    expect(restored[0].children[0].expanded).toBe(false)
  })

  it('defaults unknown ids to expanded on a fresh session (strip → apply, empty map)', () => {
    // Server items have expanded stripped; a fresh device has no local map.
    const stripped = stripViewState({ days: { d: { items: [makeItem({ id: 'new' })] } }, inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [] }], activeInboxId: 'inbox-default', selectedDate: '' })
    const restored = applyExpanded(stripped.days.d.items, {})
    expect(restored[0].expanded).toBe(true)
  })

  it('applyExpanded still honors an explicit local collapse over the default', () => {
    const restored = applyExpanded([makeItem({ id: 'a' })], { a: false })
    expect(restored[0].expanded).toBe(false)
  })
})

// ── normalizeInboxes (Phase 19 migration) ───────────────────────────────────────

describe('normalizeInboxes', () => {
  it('wraps a legacy holdingItems array into a single default inbox', () => {
    const inboxes = normalizeInboxes({ holdingItems: [makeItem({ id: 'h' })] })
    expect(inboxes).toEqual([{ id: 'inbox-default', name: 'Inbox', items: [makeItem({ id: 'h' })] }])
  })

  it('wraps an absent holdingItems into an empty default inbox', () => {
    expect(normalizeInboxes({})).toEqual([{ id: 'inbox-default', name: 'Inbox', items: [] }])
  })

  it('passes through an existing non-empty inboxes array unchanged', () => {
    const inboxes = [{ id: 'custom', name: 'Custom', items: [] }]
    expect(normalizeInboxes({ inboxes })).toBe(inboxes)
  })

  it('falls back to the default inbox for a corrupt empty inboxes array', () => {
    expect(normalizeInboxes({ inboxes: [] })).toEqual([{ id: 'inbox-default', name: 'Inbox', items: [] }])
  })

  it('is deterministic — two independent normalizations of the same legacy data land on the same id', () => {
    const a = normalizeInboxes({ holdingItems: [] })
    const b = normalizeInboxes({ holdingItems: [] })
    expect(a[0].id).toBe(b[0].id)
  })
})

// ── appendHistory (Phase 21 provenance cap) ─────────────────────────────────────

describe('appendHistory', () => {
  const entry = (n: number) => ({ type: 'created' as const, at: String(n) })

  it('appends to an empty/absent history', () => {
    expect(appendHistory(undefined, entry(1))).toEqual([entry(1)])
    expect(appendHistory([], entry(1))).toEqual([entry(1)])
  })

  it('appends after existing entries, oldest first', () => {
    expect(appendHistory([entry(1)], entry(2))).toEqual([entry(1), entry(2)])
  })

  it('caps to the most recent 20 entries, dropping the oldest', () => {
    const full = Array.from({ length: 20 }, (_, i) => entry(i))
    const next = appendHistory(full, entry(20))
    expect(next).toHaveLength(20)
    expect(next[0]).toEqual(entry(1))
    expect(next.at(-1)).toEqual(entry(20))
  })
})

// ── parseDayTemplate ──────────────────────────────────────────────────────────

describe('parseDayTemplate', () => {
  const validItem = { id: 'a', text: 'x', type: 'task', children: [] }

  it('accepts a valid template and returns its items', () => {
    const items = parseDayTemplate({ hissycalDayTemplate: 1, items: [validItem] })
    expect(items).toHaveLength(1)
    expect(items![0].id).toBe('a')
  })

  it('accepts nested children', () => {
    const nested = { id: 'p', text: 'p', type: 'block', children: [validItem] }
    expect(parseDayTemplate({ hissycalDayTemplate: 1, items: [nested] })).not.toBeNull()
  })

  it('rejects a missing/wrong marker', () => {
    expect(parseDayTemplate({ items: [validItem] })).toBeNull()
    expect(parseDayTemplate({ hissycalDayTemplate: 2, items: [validItem] })).toBeNull()
  })

  it('rejects when items is not an array', () => {
    expect(parseDayTemplate({ hissycalDayTemplate: 1, items: {} })).toBeNull()
  })

  it('rejects items with a bad shape', () => {
    expect(parseDayTemplate({ hissycalDayTemplate: 1, items: [{ id: 'a', type: 'task' }] })).toBeNull()
    expect(parseDayTemplate({ hissycalDayTemplate: 1, items: [{ id: 'a', text: 'x', type: 'bogus', children: [] }] })).toBeNull()
  })

  it('rejects non-objects', () => {
    expect(parseDayTemplate(null)).toBeNull()
    expect(parseDayTemplate('hello')).toBeNull()
  })
})

// ── flatHoldingOrder ──────────────────────────────────────────────────────────

describe('flatHoldingOrder', () => {
  it('returns item IDs in list order', () => {
    const items = [makeItem({ id: 'a' }), makeItem({ id: 'b' })]
    expect(flatHoldingOrder(items)).toEqual(['a', 'b'])
  })

  it('includes expanded children inline', () => {
    const child = makeItem({ id: 'child' })
    const parent = makeItem({ id: 'parent', expanded: true, children: [child] })
    expect(flatHoldingOrder([parent])).toEqual(['parent', 'child'])
  })

  it('excludes collapsed children', () => {
    const child = makeItem({ id: 'child' })
    const parent = makeItem({ id: 'parent', expanded: false, children: [child] })
    expect(flatHoldingOrder([parent])).toEqual(['parent'])
  })
})

// ── findItemById ──────────────────────────────────────────────────────────────

describe('findItemById', () => {
  it('finds a top-level item', () => {
    const a = makeItem({ id: 'a', text: 'Alpha' })
    const b = makeItem({ id: 'b', text: 'Beta' })
    expect(findItemById([a, b], 'b')).toBe(b)
  })

  it('finds a nested child', () => {
    const child = makeItem({ id: 'child', text: 'Child' })
    const parent = makeItem({ id: 'parent', children: [child] })
    expect(findItemById([parent], 'child')).toBe(child)
  })

  it('finds a deeply nested item', () => {
    const deep = makeItem({ id: 'deep', text: 'Deep' })
    const mid = makeItem({ id: 'mid', children: [deep] })
    const root = makeItem({ id: 'root', children: [mid] })
    expect(findItemById([root], 'deep')).toBe(deep)
  })

  it('returns null when not found', () => {
    const a = makeItem({ id: 'a' })
    expect(findItemById([a], 'missing')).toBeNull()
  })

  it('returns null on empty list', () => {
    expect(findItemById([], 'x')).toBeNull()
  })
})

// ── rangeBetween (Phase 10 multi-select) ──────────────────────────────────────

describe('rangeBetween', () => {
  const order = ['a', 'b', 'c', 'd', 'e']

  it('returns the inclusive range between two ids', () => {
    expect(rangeBetween(order, 'b', 'd')).toEqual(['b', 'c', 'd'])
  })

  it('works regardless of anchor direction', () => {
    expect(rangeBetween(order, 'd', 'b')).toEqual(['b', 'c', 'd'])
  })

  it('returns a single id when both anchors are the same', () => {
    expect(rangeBetween(order, 'c', 'c')).toEqual(['c'])
  })

  it('falls back to just the anchors when one is not in the order', () => {
    expect(rangeBetween(order, 'a', 'zz')).toEqual(['a', 'zz'])
  })
})

describe('stepCursor', () => {
  const order = ['a', 'b', 'c']

  it('steps down and up one item', () => {
    expect(stepCursor(order, 'a', 'down')).toBe('b')
    expect(stepCursor(order, 'b', 'up')).toBe('a')
  })

  it('returns null at the ends', () => {
    expect(stepCursor(order, 'c', 'down')).toBeNull()
    expect(stepCursor(order, 'a', 'up')).toBeNull()
  })

  it('returns null when the current id is null or not in the order', () => {
    expect(stepCursor(order, null, 'down')).toBeNull()
    expect(stepCursor(order, 'zz', 'down')).toBeNull()
  })
})

describe('cursorAfterDelete', () => {
  const order = ['a', 'b', 'c']

  it('returns the previous item', () => {
    expect(cursorAfterDelete(order, 'b')).toBe('a')
    expect(cursorAfterDelete(order, 'c')).toBe('b')
  })

  it('returns null when the deleted item was first or missing', () => {
    expect(cursorAfterDelete(order, 'a')).toBeNull()
    expect(cursorAfterDelete(order, 'zz')).toBeNull()
  })
})

describe('matchCategoryPrefix', () => {
  const cats: CategoryConfig[] = [
    { id: 'c1', shortcode: 'HC', name: 'HissyCal', color: '#eab308' },
    { id: 'c2', shortcode: 'WK', name: 'Work', color: '#2563eb' },
  ]

  it('matches a shortcode followed by a space and returns the rest', () => {
    expect(matchCategoryPrefix('HC ship it', cats)).toEqual({ category: cats[0], rest: 'ship it' })
  })

  it('is case-sensitive', () => {
    expect(matchCategoryPrefix('hc ship it', cats)).toBeNull()
  })

  it('requires a trailing space', () => {
    expect(matchCategoryPrefix('HCship', cats)).toBeNull()
    expect(matchCategoryPrefix('HC', cats)).toBeNull()
  })

  it('only matches at the start, not mid-string', () => {
    expect(matchCategoryPrefix('do HC later', cats)).toBeNull()
  })

  it('returns the first matching category', () => {
    expect(matchCategoryPrefix('WK standup', cats)?.category).toBe(cats[1])
  })

  it('returns null for empty text or empty category list', () => {
    expect(matchCategoryPrefix('', cats)).toBeNull()
    expect(matchCategoryPrefix('HC ship it', [])).toBeNull()
  })

  it('keeps an empty rest when only the shortcode and a space are typed', () => {
    expect(matchCategoryPrefix('HC ', cats)).toEqual({ category: cats[0], rest: '' })
  })
})

describe('categoryPillStyle', () => {
  it('builds a soft theme-aware fill with ink text and a color hairline', () => {
    expect(categoryPillStyle('#eab308')).toEqual({
      backgroundColor: 'color-mix(in srgb, #eab308 30%, var(--bg-surface))',
      color: 'var(--text-1)',
      boxShadow: 'inset 0 0 0 1px color-mix(in srgb, #eab308 70%, var(--text-1))',
    })
  })

  it('keeps the same theme-aware formula for any color (incl. black/white)', () => {
    expect(categoryPillStyle('#ffffff').backgroundColor).toBe('color-mix(in srgb, #ffffff 30%, var(--bg-surface))')
    expect(categoryPillStyle('#000000').color).toBe('var(--text-1)')
  })
})

describe('todayISO (logical today)', () => {
  it('is the calendar date at or after the day-start hour', () => {
    expect(todayISO(6, new Date(2026, 5, 12, 6, 0))).toBe('2026-06-12')
    expect(todayISO(6, new Date(2026, 5, 12, 14, 30))).toBe('2026-06-12')
  })

  it('is still yesterday before the day-start hour', () => {
    expect(todayISO(6, new Date(2026, 5, 12, 0, 0))).toBe('2026-06-11')
    expect(todayISO(6, new Date(2026, 5, 12, 5, 59))).toBe('2026-06-11')
  })

  it('rolls across month and year boundaries', () => {
    expect(todayISO(6, new Date(2026, 6, 1, 2, 0))).toBe('2026-06-30')
    expect(todayISO(6, new Date(2027, 0, 1, 3, 0))).toBe('2026-12-31')
  })

  it('with a day start of 0, midnight already belongs to the new day', () => {
    expect(todayISO(0, new Date(2026, 5, 12, 0, 0))).toBe('2026-06-12')
  })
})

describe('logicalNowMinutes', () => {
  it('is plain minutes-of-day from the day-start hour onward', () => {
    expect(logicalNowMinutes(6, new Date(2026, 5, 12, 6, 0))).toBe(360)
    expect(logicalNowMinutes(6, new Date(2026, 5, 12, 14, 30))).toBe(870)
  })

  it('extends past 1440 between midnight and the day-start hour', () => {
    expect(logicalNowMinutes(6, new Date(2026, 5, 12, 0, 0))).toBe(1440)  // 24:00
    expect(logicalNowMinutes(6, new Date(2026, 5, 12, 1, 15))).toBe(1515) // 25:15
    expect(logicalNowMinutes(6, new Date(2026, 5, 12, 5, 59))).toBe(1799)
  })
})

describe('readDayStartHour', () => {
  afterEach(() => localStorage.removeItem('hissycal-prefs-v1'))

  it('reads the hour from the shared prefs blob', () => {
    localStorage.setItem('hissycal-prefs-v1', JSON.stringify({ dayStartHour: 9 }))
    expect(readDayStartHour()).toBe(9)
  })

  it('falls back to the default when absent or malformed', () => {
    expect(readDayStartHour()).toBe(DEFAULT_DAY_START_HOUR)
    localStorage.setItem('hissycal-prefs-v1', JSON.stringify({ dayStartHour: 'late' }))
    expect(readDayStartHour()).toBe(DEFAULT_DAY_START_HOUR)
    localStorage.setItem('hissycal-prefs-v1', 'not json')
    expect(readDayStartHour()).toBe(DEFAULT_DAY_START_HOUR)
  })

  it('is the default for todayISO, so zero-arg callers honor the setting', () => {
    localStorage.setItem('hissycal-prefs-v1', JSON.stringify({ dayStartHour: 23 }))
    // 22:00 with a 23:00 day start → still "yesterday" regardless of the real clock.
    expect(todayISO(readDayStartHour(), new Date(2026, 5, 12, 22, 0))).toBe('2026-06-11')
  })
})

// ── Per-day division config (Phase 14) ────────────────────────────────────────

describe('effectiveDivisions', () => {
  const snapshot = [{ id: 's', name: 'Snap', color: '#000', startMinutes: 0, endMinutes: 1440 }]

  it('returns the day snapshot when present', () => {
    expect(effectiveDivisions({ items: [], divisions: snapshot }, DEFAULT_DIVISIONS)).toBe(snapshot)
  })

  it('falls back to the settings template for a tracking day', () => {
    expect(effectiveDivisions({ items: [] }, DEFAULT_DIVISIONS)).toBe(DEFAULT_DIVISIONS)
  })

  it('falls back for a day with no DayData at all', () => {
    expect(effectiveDivisions(undefined, DEFAULT_DIVISIONS)).toBe(DEFAULT_DIVISIONS)
  })
})

describe('formatDivisionMinutes', () => {
  it('formats in-day boundaries compactly', () => {
    expect(formatDivisionMinutes(360)).toBe('6am')
    expect(formatDivisionMinutes(750)).toBe('12:30pm')
    expect(formatDivisionMinutes(0)).toBe('12am')
  })

  it('shows 1440 as next midnight (12am), not 24:00', () => {
    expect(formatDivisionMinutes(1440)).toBe('12am')
  })

  it('uses the raw extended notation past midnight', () => {
    expect(formatDivisionMinutes(1500)).toBe('25:00')
    expect(formatDivisionMinutes(1800)).toBe('30:00')
  })
})
