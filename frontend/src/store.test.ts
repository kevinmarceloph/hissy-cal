import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act, cleanup } from '@testing-library/react'
import { useCalendarStore } from './store'
import { useSettings } from './hooks/useSettings'
import { DEFAULT_DIVISIONS, todayISO } from './utils'
import type { AppState, CalendarItem } from './types'

// Mock the backend client; default to disabled so existing (local-only) tests are unaffected.
const apiMock = vi.hoisted(() => ({
  isBackendEnabled: vi.fn(() => false),
  fetchState: vi.fn(),
  saveState: vi.fn(),
  getApiToken: vi.fn(() => ''),
  setApiToken: vi.fn(),
  SaveConflictError: class SaveConflictError extends Error {
    server: { data: AppState | null; updated_at: string | null }
    constructor(server: { data: AppState | null; updated_at: string | null }) {
      super('saveState conflict')
      this.name = 'SaveConflictError'
      this.server = server
    }
  },
}))
vi.mock('./api/state', () => apiMock)

// ── Helpers ───────────────────────────────────────────────────────────────────

// The store's logical today (day-start-hour aware) — must match the store's own computation
// or these tests break when run between midnight and the day-start hour.
const TODAY = todayISO()

function makeItem(id: string, overrides: Partial<CalendarItem> = {}): CalendarItem {
  return {
    id,
    type: 'task',
    text: id,
    children: [],
    state: 'todo',
    priority: 0,
    expanded: false,
    ...overrides,
  }
}

// `holdingItems` is a convenience shorthand accepted by the (many) existing single-inbox
// tests — it's wrapped into one default inbox (id 'inbox-default', matching the migration
// fallback id). Tests exercising multiple inboxes pass `inboxes`/`activeInboxId` directly,
// which override the default below via the `...rest` spread.
function initialState(overrides: Partial<AppState> & { holdingItems?: CalendarItem[] } = {}): AppState {
  const { holdingItems, ...rest } = overrides
  return {
    selectedDate: TODAY,
    days: { [TODAY]: { items: [] } },
    inboxes: [{ id: 'inbox-default', name: 'Inbox', items: holdingItems ?? [] }],
    activeInboxId: 'inbox-default',
    ...rest,
  }
}

function seedLocalStorage(state: AppState) {
  localStorage.setItem('hissycal-state-v8', JSON.stringify(state))
}

// Render the store with a real useSettings() instance, mirroring App.tsx — so settings sync
// and the cross-band BAND_ORDER are exercised against the actual prefs blob.
function renderStore() {
  return renderHook(() => useCalendarStore(useSettings()))
}

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear()
})

// Unmount each rendered store hook so its effects (debounced PUT timer, visibilitychange
// listener) are torn down and can't leak into a later test.
afterEach(() => { cleanup() })

// ── moveItemToHolding ─────────────────────────────────────────────────────────

describe('moveItemToHolding', () => {
  it('moves a day item to holding and clears startTime/division', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { startTime: '09:00', division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToHolding('a'))
    expect(result.current.state.inboxes[0].items).toHaveLength(1)
    expect(result.current.state.inboxes[0].items[0].id).toBe('a')
    expect(result.current.state.inboxes[0].items[0].startTime).toBeUndefined()
    expect(result.current.state.inboxes[0].items[0].division).toBeUndefined()
    expect(result.current.state.days[TODAY].items).toHaveLength(0)
  })

  it('moves a holding item that is already in holding — no-op on holding items (extracts and re-adds)', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('h')],
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToHolding('h'))
    expect(result.current.state.inboxes[0].items).toHaveLength(1)
  })
})

// ── moveItemToSlot ────────────────────────────────────────────────────────────

describe('moveItemToSlot', () => {
  it('moves a holding item to a scheduled time on today', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('h')],
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToSlot('h', '09:00'))
    expect(result.current.state.inboxes[0].items).toHaveLength(0)
    const dayItems = result.current.state.days[TODAY].items
    expect(dayItems).toHaveLength(1)
    expect(dayItems[0].startTime).toBe('09:00')
    expect(dayItems[0].division).toBeUndefined()
  })

  it('is a no-op if item is already at that time on today', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { startTime: '09:00' })] } },
    }))
    const { result } = renderStore()
    const before = result.current.state
    act(() => result.current.moveItemToSlot('a', '09:00'))
    expect(result.current.state).toBe(before)
  })
})

// ── moveItemToDivision ────────────────────────────────────────────────────────

describe('moveItemToDivision', () => {
  it('moves item to division and preserves startTime', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('h', { startTime: '10:00' })],
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToDivision('h', 'morning'))
    const dayItems = result.current.state.days[TODAY].items
    expect(dayItems[0].division).toBe('morning')
    expect(dayItems[0].startTime).toBe('10:00')
    expect(result.current.state.inboxes[0].items).toHaveLength(0)
  })
})

// ── rescheduleItem ────────────────────────────────────────────────────────────

describe('rescheduleItem', () => {
  const OTHER = '2026-12-25'

  it('moves an item to another day into a division, preserving startTime', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { startTime: '09:00', division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.rescheduleItem('a', OTHER, 'evening'))
    expect(result.current.state.days[TODAY].items).toHaveLength(0)
    const moved = result.current.state.days[OTHER].items
    expect(moved).toHaveLength(1)
    expect(moved[0].id).toBe('a')
    expect(moved[0].division).toBe('evening')
    expect(moved[0].startTime).toBe('09:00')
  })

  it('clears division when none is given (lands in Anytime)', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.rescheduleItem('a', OTHER))
    expect(result.current.state.days[OTHER].items[0].division).toBeUndefined()
  })

  it('re-schedules a holding item onto a day', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('h')] }))
    const { result } = renderStore()
    act(() => result.current.rescheduleItem('h', OTHER, 'noon'))
    expect(result.current.state.inboxes[0].items).toHaveLength(0)
    expect(result.current.state.days[OTHER].items[0].id).toBe('h')
    expect(result.current.state.days[OTHER].items[0].division).toBe('noon')
  })
})

// ── Bulk variants (Phase 10 multi-select) ─────────────────────────────────────

describe('moveItemsToHolding', () => {
  it('moves several day items to holding in the given order, clearing startTime/division', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('a', { startTime: '09:00', division: 'morning' }),
        makeItem('b'),
        makeItem('c', { division: 'noon' }),
      ] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemsToHolding(['c', 'a']))
    expect(result.current.state.days[TODAY].items.map(i => i.id)).toEqual(['b'])
    expect(result.current.state.inboxes[0].items.map(i => i.id)).toEqual(['c', 'a'])
    for (const moved of result.current.state.inboxes[0].items) {
      expect(moved.startTime).toBeUndefined()
      expect(moved.division).toBeUndefined()
    }
  })

  it('a selected child travels with its selected parent (parent first in visual order)', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('parent', { children: [makeItem('child')], expanded: true }),
      ] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemsToHolding(['parent', 'child']))
    expect(result.current.state.inboxes[0].items).toHaveLength(1)
    expect(result.current.state.inboxes[0].items[0].id).toBe('parent')
    expect(result.current.state.inboxes[0].items[0].children.map(c => c.id)).toEqual(['child'])
  })

  it('skips unknown ids and is a no-op state-wise when nothing matches', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a')] } },
    }))
    const { result } = renderStore()
    const before = result.current.state
    act(() => result.current.moveItemsToHolding(['nope']))
    expect(result.current.state).toBe(before)
  })
})

describe('rescheduleItems', () => {
  const OTHER = '2026-12-25'

  it('moves a mix of day and holding items onto a date, preserving startTime', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { startTime: '09:00', division: 'morning' })] } },
      holdingItems: [makeItem('h')],
    }))
    const { result } = renderStore()
    act(() => result.current.rescheduleItems(['a', 'h'], OTHER))
    expect(result.current.state.days[TODAY].items).toHaveLength(0)
    expect(result.current.state.inboxes[0].items).toHaveLength(0)
    const moved = result.current.state.days[OTHER].items
    expect(moved.map(i => i.id)).toEqual(['a', 'h'])
    expect(moved[0].startTime).toBe('09:00')
    expect(moved[0].division).toBeUndefined() // no division given → Anytime
  })

  it('applies a division to every moved item when given', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a'), makeItem('b')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.rescheduleItems(['a', 'b'], OTHER, 'evening'))
    expect(result.current.state.days[OTHER].items.map(i => i.division)).toEqual(['evening', 'evening'])
  })
})

describe('deleteItems (bulk)', () => {
  it('removes every listed id from day + inbox trees', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a'), makeItem('b'), makeItem('c')] } },
      holdingItems: [makeItem('h')],
    }))
    const { result } = renderStore()
    act(() => result.current.deleteItems(['a', 'c', 'h']))
    expect(result.current.state.days[TODAY].items.map(i => i.id)).toEqual(['b'])
    expect(result.current.state.inboxes[0].items).toHaveLength(0)
  })

  it('a selected child is a harmless no-op once its selected parent is removed', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('parent', { children: [makeItem('child')], expanded: true }), makeItem('b')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.deleteItems(['parent', 'child']))
    expect(result.current.state.days[TODAY].items.map(i => i.id)).toEqual(['b'])
  })
})

describe('setStateForItems (bulk)', () => {
  it('sets the state on every listed id', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a'), makeItem('b'), makeItem('c')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setStateForItems(['a', 'c'], 'done'))
    const byId = Object.fromEntries(result.current.state.days[TODAY].items.map(i => [i.id, i.state]))
    expect(byId).toEqual({ a: 'done', b: 'todo', c: 'done' })
  })

  it('a terminal state severs the link on a selected item\'s younger sibling', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('a', { division: 'morning' }),
        makeItem('b', { division: 'morning', linked: true }),
      ] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setStateForItems(['a'], 'done'))
    const b = result.current.state.days[TODAY].items.find(i => i.id === 'b')
    expect(b?.linked).toBeUndefined()
  })
})

describe('convertTypeForItems (bulk)', () => {
  it('converts every listed id, forcing expanded when converting to a block', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { expanded: false }), makeItem('b'), makeItem('c', { expanded: false })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.convertTypeForItems(['a', 'c'], 'block'))
    const items = result.current.state.days[TODAY].items
    expect(items.find(i => i.id === 'a')).toMatchObject({ type: 'block', expanded: true })
    expect(items.find(i => i.id === 'b')).toMatchObject({ type: 'task' })
    expect(items.find(i => i.id === 'c')).toMatchObject({ type: 'block', expanded: true })
  })
})

describe('setPriorityForItems (bulk)', () => {
  it('sets the priority on every listed id, leaving others untouched', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a'), makeItem('b', { priority: 1 }), makeItem('c')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setPriorityForItems(['a', 'c'], 2))
    const byId = Object.fromEntries(result.current.state.days[TODAY].items.map(i => [i.id, i.priority]))
    expect(byId).toEqual({ a: 2, b: 1, c: 2 })
  })

  it('clears priority to 0 across the selection', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { priority: 3 }), makeItem('b', { priority: 2 })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setPriorityForItems(['a', 'b'], 0))
    expect(result.current.state.days[TODAY].items.map(i => i.priority)).toEqual([0, 0])
  })
})

// ── moveItemSibling cross-band (runtime BAND_ORDER from useSettings) ───────────

function seedPrefs(prefs: Record<string, unknown>) {
  localStorage.setItem('hissycal-prefs-v1', JSON.stringify(prefs))
}

describe('moveItemSibling cross-band', () => {
  it('moves an item to the next band using a custom division order', () => {
    seedPrefs({ divisions: [
      { id: 'a', name: 'A', color: '#000', startMinutes: 0, endMinutes: 60 },
      { id: 'b', name: 'B', color: '#000', startMinutes: 60, endMinutes: 120 },
    ] })
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('x', { division: 'a' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemSibling('x', 'down'))
    expect(result.current.state.days[TODAY].items[0].division).toBe('b')
  })

  it('falls back to default order (morning → noon) when no custom config', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('x', { division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemSibling('x', 'down'))
    expect(result.current.state.days[TODAY].items[0].division).toBe('noon')
  })
})

// ── toggleDone ────────────────────────────────────────────────────────────────

describe('toggleDone', () => {
  it('cycles todo → done', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { state: 'todo' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.toggleDone('a'))
    expect(result.current.state.days[TODAY].items[0].state).toBe('done')
  })

  it('cycles done → todo', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { state: 'done' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.toggleDone('a'))
    expect(result.current.state.days[TODAY].items[0].state).toBe('todo')
  })

  it('works on holding items', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('h')] }))
    const { result } = renderStore()
    act(() => result.current.toggleDone('h'))
    expect(result.current.state.inboxes[0].items[0].state).toBe('done')
  })

  it('works on nested children', () => {
    const child = makeItem('child')
    const parent = makeItem('parent', { children: [child], expanded: true })
    seedLocalStorage(initialState({ holdingItems: [parent] }))
    const { result } = renderStore()
    act(() => result.current.toggleDone('child'))
    expect(result.current.state.inboxes[0].items[0].children[0].state).toBe('done')
  })
})

// ── setItemState ──────────────────────────────────────────────────────────────

describe('setItemState', () => {
  it('sets the in-progress (doing) state', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { state: 'todo' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setItemState('a', 'doing'))
    expect(result.current.state.days[TODAY].items[0].state).toBe('doing')
  })

  it('sets state directly regardless of current value (doing → done)', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { state: 'doing' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setItemState('a', 'done'))
    expect(result.current.state.days[TODAY].items[0].state).toBe('done')
  })

  it('works on holding items', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('h')] }))
    const { result } = renderStore()
    act(() => result.current.setItemState('h', 'doing'))
    expect(result.current.state.inboxes[0].items[0].state).toBe('doing')
  })
})

// ── Phase 15: linked items ────────────────────────────────────────────────────

describe('setLinked', () => {
  it('sets and clears the linked flag', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [makeItem('a'), makeItem('b')] } } }))
    const { result } = renderStore()
    act(() => result.current.setLinked('b', true))
    expect(result.current.state.days[TODAY].items[1].linked).toBe(true)
    act(() => result.current.setLinked('b', false))
    expect(result.current.state.days[TODAY].items[1].linked).toBe(false)
  })
})

describe('placeAfter', () => {
  it('reorders within a division, inheriting the anchor division', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('a', { division: 'morning' }),
        makeItem('b', { division: 'morning' }),
        makeItem('c', { division: 'morning' }),
      ] } },
    }))
    const { result } = renderStore()
    act(() => result.current.placeAfter('c', 'a'))
    const items = result.current.state.days[TODAY].items
    expect(items.map(i => i.id)).toEqual(['a', 'c', 'b'])
    expect(items.find(i => i.id === 'c')!.division).toBe('morning')
  })

  it('into the Inbox clears startTime/division', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { division: 'morning', startTime: '09:00' })] } },
      holdingItems: [makeItem('h')],
    }))
    const { result } = renderStore()
    act(() => result.current.placeAfter('a', 'h'))
    expect(result.current.state.days[TODAY].items).toHaveLength(0)
    const held = result.current.state.inboxes[0].items
    expect(held.map(i => i.id)).toEqual(['h', 'a'])
    expect(held[1].division).toBeUndefined()
    expect(held[1].startTime).toBeUndefined()
  })

  it('places after a nested anchor, into the parent children', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('p', { children: [makeItem('c1'), makeItem('c2')] }),
        makeItem('x'),
      ] } },
    }))
    const { result } = renderStore()
    act(() => result.current.placeAfter('x', 'c1'))
    const items = result.current.state.days[TODAY].items
    expect(items.map(i => i.id)).toEqual(['p'])
    expect(items[0].children.map(i => i.id)).toEqual(['c1', 'x', 'c2'])
  })

  it('reassembles a chain contiguously after its head moves divisions (the drag composition)', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('a', { division: 'morning' }),
        makeItem('b', { division: 'morning', linked: true }),
        makeItem('c', { division: 'morning', linked: true }),
      ] } },
    }))
    const { result } = renderStore()
    // Mirrors App.handleDragEnd for a 3-item chain dropped into 'evening'.
    act(() => {
      result.current.moveItemToDivision('a', 'evening')
      result.current.placeAfter('b', 'a')
      result.current.placeAfter('c', 'b')
    })
    const items = result.current.state.days[TODAY].items
    expect(items.map(i => i.id)).toEqual(['a', 'b', 'c'])
    expect(items.every(i => i.division === 'evening')).toBe(true)
    expect(items[1].linked).toBe(true)
    expect(items[2].linked).toBe(true)
  })
})

// ── Phase 15.1: chain integrity across mutations ──────────────────────────────

describe('Phase 15.1 — chain integrity', () => {
  const chainDay = () => initialState({ days: { [TODAY]: { items: [
    makeItem('a', { division: 'morning' }),
    makeItem('b', { division: 'morning', linked: true }),
    makeItem('c', { division: 'morning', linked: true }),
  ] } } })

  // R1 — splice preserves
  it('createItem between two chained items links the new item (chain stays connected)', () => {
    seedLocalStorage(chainDay())
    const { result } = renderStore()
    let id = ''
    act(() => { id = result.current.createItem('a', null, 'x') })
    const items = result.current.state.days[TODAY].items
    expect(items.map(i => i.id)).toEqual(['a', id, 'b', 'c'])
    expect(items[1].linked).toBe(true)   // new item linked
    expect(items[2].linked).toBe(true)   // b still linked (now to the new item)
  })

  it('createItem after the last chain member is unlinked (end of chain)', () => {
    seedLocalStorage(chainDay())
    const { result } = renderStore()
    let id = ''
    act(() => { id = result.current.createItem('c', null, 'x') })
    const items = result.current.state.days[TODAY].items
    expect(items.map(i => i.id)).toEqual(['a', 'b', 'c', id])
    expect(items[3].linked).toBeFalsy()
  })

  it('createBefore a linked item links the new item', () => {
    seedLocalStorage(chainDay())
    const { result } = renderStore()
    let id = ''
    act(() => { id = result.current.createBefore('b', null, 'x') })
    const items = result.current.state.days[TODAY].items
    expect(items.map(i => i.id)).toEqual(['a', id, 'b', 'c'])
    expect(items[1].linked).toBe(true)
  })

  it('dedent into the middle of a chain links the dedented item', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [
      makeItem('p', { division: 'morning', expanded: true, children: [makeItem('c')] }),
      makeItem('q', { division: 'morning', linked: true }),
    ] } } }))
    const { result } = renderStore()
    act(() => result.current.dedentItem('c'))   // p, c, q  (c lands before linked q)
    const items = result.current.state.days[TODAY].items
    expect(items.map(i => i.id)).toEqual(['p', 'c', 'q'])
    expect(items.find(i => i.id === 'c')!.linked).toBe(true)
  })

  it('dedent before a non-linked sibling stays unlinked', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [
      makeItem('p', { division: 'morning', expanded: true, children: [makeItem('c')] }),
      makeItem('q', { division: 'morning' }),   // not linked
    ] } } }))
    const { result } = renderStore()
    act(() => result.current.dedentItem('c'))
    expect(result.current.state.days[TODAY].items.find(i => i.id === 'c')!.linked).toBeFalsy()
  })

  // R2 — leaving the group clears
  it('indent clears linked', () => {
    seedLocalStorage(chainDay())
    const { result } = renderStore()
    act(() => result.current.indentItem('b'))
    const a = result.current.state.days[TODAY].items[0]
    expect(a.children.map(c => c.id)).toEqual(['b'])
    expect(a.children[0].linked).toBeFalsy()
  })

  it('moveItemToHolding and rescheduleItem clear linked', () => {
    seedLocalStorage(chainDay())
    const { result } = renderStore()
    act(() => result.current.moveItemToHolding('b'))
    expect(result.current.state.inboxes[0].items[0].linked).toBeFalsy()
    act(() => result.current.rescheduleItem('c', '2099-01-01'))
    expect(result.current.state.days['2099-01-01'].items[0].linked).toBeFalsy()
  })

  // R3 — chain-preserving bulk
  it('bulk move of a whole chain preserves links (head clears); a partial selection clears the orphan', () => {
    seedLocalStorage(chainDay())
    const { result } = renderStore()
    act(() => result.current.moveItemsToHolding(['a', 'b', 'c']))
    let held = result.current.state.inboxes[0].items
    expect(held.map(i => i.id)).toEqual(['a', 'b', 'c'])
    expect(held[0].linked).toBeFalsy()
    expect(held[1].linked).toBe(true)
    expect(held[2].linked).toBe(true)

    seedLocalStorage(chainDay())
    const { result: r2 } = renderStore()
    act(() => r2.current.moveItemsToHolding(['b', 'c']))   // a stays
    held = r2.current.state.inboxes[0].items
    expect(held.map(i => i.id)).toEqual(['b', 'c'])
    expect(held[0].linked).toBeFalsy()   // b's elder a didn't move
    expect(held[1].linked).toBe(true)    // c's elder b moved
  })

  // R3 — chain-aware keyboard move
  it('Cmd+Shift+move slides a whole chain past one neighbor, keeping order + links', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [
      makeItem('z', { division: 'morning' }),
      makeItem('a', { division: 'morning' }),
      makeItem('b', { division: 'morning', linked: true }),
      makeItem('y', { division: 'morning' }),
    ] } } }))
    const { result } = renderStore()
    act(() => result.current.moveItemSibling('b', 'down'))   // grab the tail; chain [a,b] hops y
    const ids = result.current.state.days[TODAY].items.filter(i => i.division === 'morning').map(i => i.id)
    expect(ids).toEqual(['z', 'y', 'a', 'b'])
    expect(result.current.state.days[TODAY].items.find(i => i.id === 'b')!.linked).toBe(true)
  })

  it('Cmd+Shift+up at the band top re-homes the whole chain to the previous band', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [
      makeItem('a', { division: 'noon' }),
      makeItem('b', { division: 'noon', linked: true }),
    ] } } }))
    const { result } = renderStore()
    act(() => result.current.moveItemSibling('a', 'up'))
    const items = result.current.state.days[TODAY].items
    expect(items.filter(i => i.division === 'morning').map(i => i.id)).toEqual(['a', 'b'])
    expect(items.find(i => i.id === 'b')!.linked).toBe(true)
  })

  // Completing/cancelling an elder severs (not merely unlocks) the link to its immediate younger.
  it('toggleDone on an elder unlinks the immediate younger; the rest of the chain is untouched', () => {
    seedLocalStorage(chainDay())   // a, b(linked), c(linked)
    const { result } = renderStore()
    act(() => result.current.toggleDone('a'))
    const items = result.current.state.days[TODAY].items
    expect(items.find(i => i.id === 'b')!.linked).toBeFalsy()   // b freed
    expect(items.find(i => i.id === 'c')!.linked).toBe(true)    // c still linked to b
  })

  it('setItemState cancelled severs; doing/todo do not', () => {
    seedLocalStorage(chainDay())
    const { result } = renderStore()
    act(() => result.current.setItemState('b', 'doing'))
    expect(result.current.state.days[TODAY].items.find(i => i.id === 'c')!.linked).toBe(true)
    act(() => result.current.setItemState('b', 'cancelled'))
    expect(result.current.state.days[TODAY].items.find(i => i.id === 'c')!.linked).toBeFalsy()
  })

  it('re-opening a completed elder does not re-link (severance is permanent)', () => {
    seedLocalStorage(chainDay())
    const { result } = renderStore()
    act(() => result.current.toggleDone('a'))   // sever a→b
    act(() => result.current.toggleDone('a'))   // back to todo
    expect(result.current.state.days[TODAY].items.find(i => i.id === 'b')!.linked).toBeFalsy()
  })
})

// ── nestItemInto ──────────────────────────────────────────────────────────────

describe('nestItemInto', () => {
  it('makes dragged item a child of parent', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('parent'), makeItem('child')],
    }))
    const { result } = renderStore()
    act(() => result.current.nestItemInto('child', 'parent'))
    const holding = result.current.state.inboxes[0].items
    expect(holding).toHaveLength(1)
    expect(holding[0].id).toBe('parent')
    expect(holding[0].children[0].id).toBe('child')
    expect(holding[0].expanded).toBe(true)
  })

  it('is a no-op when dragged === parent', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('a')] }))
    const { result } = renderStore()
    const before = result.current.state
    act(() => result.current.nestItemInto('a', 'a'))
    expect(result.current.state).toBe(before)
  })

  it('works across day and holding', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('day-item')] } },
      holdingItems: [makeItem('hold-item')],
    }))
    const { result } = renderStore()
    act(() => result.current.nestItemInto('hold-item', 'day-item'))
    expect(result.current.state.inboxes[0].items).toHaveLength(0)
    expect(result.current.state.days[TODAY].items[0].children[0].id).toBe('hold-item')
  })
})

// ── indentItem ────────────────────────────────────────────────────────────────

describe('indentItem', () => {
  it('makes item a child of its preceding sibling in holding', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('a'), makeItem('b')],
    }))
    const { result } = renderStore()
    act(() => result.current.indentItem('b'))
    const holding = result.current.state.inboxes[0].items
    expect(holding).toHaveLength(1)
    expect(holding[0].id).toBe('a')
    expect(holding[0].children[0].id).toBe('b')
  })

  it('is a no-op if no preceding sibling', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('a')],
    }))
    const { result } = renderStore()
    const before = result.current.state
    act(() => result.current.indentItem('a'))
    expect(result.current.state).toBe(before)
  })

  it('blocks cross-division indent at day top-level', () => {
    seedLocalStorage(initialState({
      days: {
        [TODAY]: {
          items: [
            makeItem('a', { division: 'morning' }),
            makeItem('b', { division: 'afternoon' }),
          ],
        },
      },
    }))
    const { result } = renderStore()
    const before = result.current.state
    act(() => result.current.indentItem('b'))
    expect(result.current.state).toBe(before)
  })

  it('allows same-division indent at day top-level', () => {
    seedLocalStorage(initialState({
      days: {
        [TODAY]: {
          items: [
            makeItem('a', { division: 'morning' }),
            makeItem('b', { division: 'morning' }),
          ],
        },
      },
    }))
    const { result } = renderStore()
    act(() => result.current.indentItem('b'))
    expect(result.current.state.days[TODAY].items).toHaveLength(1)
    expect(result.current.state.days[TODAY].items[0].children[0].id).toBe('b')
  })
})

// ── dedentItem ────────────────────────────────────────────────────────────────

describe('dedentItem', () => {
  it('promotes child to sibling of parent in holding', () => {
    const child = makeItem('child')
    const parent = makeItem('parent', { children: [child], expanded: true })
    seedLocalStorage(initialState({ holdingItems: [parent] }))
    const { result } = renderStore()
    act(() => result.current.dedentItem('child'))
    const holding = result.current.state.inboxes[0].items
    expect(holding).toHaveLength(2)
    expect(holding[0].id).toBe('parent')
    expect(holding[0].children).toHaveLength(0)
    expect(holding[1].id).toBe('child')
  })

  it('inherits parent division when dedenting in day view', () => {
    const child = makeItem('child')
    const parent = makeItem('parent', { division: 'morning', children: [child], expanded: true })
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [parent] } },
    }))
    const { result } = renderStore()
    act(() => result.current.dedentItem('child'))
    const items = result.current.state.days[TODAY].items
    expect(items).toHaveLength(2)
    expect(items[1].division).toBe('morning')
  })
})

// ── createItem ────────────────────────────────────────────────────────────────

describe('createItem', () => {
  it('inserts new item after specified sibling in holding', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('a'), makeItem('c')] }))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.createItem('a', null, 'b') })
    const holding = result.current.state.inboxes[0].items
    expect(holding[0].id).toBe('a')
    expect(holding[1].id).toBe(newId)
    expect(holding[1].text).toBe('b')
    expect(holding[2].id).toBe('c')
  })

  it('inherits division when inserting after a day item', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { division: 'morning' })] } },
    }))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.createItem('a', null) })
    const items = result.current.state.days[TODAY].items
    expect(items[1].id).toBe(newId)
    expect(items[1].division).toBe('morning')
  })

  it('inserts into parent children when parentId provided', () => {
    const child = makeItem('existing-child')
    const parent = makeItem('parent', { children: [child], expanded: true })
    seedLocalStorage(initialState({ holdingItems: [parent] }))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.createItem('existing-child', 'parent') })
    const children = result.current.state.inboxes[0].items[0].children
    expect(children[0].id).toBe('existing-child')
    expect(children[1].id).toBe(newId)
  })

  it('uses provided type when creating a new item', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('a', { type: 'note' })] }))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.createItem('a', null, '', 'note') })
    const newItem = result.current.state.inboxes[0].items.find(i => i.id === newId)
    expect(newItem?.type).toBe('note')
  })

  it('defaults to task type when no type provided', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('a')] }))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.createItem('a', null) })
    const newItem = result.current.state.inboxes[0].items.find(i => i.id === newId)
    expect(newItem?.type).toBe('task')
  })

  it('moves children to the new item below when splitting (inheritChildren)', () => {
    const c1 = makeItem('c1'), c2 = makeItem('c2')
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { children: [c1, c2], expanded: true })] } },
    }))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.createItem('a', null, 'rest', 'task', true) })
    const items = result.current.state.days[TODAY].items
    const original = items.find(i => i.id === 'a')!
    const created = items.find(i => i.id === newId)!
    // Original keeps its left-side text but loses its children
    expect(original.children).toHaveLength(0)
    expect(original.expanded).toBe(false)
    // New item below adopts the children and the expanded state
    expect(created.text).toBe('rest')
    expect(created.children.map(c => c.id)).toEqual(['c1', 'c2'])
    expect(created.expanded).toBe(true)
  })

  it('leaves children on the original item when not splitting', () => {
    const c1 = makeItem('c1')
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { children: [c1], expanded: true })] } },
    }))
    const { result } = renderStore()
    act(() => { result.current.createItem('a', null, '', 'task', false) })
    const original = result.current.state.days[TODAY].items.find(i => i.id === 'a')!
    expect(original.children.map(c => c.id)).toEqual(['c1'])
  })
})

// ── createBefore ──────────────────────────────────────────────────────────────

describe('createBefore', () => {
  it('inserts a new empty sibling above the first top-level item', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [makeItem('a'), makeItem('b')] } } }))
    const { result } = renderStore()
    let id = ''
    act(() => { id = result.current.createBefore('a', null) })
    const items = result.current.state.days[TODAY].items
    expect(items[0].id).toBe(id)
    expect(items[1].id).toBe('a')
    expect(items[2].id).toBe('b')
    expect(items[0].text).toBe('')
  })

  it('keeps the pushed-down item and its children intact', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [makeItem('p', { children: [makeItem('c')] })] } } }))
    const { result } = renderStore()
    let id = ''
    act(() => { id = result.current.createBefore('p', null) })
    const items = result.current.state.days[TODAY].items
    expect(items[0].id).toBe(id)
    expect(items[1].id).toBe('p')
    expect(items[1].children[0].id).toBe('c')
  })
})

// ── deleteItem ────────────────────────────────────────────────────────────────

describe('deleteItem', () => {
  it('removes item from holding', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('a'), makeItem('b')] }))
    const { result } = renderStore()
    act(() => result.current.deleteItem('a'))
    expect(result.current.state.inboxes[0].items).toHaveLength(1)
    expect(result.current.state.inboxes[0].items[0].id).toBe('b')
  })

  it('removes item from day', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a'), makeItem('b')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.deleteItem('a'))
    expect(result.current.state.days[TODAY].items).toHaveLength(1)
  })

  it('removes nested item', () => {
    const child = makeItem('child')
    const parent = makeItem('parent', { children: [child] })
    seedLocalStorage(initialState({ holdingItems: [parent] }))
    const { result } = renderStore()
    act(() => result.current.deleteItem('child'))
    expect(result.current.state.inboxes[0].items[0].children).toHaveLength(0)
  })
})

// ── editItem ──────────────────────────────────────────────────────────────────

describe('editItem', () => {
  it('updates text without changing other fields', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { priority: 2, state: 'done' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.editItem('a', 'new text'))
    const item = result.current.state.days[TODAY].items[0]
    expect(item.text).toBe('new text')
    expect(item.priority).toBe(2)
    expect(item.state).toBe('done')
  })
})

// ── reorderHolding ────────────────────────────────────────────────────────────

describe('reorderHolding', () => {
  it('swaps order of two holding items', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('a'), makeItem('b'), makeItem('c')] }))
    const { result } = renderStore()
    act(() => result.current.reorderHolding('c', 'a'))
    const ids = result.current.state.inboxes[0].items.map(i => i.id)
    expect(ids.indexOf('c')).toBeLessThan(ids.indexOf('a'))
  })
})

// ── reorderDivisionItems (Phase 18: date-targeted from Flow view) ─────────────

describe('reorderDivisionItems', () => {
  it('reorders within the selected day by default', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { division: 'morning' }), makeItem('b', { division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.reorderDivisionItems('b', 'a'))
    expect(result.current.state.days[TODAY].items.map(i => i.id)).toEqual(['b', 'a'])
  })

  it('reorders a future day when given an explicit date, leaving the selected day alone', () => {
    const FUTURE = '2099-01-05'
    seedLocalStorage(initialState({
      days: {
        [TODAY]: { items: [makeItem('t1'), makeItem('t2')] },
        [FUTURE]: { items: [makeItem('a', { division: 'morning' }), makeItem('b', { division: 'morning' })] },
      },
    }))
    const { result } = renderStore()
    act(() => result.current.reorderDivisionItems('b', 'a', FUTURE))
    expect(result.current.state.days[FUTURE].items.map(i => i.id)).toEqual(['b', 'a'])
    expect(result.current.state.days[TODAY].items.map(i => i.id)).toEqual(['t1', 't2'])
  })
})

// ── navigateToDate ────────────────────────────────────────────────────────────

describe('navigateToDate', () => {
  it('selects the given date, and is a state no-op when already selected', () => {
    seedLocalStorage(initialState())
    const { result } = renderStore()
    act(() => result.current.navigateToDate('2099-01-05'))
    expect(result.current.state.selectedDate).toBe('2099-01-05')
    const before = result.current.state
    act(() => result.current.navigateToDate('2099-01-05'))
    expect(result.current.state).toBe(before)
  })
})

// ── clearDivisionEverywhere ───────────────────────────────────────────────────

describe('clearDivisionEverywhere', () => {
  it('clears the division on matching day items (including nested) and holding, leaving others', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('a', { division: 'gone' }),
        makeItem('keep', { division: 'morning' }),
        makeItem('p', { division: 'morning', children: [makeItem('c', { division: 'gone' })] }),
      ] } },
      holdingItems: [makeItem('h', { division: 'gone' })],
    }))
    const { result } = renderStore()
    act(() => result.current.clearDivisionEverywhere('gone'))

    const items = result.current.state.days[TODAY].items
    expect(items.find(i => i.id === 'a')!.division).toBeUndefined()
    expect(items.find(i => i.id === 'keep')!.division).toBe('morning')
    const parent = items.find(i => i.id === 'p')!
    expect(parent.division).toBe('morning')
    expect(parent.children[0].division).toBeUndefined()
    // holding items don't carry a division normally, but stale ones are cleared too
    expect(result.current.state.inboxes[0].items[0].division).toBeUndefined()
  })
})

// ── importDayItems ────────────────────────────────────────────────────────────

describe('importDayItems', () => {
  it('appends imported items with fresh ids, leaving existing items untouched', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('existing')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.importDayItems([makeItem('a', { text: 'imported' })]))

    const items = result.current.state.days[TODAY].items
    expect(items).toHaveLength(2)
    expect(items[0].id).toBe('existing')
    expect(items[1].id).not.toBe('a')          // regenerated
    expect(items[1].text).toBe('imported')
  })

  it('creates the day when it does not exist yet', () => {
    seedLocalStorage(initialState({ days: {} }))
    const { result } = renderStore()
    act(() => result.current.importDayItems([makeItem('a')]))
    expect(result.current.state.days[TODAY].items).toHaveLength(1)
  })

  it('regenerates ids so an imported id matching an existing one does not collide', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.importDayItems([makeItem('a', { children: [makeItem('a')] })]))

    const items = result.current.state.days[TODAY].items
    const allIds = [items[0].id, items[1].id, items[1].children[0].id]
    expect(new Set(allIds).size).toBe(3)
  })
})

// ── backend sync (feature-flagged) ────────────────────────────────────────────

const flush = () => act(async () => { await new Promise(r => setTimeout(r, 0)) })

describe('backend sync', () => {
  beforeEach(() => {
    apiMock.isBackendEnabled.mockReturnValue(true)
    apiMock.fetchState.mockReset()
    apiMock.saveState.mockReset().mockResolvedValue({ updated_at: 't' })
  })
  afterEach(() => {
    apiMock.isBackendEnabled.mockReturnValue(false)
  })

  it('hydrates state from a GET on mount (selectedDate reset to today)', async () => {
    const server: AppState = { days: { '2020-01-01': { items: [makeItem('s')] } }, inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [] }], activeInboxId: 'inbox-default', selectedDate: '2020-01-01' }
    apiMock.fetchState.mockResolvedValue({ data: server, updated_at: 't' })
    const { result } = renderStore()
    await flush()
    expect(result.current.state.days['2020-01-01'].items[0].id).toBe('s')
    expect(result.current.state.selectedDate).toBe(TODAY)
  })

  it('stays empty (never seeds sampleData) when GET returns null', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: null })
    const { result } = renderStore()
    await flush()
    expect(result.current.state.days).toEqual({})
    expect(result.current.state.inboxes[0].items).toEqual([])
  })

  it('debounces a PUT after a change once hydrated, and still writes localStorage', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: null })
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('synced') })
    expect(JSON.parse(localStorage.getItem('hissycal-state-v8')!).inboxes[0].items.some((i: CalendarItem) => i.text === 'synced')).toBe(true)
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(apiMock.saveState).toHaveBeenCalled()
  })

  it('does NOT PUT before the initial GET resolves', async () => {
    let resolve!: (v: { data: AppState | null; updated_at: string | null }) => void
    apiMock.fetchState.mockReturnValue(new Promise(r => { resolve = r }))
    const { result } = renderStore()
    await act(async () => { result.current.addHoldingItem('early') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(apiMock.saveState).not.toHaveBeenCalled()
    await act(async () => { resolve({ data: null, updated_at: null }) })
  })

  it('falls back to the localStorage cache when GET rejects', async () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('cached')] }))
    apiMock.fetchState.mockRejectedValue(new Error('offline'))
    const { result } = renderStore()
    await flush()
    expect(result.current.state.inboxes[0].items[0].id).toBe('cached')
  })

  it('does NOT PUT for a view-only change (toggling expanded)', async () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('p', { children: [makeItem('c')] })] } },
    }))
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: null })
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.toggleExpanded('p') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(apiMock.saveState).not.toHaveBeenCalled()
  })

  it('re-applies local expanded state onto server-hydrated items', async () => {
    // Local cache has p expanded; server returns content-only (no expanded).
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('p', { expanded: true, children: [makeItem('c')] })] } },
    }))
    const server: AppState = { days: { [TODAY]: { items: [makeItem('p', { children: [makeItem('c')] })] } }, inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [] }], activeInboxId: 'inbox-default', selectedDate: TODAY }
    apiMock.fetchState.mockResolvedValue({ data: server, updated_at: 't' })
    const { result } = renderStore()
    await flush()
    expect(result.current.state.days[TODAY].items[0].expanded).toBe(true)
  })

  it('refresh re-fetches and applies server state, preserving the viewed date', async () => {
    apiMock.fetchState.mockResolvedValueOnce({ data: null, updated_at: null })
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.navigateToDate('2030-06-15') })

    apiMock.fetchState.mockResolvedValueOnce({
      data: { days: { '2030-06-15': { items: [makeItem('fresh')] } }, holdingItems: [], selectedDate: '2020-01-01' },
      updated_at: 't2',
    })
    await act(async () => { await result.current.refresh() })

    expect(result.current.state.days['2030-06-15'].items[0].id).toBe('fresh')
    expect(result.current.state.selectedDate).toBe('2030-06-15')  // viewed date kept, not server's
  })

  it('refresh flushes a pending PUT before fetching (no stale clobber of local edits)', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: null })
    const { result } = renderStore()
    await flush()
    // Make a content change so a debounced PUT is scheduled, then refresh before it fires.
    await act(async () => { result.current.addHoldingItem('local-edit') })
    await act(async () => { await result.current.refresh() })
    expect(apiMock.saveState).toHaveBeenCalled()  // pending edit pushed, not dropped
  })

  it('refresh is a no-op when the backend is disabled', async () => {
    apiMock.isBackendEnabled.mockReturnValue(false)
    apiMock.fetchState.mockReset()
    const { result } = renderStore()
    await act(async () => { await result.current.refresh() })
    expect(apiMock.fetchState).not.toHaveBeenCalled()
  })

  it('re-fetches when the app returns to the foreground (visibilitychange)', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: null })
    renderStore()
    await flush()
    apiMock.fetchState.mockClear()
    await act(async () => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(apiMock.fetchState).toHaveBeenCalled()
  })

  // ── Unsynced indicator + reconnect retry ─────────────────────────────────────

  it('marks state unsynced after an edit and clears it once the PUT acks', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: 't0' })
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('x') })
    expect(result.current.unsynced).toBe(true)
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(result.current.unsynced).toBe(false)
  })

  it('stays unsynced (no conflict) when a save fails with a network error', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: 't0' })
    apiMock.saveState.mockRejectedValue(new Error('offline'))
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('x') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(result.current.unsynced).toBe(true)
    expect(result.current.conflict).toBeNull()
  })

  it('retries the unsynced save when the connection is restored (online event)', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: 't0' })
    apiMock.saveState.mockRejectedValueOnce(new Error('offline'))
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('x') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })  // first save fails
    expect(result.current.unsynced).toBe(true)

    apiMock.saveState.mockResolvedValue({ updated_at: 't1' })
    await act(async () => { window.dispatchEvent(new Event('online')); await flush() })
    expect(result.current.unsynced).toBe(false)
  })

  it('surfaces a conflict (not a silent clobber) when reconnecting after offline edits', async () => {
    // Mount GET fails (booted offline), and saves fail too while offline.
    seedLocalStorage(initialState({ holdingItems: [makeItem('local')] }))
    apiMock.fetchState.mockRejectedValueOnce(new Error('offline'))
    apiMock.saveState.mockRejectedValue(new Error('offline'))
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('offline-edit') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })  // save attempted, fails

    // Reconnect: the GET now succeeds and the server has its own data.
    const server: AppState = { days: {}, inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [makeItem('theirs')] }], activeInboxId: 'inbox-default', selectedDate: TODAY }
    apiMock.fetchState.mockResolvedValueOnce({ data: server, updated_at: 't1' })
    await act(async () => { await result.current.refresh() })
    expect(result.current.conflict).not.toBeNull()
  })

  it('adopts server data on reconnect when there were no offline edits', async () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('cached')] }))
    apiMock.fetchState.mockRejectedValueOnce(new Error('offline'))  // booted offline
    const { result } = renderStore()
    await flush()
    const server: AppState = { days: {}, inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [makeItem('theirs')] }], activeInboxId: 'inbox-default', selectedDate: TODAY }
    apiMock.fetchState.mockResolvedValueOnce({ data: server, updated_at: 't1' })
    await act(async () => { await result.current.refresh() })
    expect(result.current.conflict).toBeNull()
    expect(result.current.state.inboxes[0].items.map(i => i.id)).toEqual(['theirs'])
  })

  it('sends the last-seen server timestamp as the PUT base', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: 't0' })
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('x') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(apiMock.saveState).toHaveBeenLastCalledWith(expect.anything(), 't0')
  })

  it('surfaces a conflict and pauses auto-save when a PUT is rejected', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: 't0' })
    const server: AppState = { days: {}, inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [makeItem('theirs')] }], activeInboxId: 'inbox-default', selectedDate: TODAY }
    apiMock.saveState.mockRejectedValueOnce(new apiMock.SaveConflictError({ data: server, updated_at: 't1' }))
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('mine') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(result.current.conflict).not.toBeNull()

    // Auto-save is paused: a further edit does not trigger another PUT.
    apiMock.saveState.mockClear()
    await act(async () => { result.current.addHoldingItem('more') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(apiMock.saveState).not.toHaveBeenCalled()
  })

  it('"load latest" adopts the server copy and clears the conflict', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: 't0' })
    const server: AppState = { days: {}, inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [makeItem('theirs')] }], activeInboxId: 'inbox-default', selectedDate: TODAY }
    apiMock.saveState.mockRejectedValueOnce(new apiMock.SaveConflictError({ data: server, updated_at: 't1' }))
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('mine') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })

    await act(async () => { result.current.resolveConflictLoadLatest() })
    expect(result.current.conflict).toBeNull()
    expect(result.current.state.inboxes[0].items.map(i => i.id)).toEqual(['theirs'])
  })

  it('"keep mine" force-saves local state and clears the conflict', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: 't0' })
    const server: AppState = { days: {}, inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [makeItem('theirs')] }], activeInboxId: 'inbox-default', selectedDate: TODAY }
    apiMock.saveState.mockRejectedValueOnce(new apiMock.SaveConflictError({ data: server, updated_at: 't1' }))
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('mine') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })

    apiMock.saveState.mockResolvedValue({ updated_at: 't2' })
    await act(async () => { await result.current.resolveConflictKeepMine() })
    expect(result.current.conflict).toBeNull()
    expect(apiMock.saveState).toHaveBeenLastCalledWith(expect.anything(), 't0', true)
    expect(result.current.state.inboxes[0].items.some(i => i.text === 'mine')).toBe(true)
  })

  // ── Settings sync (divisions / categories / day-start hour) ──────────────────

  it('includes the settings block in the PUT body', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: null })
    const { result } = renderStore()
    await flush()
    await act(async () => { result.current.addHoldingItem('x') })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    const body = apiMock.saveState.mock.calls.at(-1)![0]
    expect(body.settings.divisions).toEqual(DEFAULT_DIVISIONS)
    expect(body.settings.categories).toEqual([])   // DEFAULT_CATEGORIES is empty
    expect(body.settings.dayStartHour).toBe(6)
  })

  it('hydrates server settings into the prefs blob on mount', async () => {
    const settings = {
      divisions: [{ id: 'x', name: 'X', color: '#000', startMinutes: 0, endMinutes: 60 }],
      categories: [{ id: 'c', shortcode: 'HW', name: 'Housework', color: '#eab308' }],
      dayStartHour: 9,
    }
    apiMock.fetchState.mockResolvedValue({ data: { days: {}, holdingItems: [], settings }, updated_at: 't' })
    renderStore()
    await flush()
    const prefs = JSON.parse(localStorage.getItem('hissycal-prefs-v1')!)
    expect(prefs.divisions).toEqual(settings.divisions)
    expect(prefs.categories).toEqual(settings.categories)
    expect(prefs.dayStartHour).toBe(9)
  })

  it('does not echo a PUT right after adopting server settings', async () => {
    const settings = { divisions: DEFAULT_DIVISIONS, categories: [], dayStartHour: 6 }
    apiMock.fetchState.mockResolvedValue({ data: { days: {}, holdingItems: [], settings }, updated_at: 't' })
    renderStore()
    await flush()
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(apiMock.saveState).not.toHaveBeenCalled()
  })

  it('pushes local settings up when the server blob has none', async () => {
    seedPrefs({
      divisions: [{ id: 'x', name: 'X', color: '#000', startMinutes: 0, endMinutes: 60 }],
      categories: [{ id: 'c', shortcode: 'HW', name: 'Housework', color: '#eab308' }],
      dayStartHour: 8,
    })
    // Non-null blob without a settings key (an old, pre-settings-sync document).
    apiMock.fetchState.mockResolvedValue({ data: { days: {}, holdingItems: [] }, updated_at: 't' })
    const { result } = renderStore()
    await flush()
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(apiMock.saveState).toHaveBeenCalled()
    const body = apiMock.saveState.mock.calls.at(-1)![0]
    expect(body.settings.dayStartHour).toBe(8)
    expect(body.settings.categories[0].shortcode).toBe('HW')
    // local settings were kept (not wiped by the settings-less server blob)
    expect(result.current.state).toBeDefined()
  })

  it('fires a PUT when a setting changes', async () => {
    apiMock.fetchState.mockResolvedValue({ data: null, updated_at: null })
    const { result } = renderHook(() => {
      const s = useSettings()
      return { store: useCalendarStore(s), settings: s }
    })
    await flush()
    apiMock.saveState.mockClear()
    await act(async () => {
      result.current.settings.setCategories([{ id: 'c', shortcode: 'HW', name: 'Housework', color: '#eab308' }])
    })
    await act(async () => { await new Promise(r => setTimeout(r, 850)) })
    expect(apiMock.saveState).toHaveBeenCalled()
    const body = apiMock.saveState.mock.calls.at(-1)![0]
    expect(body.settings.categories[0].shortcode).toBe('HW')
  })
})

// ── Tree integrity invariants ─────────────────────────────────────────────────

describe('tree integrity', () => {
  it('item appears only once after moveItemToDivision', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('h')] }))
    const { result } = renderStore()
    act(() => result.current.moveItemToDivision('h', 'morning'))

    const allIds: string[] = []
    result.current.state.inboxes[0].items.forEach(i => allIds.push(i.id))
    Object.values(result.current.state.days).forEach(d =>
      d.items.forEach(i => allIds.push(i.id))
    )
    const unique = new Set(allIds)
    expect(unique.size).toBe(allIds.length)
  })

  it('item appears only once after nestItemInto', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('parent'), makeItem('child')],
    }))
    const { result } = renderStore()
    act(() => result.current.nestItemInto('child', 'parent'))

    function collectIds(items: CalendarItem[]): string[] {
      return items.flatMap(i => [i.id, ...collectIds(i.children)])
    }
    const allIds = [
      ...collectIds(result.current.state.inboxes[0].items),
      ...Object.values(result.current.state.days).flatMap(d => collectIds(d.items)),
    ]
    expect(new Set(allIds).size).toBe(allIds.length)
  })

  it('valid division values after moveItemToDivision', () => {
    const validIds = new Set(['morning', 'noon', 'afternoon', 'twilight', 'evening', 'midnight', 'graveyard'])
    seedLocalStorage(initialState({ holdingItems: [makeItem('h')] }))
    const { result } = renderStore()
    act(() => result.current.moveItemToDivision('h', 'morning'))
    const div = result.current.state.days[TODAY].items[0].division
    expect(div === undefined || validIds.has(div!)).toBe(true)
  })
})

// ── convertItemType ───────────────────────────────────────────────────────────

describe('convertItemType', () => {
  it('preserves startTime when converting task → block', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { startTime: '09:00' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.convertItemType('a', 'block'))
    expect(result.current.state.days[TODAY].items[0].type).toBe('block')
    expect(result.current.state.days[TODAY].items[0].startTime).toBe('09:00')
  })

  it('preserves startTime when converting block → task', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { type: 'block', startTime: '14:00', endTime: '16:00' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.convertItemType('a', 'task'))
    expect(result.current.state.days[TODAY].items[0].type).toBe('task')
    expect(result.current.state.days[TODAY].items[0].startTime).toBe('14:00')
  })

  it('expands a collapsed item when converting to a block so its children stay visible', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { expanded: false, children: [makeItem('c')] })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.convertItemType('a', 'block'))
    expect(result.current.state.days[TODAY].items[0].type).toBe('block')
    expect(result.current.state.days[TODAY].items[0].expanded).toBe(true)
  })
})

// ── Backspace merge (mergeIntoPrev) ───────────────────────────────────────────
// Backspace at the start of a non-empty item merges it into the previous item via
// the atomic mergeIntoPrev action (App.tsx's onMergeWithPrev). It carries the merged
// item's children up so it's the exact inverse of an Enter-split.

describe('mergeIntoPrev', () => {
  it('merges two day items into the first', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { text: 'Hello' }), makeItem('b', { text: ' world' })] } },
    }))
    const { result } = renderStore()
    act(() => { result.current.mergeIntoPrev('a', 'b', 'Hello world') })
    expect(result.current.state.days[TODAY].items).toHaveLength(1)
    expect(result.current.state.days[TODAY].items[0].text).toBe('Hello world')
  })

  it('merges two holding items into the first', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('a', { text: 'foo' }), makeItem('b', { text: 'bar' })],
    }))
    const { result } = renderStore()
    act(() => { result.current.mergeIntoPrev('a', 'b', 'foobar') })
    expect(result.current.state.inboxes[0].items).toHaveLength(1)
    expect(result.current.state.inboxes[0].items[0].text).toBe('foobar')
  })

  it('merges nested child text into its preceding sibling', () => {
    const child1 = makeItem('c1', { text: 'first' })
    const child2 = makeItem('c2', { text: 'second' })
    const parent = makeItem('p', { children: [child1, child2], expanded: true })
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [parent] } } }))
    const { result } = renderStore()
    act(() => { result.current.mergeIntoPrev('c1', 'c2', 'firstsecond') })
    expect(result.current.state.days[TODAY].items[0].children).toHaveLength(1)
    expect(result.current.state.days[TODAY].items[0].children[0].text).toBe('firstsecond')
  })

  it('carries the merged item\'s children up to the previous item (undo of a split)', () => {
    const k1 = makeItem('k1'), k2 = makeItem('k2')
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('a', { text: 'Alpha' }),
        makeItem('b', { text: 'Bravo', children: [k1, k2], expanded: true }),
      ] } },
    }))
    const { result } = renderStore()
    // Backspace at start of 'Bravo' merges it back into childless 'Alpha'.
    act(() => { result.current.mergeIntoPrev('a', 'b', 'AlphaBravo') })
    const items = result.current.state.days[TODAY].items
    expect(items).toHaveLength(1)
    expect(items[0].id).toBe('a')
    expect(items[0].text).toBe('AlphaBravo')
    expect(items[0].children.map(c => c.id)).toEqual(['k1', 'k2'])
    expect(items[0].expanded).toBe(true)
  })

  it('concatenates children when both items have them (naive merge — see Future)', () => {
    const p1 = makeItem('p1'), c1 = makeItem('c1')
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('a', { text: 'A', children: [p1], expanded: true }),
        makeItem('b', { text: 'B', children: [c1], expanded: true }),
      ] } },
    }))
    const { result } = renderStore()
    act(() => { result.current.mergeIntoPrev('a', 'b', 'AB') })
    const items = result.current.state.days[TODAY].items
    expect(items).toHaveLength(1)
    expect(items[0].children.map(c => c.id)).toEqual(['p1', 'c1'])
  })
})

// ── setPriority ───────────────────────────────────────────────────────────────
// Backs the `! `/`!! `/`!!! `/`0! ` inline prefixes (parsed by extractPriorityPrefix).

describe('setPriority', () => {
  it('sets a day item priority, leaving other fields intact', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { text: 'task', startTime: '09:00' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setPriority('a', 2))
    expect(result.current.state.days[TODAY].items[0].priority).toBe(2)
    expect(result.current.state.days[TODAY].items[0].text).toBe('task')
    expect(result.current.state.days[TODAY].items[0].startTime).toBe('09:00')
  })

  it('clears priority back to 0 (the `0! ` prefix)', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { priority: 3 })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setPriority('a', 0))
    expect(result.current.state.days[TODAY].items[0].priority).toBe(0)
  })

  it('works on nested children and holding items', () => {
    const child = makeItem('c')
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('p', { children: [child], expanded: true })] } },
      holdingItems: [makeItem('h')],
    }))
    const { result } = renderStore()
    act(() => {
      result.current.setPriority('c', 1)
      result.current.setPriority('h', 2)
    })
    expect(result.current.state.days[TODAY].items[0].children[0].priority).toBe(1)
    expect(result.current.state.inboxes[0].items[0].priority).toBe(2)
  })
})

// ── clearItemTime ─────────────────────────────────────────────────────────────
// Backs an empty commit in the TimeField (clears both start and end).

describe('clearItemTime', () => {
  it('removes startTime and endTime, leaving other fields intact', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { text: 'task', startTime: '09:00', endTime: '10:00', division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.clearItemTime('a'))
    const item = result.current.state.days[TODAY].items[0]
    expect(item.startTime).toBeUndefined()
    expect(item.endTime).toBeUndefined()
    expect(item.text).toBe('task')
    expect(item.division).toBe('morning')
  })

  it('works on holding items', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('h', { startTime: '14:00' })],
    }))
    const { result } = renderStore()
    act(() => result.current.clearItemTime('h'))
    expect(result.current.state.inboxes[0].items[0].startTime).toBeUndefined()
  })
})

// ── moveItemSibling (same-band + holding) ─────────────────────────────────────
// Cross-band moves are covered above; these cover the in-list swaps.

describe('moveItemSibling same-band & holding', () => {
  it('swaps two day items in the same division', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [
        makeItem('a', { division: 'morning' }),
        makeItem('b', { division: 'morning' }),
      ] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemSibling('a', 'down'))
    const items = result.current.state.days[TODAY].items
    expect(items.map(i => i.id)).toEqual(['b', 'a'])
    expect(items.find(i => i.id === 'a')!.division).toBe('morning')
  })

  it('swaps two holding items', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('a'), makeItem('b')],
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemSibling('b', 'up'))
    expect(result.current.state.inboxes[0].items.map(i => i.id)).toEqual(['b', 'a'])
  })

  it('swaps two children within the same parent', () => {
    const c1 = makeItem('c1')
    const c2 = makeItem('c2')
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('p', { children: [c1, c2], expanded: true })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemSibling('c1', 'down'))
    expect(result.current.state.days[TODAY].items[0].children.map(i => i.id)).toEqual(['c2', 'c1'])
  })
})

// ── Per-day division config (Phase 14) ────────────────────────────────────────

const DIV_A = { id: 'a', name: 'A', color: '#000', startMinutes: 0, endMinutes: 720 }
const DIV_B = { id: 'b', name: 'B', color: '#000', startMinutes: 720, endMinutes: 1440 }

describe('setDayDivisionWindow', () => {
  it('first edit snapshots the effective list (copy-on-write) with the change applied', () => {
    seedPrefs({ divisions: [DIV_A, DIV_B] })
    seedLocalStorage(initialState())
    const { result } = renderStore()
    act(() => result.current.setDayDivisionWindow('a', 60, 120))
    expect(result.current.state.days[TODAY].divisions).toEqual([
      { ...DIV_A, startMinutes: 60, endMinutes: 120 },
      DIV_B,
    ])
  })

  it('second edit mutates the existing snapshot; settings stay untouched', () => {
    seedPrefs({ divisions: [DIV_A, DIV_B] })
    seedLocalStorage(initialState())
    const { result } = renderStore()
    act(() => result.current.setDayDivisionWindow('a', 60, 120))
    act(() => result.current.setDayDivisionWindow('b', 120, 180))
    expect(result.current.state.days[TODAY].divisions).toEqual([
      { ...DIV_A, startMinutes: 60, endMinutes: 120 },
      { ...DIV_B, startMinutes: 120, endMinutes: 180 },
    ])
    const prefs = JSON.parse(localStorage.getItem('hissycal-prefs-v1')!)
    expect(prefs.divisions).toEqual([DIV_A, DIV_B])
  })

  it('creates the selected day when not materialized, leaving other days untouched', () => {
    seedPrefs({ divisions: [DIV_A] })
    const other = '2020-01-01'
    seedLocalStorage(initialState({ days: { [other]: { items: [makeItem('x')] } } }))
    const { result } = renderStore()
    act(() => result.current.setDayDivisionWindow('a', 30, 90))
    expect(result.current.state.days[TODAY]).toEqual({
      items: [],
      divisions: [{ ...DIV_A, startMinutes: 30, endMinutes: 90 }],
    })
    expect(result.current.state.days[other].divisions).toBeUndefined()
  })
})

describe('snapshotDivisionsThroughToday', () => {
  it('stamps today + snapshot-less past days; skips future days and existing snapshots', () => {
    const past = '2020-01-01'
    const snapshottedPast = '2020-06-01'
    const future = '2999-01-01'
    seedLocalStorage(initialState({
      days: {
        [TODAY]: { items: [] },
        [past]: { items: [] },
        [snapshottedPast]: { items: [], divisions: [DIV_B] },
        [future]: { items: [] },
      },
    }))
    const { result } = renderStore()
    act(() => result.current.snapshotDivisionsThroughToday([DIV_A]))
    const days = result.current.state.days
    expect(days[TODAY].divisions).toEqual([DIV_A])
    expect(days[past].divisions).toEqual([DIV_A])
    expect(days[snapshottedPast].divisions).toEqual([DIV_B])  // already frozen — untouched
    expect(days[future].divisions).toBeUndefined()            // keeps tracking settings
  })

  it('materializes today when it has no DayData yet', () => {
    seedLocalStorage(initialState({ days: {} }))
    const { result } = renderStore()
    act(() => result.current.snapshotDivisionsThroughToday([DIV_A]))
    expect(result.current.state.days[TODAY]).toEqual({ items: [], divisions: [DIV_A] })
  })

  it('is a state-identity no-op when today is already snapshotted and no past days track', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [], divisions: [DIV_B] } } }))
    const { result } = renderStore()
    const before = result.current.state
    act(() => result.current.snapshotDivisionsThroughToday([DIV_A]))
    expect(result.current.state).toBe(before)
  })
})

describe('clearDivisionEverywhere (per-day scoping)', () => {
  it('skips snapshotted days but clears tracking days and holding', () => {
    const frozen = '2020-01-01'
    seedLocalStorage(initialState({
      days: {
        [TODAY]: { items: [makeItem('t', { division: 'gone' })] },
        [frozen]: { items: [makeItem('f', { division: 'gone' })], divisions: [DIV_A] },
      },
      holdingItems: [makeItem('h', { division: 'gone' })],
    }))
    const { result } = renderStore()
    act(() => result.current.clearDivisionEverywhere('gone'))
    expect(result.current.state.days[TODAY].items[0].division).toBeUndefined()
    expect(result.current.state.days[frozen].items[0].division).toBe('gone')
    expect(result.current.state.inboxes[0].items[0].division).toBeUndefined()
  })
})

describe('moveItemSibling cross-band (per-day snapshot order)', () => {
  it("follows the day's snapshot order over the settings order", () => {
    // Settings say a → b, but this day's snapshot reverses them: b → a.
    seedPrefs({ divisions: [DIV_A, DIV_B] })
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('x', { division: 'b' })], divisions: [DIV_B, DIV_A] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemSibling('x', 'down'))
    expect(result.current.state.days[TODAY].items[0].division).toBe('a')
  })
})

// ── Multiple Inboxes (Phase 19) ──────────────────────────────────────────────

function daysBefore(n: number): string {
  const d = new Date(TODAY + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

describe('normalizeInboxes migration', () => {
  it('wraps a legacy holdingItems blob into a single default inbox on load', () => {
    localStorage.setItem('hissycal-state-v8', JSON.stringify({
      days: { [TODAY]: { items: [] } },
      holdingItems: [makeItem('legacy')],
      selectedDate: TODAY,
    }))
    const { result } = renderStore()
    expect(result.current.state.inboxes).toHaveLength(1)
    expect(result.current.state.inboxes[0].id).toBe('inbox-default')
    expect(result.current.state.inboxes[0].items.map(i => i.id)).toEqual(['legacy'])
    expect(result.current.state.activeInboxId).toBe('inbox-default')
  })

  it('passes through an already-migrated shape unchanged', () => {
    seedLocalStorage(initialState({
      inboxes: [{ id: 'custom', name: 'Custom', items: [makeItem('x')] }],
      activeInboxId: 'custom',
    }))
    const { result } = renderStore()
    expect(result.current.state.inboxes.map(ib => ib.id)).toEqual(['custom'])
    expect(result.current.state.activeInboxId).toBe('custom')
  })

  it('falls back to a default inbox for a corrupt empty inboxes array', () => {
    localStorage.setItem('hissycal-state-v8', JSON.stringify({
      days: { [TODAY]: { items: [] } },
      inboxes: [],
      selectedDate: TODAY,
    }))
    const { result } = renderStore()
    expect(result.current.state.inboxes).toHaveLength(1)
    expect(result.current.state.inboxes[0].id).toBe('inbox-default')
  })

  it('falls back to the first inbox when activeInboxId no longer exists', () => {
    localStorage.setItem('hissycal-state-v8', JSON.stringify({
      days: { [TODAY]: { items: [] } },
      inboxes: [{ id: 'real', name: 'Real', items: [] }],
      activeInboxId: 'gone',
      selectedDate: TODAY,
    }))
    const { result } = renderStore()
    expect(result.current.state.activeInboxId).toBe('real')
  })

  describe('via applyServerData (backend hydrate)', () => {
    beforeEach(() => {
      apiMock.isBackendEnabled.mockReturnValue(true)
      apiMock.fetchState.mockReset()
      apiMock.saveState.mockReset().mockResolvedValue({ updated_at: 't2' })
    })
    afterEach(() => { apiMock.isBackendEnabled.mockReturnValue(false) })

    it('migrates a legacy server blob, and the next PUT sends inboxes, never holdingItems', async () => {
      apiMock.fetchState.mockResolvedValueOnce({
        data: { days: {}, holdingItems: [makeItem('server-legacy')] },
        updated_at: 't1',
      })
      const { result } = renderStore()
      await flush()
      expect(result.current.state.inboxes).toHaveLength(1)
      expect(result.current.state.inboxes[0].items.map(i => i.id)).toEqual(['server-legacy'])

      await act(async () => { result.current.editItem('server-legacy', 'renamed') })
      await act(async () => { await new Promise(r => setTimeout(r, 850)) })
      expect(apiMock.saveState).toHaveBeenCalled()
      const payload = apiMock.saveState.mock.calls.at(-1)![0]
      expect(payload.inboxes).toBeDefined()
      expect(payload.holdingItems).toBeUndefined()
    })
  })
})

describe('inbox CRUD', () => {
  it('addInbox creates a new empty inbox and makes it active', () => {
    seedLocalStorage(initialState({}))
    const { result } = renderStore()
    act(() => result.current.addInbox())
    expect(result.current.state.inboxes).toHaveLength(2)
    const newInbox = result.current.state.inboxes[1]
    expect(newInbox.name).toBe('New Inbox')
    expect(newInbox.items).toEqual([])
    expect(result.current.state.activeInboxId).toBe(newInbox.id)
  })

  it('renameInbox updates the name', () => {
    seedLocalStorage(initialState({}))
    const { result } = renderStore()
    act(() => result.current.renameInbox('inbox-default', 'Renamed'))
    expect(result.current.state.inboxes[0].name).toBe('Renamed')
  })

  it('deleteInbox is a no-op when the inbox has items', () => {
    seedLocalStorage(initialState({
      inboxes: [
        { id: 'a', name: 'A', items: [makeItem('h')] },
        { id: 'b', name: 'B', items: [] },
      ],
      activeInboxId: 'a',
    }))
    const { result } = renderStore()
    act(() => result.current.deleteInbox('a'))
    expect(result.current.state.inboxes.map(ib => ib.id)).toEqual(['a', 'b'])
  })

  it('deleteInbox is a no-op when it is the last remaining inbox', () => {
    seedLocalStorage(initialState({}))
    const { result } = renderStore()
    act(() => result.current.deleteInbox('inbox-default'))
    expect(result.current.state.inboxes).toHaveLength(1)
  })

  it('deleteInbox removes an empty non-last inbox and reassigns activeInboxId when it was active', () => {
    seedLocalStorage(initialState({
      inboxes: [
        { id: 'a', name: 'A', items: [] },
        { id: 'b', name: 'B', items: [] },
      ],
      activeInboxId: 'a',
    }))
    const { result } = renderStore()
    act(() => result.current.deleteInbox('a'))
    expect(result.current.state.inboxes.map(ib => ib.id)).toEqual(['b'])
    expect(result.current.state.activeInboxId).toBe('b')
  })

  it('setActiveInbox switches, and no-ops for an unknown id', () => {
    seedLocalStorage(initialState({
      inboxes: [
        { id: 'a', name: 'A', items: [] },
        { id: 'b', name: 'B', items: [] },
      ],
      activeInboxId: 'a',
    }))
    const { result } = renderStore()
    act(() => result.current.setActiveInbox('b'))
    expect(result.current.state.activeInboxId).toBe('b')
    act(() => result.current.setActiveInbox('nope'))
    expect(result.current.state.activeInboxId).toBe('b')
  })
})

describe('active-inbox scoping', () => {
  it('addHoldingItem / reorderHolding / createItem / indentItem / dedentItem only affect the active inbox', () => {
    seedLocalStorage(initialState({
      inboxes: [
        { id: 'a', name: 'A', items: [] },
        { id: 'b', name: 'B', items: [] },
      ],
      activeInboxId: 'a',
    }))
    const { result } = renderStore()

    act(() => result.current.addHoldingItem('in-a'))
    expect(result.current.state.inboxes.find(ib => ib.id === 'a')!.items.map(i => i.text)).toEqual(['in-a'])
    expect(result.current.state.inboxes.find(ib => ib.id === 'b')!.items).toEqual([])

    act(() => result.current.setActiveInbox('b'))
    act(() => result.current.addHoldingItem('in-b'))
    expect(result.current.state.inboxes.find(ib => ib.id === 'a')!.items.map(i => i.text)).toEqual(['in-a'])
    expect(result.current.state.inboxes.find(ib => ib.id === 'b')!.items.map(i => i.text)).toEqual(['in-b'])
  })
})

describe('cross-inbox generic operations', () => {
  it('deleteItem / toggleDone / editItem work on an item sitting in a non-active inbox', () => {
    seedLocalStorage(initialState({
      inboxes: [
        { id: 'a', name: 'A', items: [] },
        { id: 'b', name: 'B', items: [makeItem('in-b')] },
      ],
      activeInboxId: 'a',
    }))
    const { result } = renderStore()

    act(() => result.current.toggleDone('in-b'))
    expect(result.current.state.inboxes.find(ib => ib.id === 'b')!.items[0].state).toBe('done')

    act(() => result.current.editItem('in-b', 'renamed'))
    expect(result.current.state.inboxes.find(ib => ib.id === 'b')!.items[0].text).toBe('renamed')

    act(() => result.current.deleteItem('in-b'))
    expect(result.current.state.inboxes.find(ib => ib.id === 'b')!.items).toEqual([])
  })
})

describe('moveItemToHolding targets the active inbox', () => {
  it('lands a day item in whichever inbox is active, not a fixed default', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('day-item')] } },
      inboxes: [
        { id: 'inbox-default', name: 'Inbox', items: [] },
        { id: 'b', name: 'B', items: [] },
      ],
      activeInboxId: 'b',
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToHolding('day-item'))
    expect(result.current.state.inboxes.find(ib => ib.id === 'b')!.items.map(i => i.id)).toEqual(['day-item'])
    expect(result.current.state.inboxes.find(ib => ib.id === 'inbox-default')!.items).toEqual([])
  })
})

describe('vacuumUnfinishedItems', () => {
  it('sweeps todo/doing top-level items from past days into a new active inbox, leaving done/cancelled behind', () => {
    const y1 = daysBefore(2)
    const y2 = daysBefore(1)
    seedLocalStorage(initialState({
      days: {
        [y1]: { items: [makeItem('old-todo'), makeItem('old-done', { state: 'done' })] },
        [y2]: { items: [makeItem('old-cancelled', { state: 'cancelled' }), makeItem('old-doing', { state: 'doing' })] },
        [TODAY]: { items: [makeItem('today-todo')] },
      },
    }))
    const { result } = renderStore()
    act(() => result.current.vacuumUnfinishedItems())

    const vacuumInbox = result.current.state.inboxes.find(ib => ib.name === `Vacuumed ${TODAY}`)
    expect(vacuumInbox).toBeDefined()
    expect(vacuumInbox!.items.map(i => i.id)).toEqual(['old-todo', 'old-doing'])
    expect(result.current.state.activeInboxId).toBe(vacuumInbox!.id)

    expect(result.current.state.days[y1].items.map(i => i.id)).toEqual(['old-done'])
    expect(result.current.state.days[y2].items.map(i => i.id)).toEqual(['old-cancelled'])
    // Today is untouched even though it holds an unfinished item.
    expect(result.current.state.days[TODAY].items.map(i => i.id)).toEqual(['today-todo'])
  })

  it('recurses into a finished block: sheds its unfinished children, keeps the finished ones', () => {
    const y1 = daysBefore(1)
    const block = makeItem('block', {
      type: 'block',
      state: 'done',
      children: [
        makeItem('child-done', { state: 'done' }),
        makeItem('child-todo', { state: 'todo', startTime: '09:00', division: 'morning' }),
      ],
    })
    seedLocalStorage(initialState({ days: { [y1]: { items: [block] } } }))
    const { result } = renderStore()
    act(() => result.current.vacuumUnfinishedItems())

    const vacuumInbox = result.current.state.inboxes.find(ib => ib.name === `Vacuumed ${TODAY}`)!
    expect(vacuumInbox.items.map(i => i.id)).toEqual(['child-todo'])
    // Own placement fields cleared, matching moveItemToHolding's non-recursive clearing.
    expect(vacuumInbox.items[0].startTime).toBeUndefined()
    expect(vacuumInbox.items[0].division).toBeUndefined()

    const keptBlock = result.current.state.days[y1].items[0]
    expect(keptBlock.id).toBe('block')
    expect(keptBlock.children.map(c => c.id)).toEqual(['child-done'])
  })

  it('is a no-op (no new inbox) when nothing in past days is unfinished', () => {
    const y1 = daysBefore(1)
    seedLocalStorage(initialState({ days: { [y1]: { items: [makeItem('done', { state: 'done' })] } } }))
    const { result } = renderStore()
    const before = result.current.state.inboxes.length
    act(() => result.current.vacuumUnfinishedItems())
    expect(result.current.state.inboxes.length).toBe(before)
  })

  it('is idempotent: running it twice leaves nothing further to vacuum on the second run', () => {
    const y1 = daysBefore(1)
    seedLocalStorage(initialState({ days: { [y1]: { items: [makeItem('old-todo')] } } }))
    const { result } = renderStore()
    act(() => result.current.vacuumUnfinishedItems())
    const inboxCountAfterFirst = result.current.state.inboxes.length
    act(() => result.current.vacuumUnfinishedItems())
    expect(result.current.state.inboxes.length).toBe(inboxCountAfterFirst)
  })
})

// ── Item history / provenance (Phase 21) ────────────────────────────────────────

function historyOf(items: CalendarItem[], id: string): CalendarItem['history'] {
  for (const item of items) {
    if (item.id === id) return item.history
    const found = historyOf(item.children, id)
    if (found) return found
  }
  return undefined
}

describe('item history — creation', () => {
  it('createItem stamps a single "created" entry', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [makeItem('a')] } } }))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.createItem('a', null) })
    const history = historyOf(result.current.state.days[TODAY].items, newId)
    expect(history).toHaveLength(1)
    expect(history![0].type).toBe('created')
  })

  it('createBefore stamps a "created" entry', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [makeItem('a')] } } }))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.createBefore('a', null) })
    const history = historyOf(result.current.state.days[TODAY].items, newId)
    expect(history?.map(h => h.type)).toEqual(['created'])
  })

  it('addItemToDivision stamps a "created" entry', () => {
    seedLocalStorage(initialState({}))
    const { result } = renderStore()
    let newId = ''
    act(() => { newId = result.current.addItemToDivision('morning') })
    const history = historyOf(result.current.state.days[TODAY].items, newId)
    expect(history?.map(h => h.type)).toEqual(['created'])
  })

  it('addHoldingItem stamps a "created" entry', () => {
    seedLocalStorage(initialState({}))
    const { result } = renderStore()
    act(() => result.current.addHoldingItem('new inbox item'))
    const history = result.current.state.inboxes[0].items[0].history
    expect(history?.map(h => h.type)).toEqual(['created'])
  })
})

describe('item history — moves', () => {
  it('moveItemToHolding logs a "moved" entry from the day to the active inbox', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToHolding('a'))
    const history = result.current.state.inboxes[0].items[0].history!
    expect(history.at(-1)!.type).toBe('moved')
    expect(history.at(-1)!.from).toEqual({ kind: 'day', date: TODAY, division: 'morning' })
    expect(history.at(-1)!.to).toEqual({ kind: 'inbox', inboxId: 'inbox-default', inboxName: 'Inbox' })
  })

  it('rescheduleItem to a different day logs "moved"', () => {
    const future = daysBefore(-5)
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [makeItem('a')] } } }))
    const { result } = renderStore()
    act(() => result.current.rescheduleItem('a', future, 'evening'))
    const history = historyOf(result.current.state.days[future].items, 'a')!
    expect(history.at(-1)!.type).toBe('moved')
    expect(history.at(-1)!.from).toEqual({ kind: 'day', date: TODAY, division: undefined })
    expect(history.at(-1)!.to).toEqual({ kind: 'day', date: future, division: 'evening' })
  })

  it('rescheduleItem from an inbox to a day logs "moved"', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('h')] }))
    const { result } = renderStore()
    act(() => result.current.rescheduleItem('h', TODAY, 'morning'))
    const history = historyOf(result.current.state.days[TODAY].items, 'h')!
    expect(history.at(-1)!.from).toEqual({ kind: 'inbox', inboxId: 'inbox-default', inboxName: 'Inbox' })
    expect(history.at(-1)!.to).toEqual({ kind: 'day', date: TODAY, division: 'morning' })
  })

  it('a same-day division change (moveItemToDivision) does NOT log a "moved" entry', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToDivision('a', 'evening'))
    const history = historyOf(result.current.state.days[TODAY].items, 'a')
    expect(history ?? []).toHaveLength(0)
  })

  it('a same-day moveItemToSlot does NOT log, but pulling from a different day does', () => {
    const past = daysBefore(1)
    seedLocalStorage(initialState({
      days: {
        [TODAY]: { items: [makeItem('same-day', { startTime: '08:00' })] },
        [past]: { items: [makeItem('other-day')] },
      },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToSlot('same-day', '09:00'))
    expect(historyOf(result.current.state.days[TODAY].items, 'same-day') ?? []).toHaveLength(0)

    act(() => result.current.moveItemToSlot('other-day', '10:00'))
    const moved = historyOf(result.current.state.days[TODAY].items, 'other-day')!
    expect(moved.at(-1)!.type).toBe('moved')
    expect(moved.at(-1)!.from).toEqual({ kind: 'day', date: past, division: undefined })
  })

  it('bulk moveItemsToHolding / rescheduleItems log a "moved" entry per item', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a'), makeItem('b')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemsToHolding(['a', 'b']))
    const ib = result.current.state.inboxes[0]
    expect(ib.items.map(i => i.history?.at(-1)?.type)).toEqual(['moved', 'moved'])

    const future = daysBefore(-3)
    act(() => result.current.rescheduleItems(['a', 'b'], future))
    const rescheduled = historyOf(result.current.state.days[future].items, 'a')!
    expect(rescheduled.at(-1)!.type).toBe('moved')
    expect(rescheduled.at(-1)!.to).toEqual({ kind: 'day', date: future, division: undefined })
  })

  it('history is capped to the most recent 20 entries', () => {
    seedLocalStorage(initialState({ days: { [TODAY]: { items: [makeItem('a')] } } }))
    const { result } = renderStore()
    const dayA = TODAY
    const dayB = daysBefore(-1)
    let lastTarget = dayA
    for (let i = 0; i < 25; i++) {
      lastTarget = i % 2 === 0 ? dayB : dayA
      act(() => result.current.rescheduleItem('a', lastTarget))
    }
    const history = historyOf(result.current.state.days[lastTarget].items, 'a')!
    expect(history.length).toBeLessThanOrEqual(20)
  })
})

describe('item history — vacuum', () => {
  it('vacuumUnfinishedItems logs a "vacuumed" entry with the original day/division and the new inbox', () => {
    const y1 = daysBefore(1)
    seedLocalStorage(initialState({
      days: { [y1]: { items: [makeItem('old-todo', { division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.vacuumUnfinishedItems())
    const vacuumInbox = result.current.state.inboxes.find(ib => ib.name === `Vacuumed ${TODAY}`)!
    const entry = vacuumInbox.items[0].history!.at(-1)!
    expect(entry.type).toBe('vacuumed')
    expect(entry.from).toEqual({ kind: 'day', date: y1, division: 'morning' })
    expect(entry.to).toEqual({ kind: 'inbox', inboxId: vacuumInbox.id, inboxName: vacuumInbox.name })
  })
})
