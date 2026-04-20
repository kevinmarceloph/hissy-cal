import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useCalendarStore } from './store'
import type { AppState, CalendarItem } from './types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const TODAY = today()

function makeItem(id: string, overrides: Partial<CalendarItem> = {}): CalendarItem {
  return {
    id,
    type: 'task',
    text: id,
    children: [],
    durationMinutes: 30,
    state: 'todo',
    priority: 0,
    expanded: false,
    ...overrides,
  }
}

function initialState(overrides: Partial<AppState> = {}): AppState {
  return {
    selectedDate: TODAY,
    days: { [TODAY]: { items: [] } },
    holdingItems: [],
    ...overrides,
  }
}

function seedLocalStorage(state: AppState) {
  localStorage.setItem('hissycal-state-v7', JSON.stringify(state))
}

function renderStore() {
  return renderHook(() => useCalendarStore())
}

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  localStorage.clear()
})

// ── moveItemToHolding ─────────────────────────────────────────────────────────

describe('moveItemToHolding', () => {
  it('moves a day item to holding and clears startTime/division', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a', { startTime: '09:00', division: 'morning' })] } },
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToHolding('a'))
    expect(result.current.state.holdingItems).toHaveLength(1)
    expect(result.current.state.holdingItems[0].id).toBe('a')
    expect(result.current.state.holdingItems[0].startTime).toBeUndefined()
    expect(result.current.state.holdingItems[0].division).toBeUndefined()
    expect(result.current.state.days[TODAY].items).toHaveLength(0)
  })

  it('moves a holding item that is already in holding — no-op on holding items (extracts and re-adds)', () => {
    seedLocalStorage(initialState({
      holdingItems: [makeItem('h')],
    }))
    const { result } = renderStore()
    act(() => result.current.moveItemToHolding('h'))
    expect(result.current.state.holdingItems).toHaveLength(1)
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
    expect(result.current.state.holdingItems).toHaveLength(0)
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
    expect(result.current.state.holdingItems).toHaveLength(0)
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
    expect(result.current.state.holdingItems[0].state).toBe('done')
  })

  it('works on nested children', () => {
    const child = makeItem('child')
    const parent = makeItem('parent', { children: [child], expanded: true })
    seedLocalStorage(initialState({ holdingItems: [parent] }))
    const { result } = renderStore()
    act(() => result.current.toggleDone('child'))
    expect(result.current.state.holdingItems[0].children[0].state).toBe('done')
  })
})

// ── setItemDuration ───────────────────────────────────────────────────────────

describe('setItemDuration', () => {
  it('snaps to 15-min increments', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setItemDuration('a', 38))
    expect(result.current.state.days[TODAY].items[0].durationMinutes).toBe(45)
  })

  it('enforces minimum of 15 min', () => {
    seedLocalStorage(initialState({
      days: { [TODAY]: { items: [makeItem('a')] } },
    }))
    const { result } = renderStore()
    act(() => result.current.setItemDuration('a', 5))
    expect(result.current.state.days[TODAY].items[0].durationMinutes).toBe(15)
  })

  it('accepts exact multiples', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('h')] }))
    const { result } = renderStore()
    act(() => result.current.setItemDuration('h', 60))
    expect(result.current.state.holdingItems[0].durationMinutes).toBe(60)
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
    const holding = result.current.state.holdingItems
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
    expect(result.current.state.holdingItems).toHaveLength(0)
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
    const holding = result.current.state.holdingItems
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
    const holding = result.current.state.holdingItems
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
    const holding = result.current.state.holdingItems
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
    const children = result.current.state.holdingItems[0].children
    expect(children[0].id).toBe('existing-child')
    expect(children[1].id).toBe(newId)
  })
})

// ── deleteItem ────────────────────────────────────────────────────────────────

describe('deleteItem', () => {
  it('removes item from holding', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('a'), makeItem('b')] }))
    const { result } = renderStore()
    act(() => result.current.deleteItem('a'))
    expect(result.current.state.holdingItems).toHaveLength(1)
    expect(result.current.state.holdingItems[0].id).toBe('b')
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
    expect(result.current.state.holdingItems[0].children).toHaveLength(0)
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
    const ids = result.current.state.holdingItems.map(i => i.id)
    expect(ids.indexOf('c')).toBeLessThan(ids.indexOf('a'))
  })
})

// ── Tree integrity invariants ─────────────────────────────────────────────────

describe('tree integrity', () => {
  it('item appears only once after moveItemToDivision', () => {
    seedLocalStorage(initialState({ holdingItems: [makeItem('h')] }))
    const { result } = renderStore()
    act(() => result.current.moveItemToDivision('h', 'morning'))

    const allIds: string[] = []
    result.current.state.holdingItems.forEach(i => allIds.push(i.id))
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
      ...collectIds(result.current.state.holdingItems),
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
})
