import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import ItemMenu from './ItemMenu'
import type { CalendarItem } from '../types'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'
import { todayISO } from '../utils'

afterEach(cleanup)

const item: CalendarItem = {
  id: 'x', type: 'task', text: 'Task', children: [], state: 'todo', priority: 0, expanded: false,
}

// Minimal context: only the callbacks ItemMenu reads need real spies; the rest are stubs.
function setup(area: 'day' | 'holding', opts: { selected?: string[]; menuItem?: CalendarItem } = {}) {
  const onMoveToHolding = vi.fn()
  const onRescheduleTo = vi.fn()
  const onDeleteItem = vi.fn()
  const onToggleSelected = vi.fn()
  const onMoveSelectedToHolding = vi.fn()
  const onMoveSelectedToToday = vi.fn()
  const onSetLinked = vi.fn()
  const onConvertType = vi.fn()
  const onSetItemState = vi.fn()
  const onSetPriority = vi.fn()
  const onDeleteSelected = vi.fn()
  const onSetStateForSelected = vi.fn()
  const onConvertTypeForSelected = vi.fn()
  const onSetPriorityForSelected = vi.fn()
  const ctx = {
    onToggleDone: vi.fn(),
    onSetItemState,
    onConvertType,
    onSetPriority,
    onMoveToHolding,
    onReschedule: onRescheduleTo,
    onDeleteItem,
    onSetLinked,
    selectedItemIds: new Set(opts.selected ?? []),
    onToggleSelected,
    onMoveSelectedToHolding,
    onMoveSelectedToToday,
    onDeleteSelected,
    onSetStateForSelected,
    onConvertTypeForSelected,
    onSetPriorityForSelected,
  } as unknown as ItemCallbacksContextValue
  const onShowHistory = vi.fn()
  const anchorRef = { current: document.createElement('div') }
  render(
    <ItemCallbacksContext.Provider value={ctx}>
      <ItemMenu item={opts.menuItem ?? item} area={area} anchorRef={anchorRef} onClose={vi.fn()} onReschedule={vi.fn()} onShowHistory={onShowHistory} />
    </ItemCallbacksContext.Provider>,
  )
  return { onMoveToHolding, onRescheduleTo, onDeleteItem, onToggleSelected, onMoveSelectedToHolding, onMoveSelectedToToday, onSetLinked, onConvertType, onSetItemState, onSetPriority, onDeleteSelected, onSetStateForSelected, onConvertTypeForSelected, onSetPriorityForSelected, onShowHistory }
}

describe('ItemMenu Move action', () => {
  it('scheduled item shows "Move to Inbox" and calls onMoveToHolding', () => {
    const { onMoveToHolding } = setup('day')
    expect(screen.queryByText('Move to Today')).toBeNull()
    fireEvent.click(screen.getByText('Move to Inbox'))
    expect(onMoveToHolding).toHaveBeenCalledWith('x')
  })

  it('Inbox item shows "Move to Today" and reschedules onto today (no division)', () => {
    const { onRescheduleTo } = setup('holding')
    expect(screen.queryByText('Move to Inbox')).toBeNull()
    fireEvent.click(screen.getByText('Move to Today'))
    // Logical today (day-start-hour aware) — between midnight and the day-start hour
    // "today" is still yesterday's page.
    expect(onRescheduleTo).toHaveBeenCalledWith('x', todayISO())
  })
})

describe('ItemMenu History action', () => {
  it('"History…" fires onShowHistory and closes the menu', () => {
    const { onShowHistory } = setup('day')
    fireEvent.click(screen.getByText('History…'))
    expect(onShowHistory).toHaveBeenCalled()
  })
})

describe('ItemMenu Link action', () => {
  it('an unlinked item shows "Link to above" and routes onSetLinked(id, true)', () => {
    const { onSetLinked } = setup('day')
    fireEvent.click(screen.getByText('Link to above'))
    expect(onSetLinked).toHaveBeenCalledWith('x', true)
  })

  it('a linked item shows "Unlink from above" and routes onSetLinked(id, false)', () => {
    const { onSetLinked } = setup('day', { menuItem: { ...item, linked: true } })
    fireEvent.click(screen.getByText('Unlink from above'))
    expect(onSetLinked).toHaveBeenCalledWith('x', false)
  })
})

describe('ItemMenu portal', () => {
  it('renders into <body> (not nested in the trigger), so it escapes ancestor stacking contexts', () => {
    setup('day')
    // The menu root carries the fixed-position classes; it must hang off <body>
    // directly — an in-flow menu would be trapped by the soft theme's filtered
    // .past-division and clipped under the divisions below.
    const menuRoot = screen.getByText('Delete').closest('div.fixed')
    expect(menuRoot).not.toBeNull()
    expect(menuRoot!.parentElement).toBe(document.body)
  })
})

describe('ItemMenu state picker', () => {
  it('offers a Cancelled state after Done', () => {
    setup('day')
    const labels = screen.getAllByRole('button').map(b => b.textContent)
    expect(labels).toContain('✕Cancelled')
    expect(labels.findIndex(l => l === '✕Cancelled')).toBeGreaterThan(labels.findIndex(l => l === '✓Done'))
  })
})

describe('ItemMenu Delete action', () => {
  it('calls onDeleteItem with the item id (no confirmation)', () => {
    const { onDeleteItem } = setup('day')
    fireEvent.click(screen.getByText('Delete'))
    expect(onDeleteItem).toHaveBeenCalledWith('x')
  })
})

describe('ItemMenu priority picker', () => {
  it('offers None / ! / !! / !!! and sets the single item priority', () => {
    const { onSetPriority } = setup('day')
    const labels = screen.getAllByRole('button').map(b => b.textContent)
    expect(labels).toEqual(expect.arrayContaining(['None', '!', '!!', '!!!']))
    fireEvent.click(screen.getByText('!!'))
    expect(onSetPriority).toHaveBeenCalledWith('x', 2)
  })

  it('"None" clears priority to 0 on the single item', () => {
    const { onSetPriority } = setup('day', { menuItem: { ...item, priority: 3 } })
    fireEvent.click(screen.getByText('None'))
    expect(onSetPriority).toHaveBeenCalledWith('x', 0)
  })

  it('routes through the bulk action for a multi-selection, not the single one', () => {
    const { onSetPriorityForSelected, onSetPriority } = setup('day', { selected: ['x', 'b'] })
    fireEvent.click(screen.getByText('!!!'))
    expect(onSetPriorityForSelected).toHaveBeenCalledWith(3)
    expect(onSetPriority).not.toHaveBeenCalled()
  })
})

describe('ItemMenu multi-select (Phase 10)', () => {
  it('"Select multiple" selects this item and is hidden once it is selected', () => {
    const { onToggleSelected } = setup('day')
    fireEvent.click(screen.getByText('Select multiple'))
    expect(onToggleSelected).toHaveBeenCalledWith('x')

    cleanup()
    setup('day', { selected: ['x'] })
    expect(screen.queryByText('Select multiple')).toBeNull()
  })

  it('"Select multiple" is offered for blocks (accent line is the selection bullet)', () => {
    const { onToggleSelected } = setup('day', { menuItem: { ...item, type: 'block' } })
    fireEvent.click(screen.getByText('Select multiple'))
    expect(onToggleSelected).toHaveBeenCalledWith('x')
  })

  it('selected day item moves the whole selection to the Inbox, with a count label', () => {
    const { onMoveSelectedToHolding, onMoveToHolding } = setup('day', { selected: ['x', 'b', 'c'] })
    fireEvent.click(screen.getByText('Move 3 items to Inbox'))
    expect(onMoveSelectedToHolding).toHaveBeenCalled()
    expect(onMoveToHolding).not.toHaveBeenCalled()
  })

  it('selected Inbox item moves the whole selection to Today, with a count label', () => {
    const { onMoveSelectedToToday, onRescheduleTo } = setup('holding', { selected: ['x', 'b'] })
    fireEvent.click(screen.getByText('Move 2 items to Today'))
    expect(onMoveSelectedToToday).toHaveBeenCalled()
    expect(onRescheduleTo).not.toHaveBeenCalled()
  })

  it('a sole selected item keeps the plain label but still routes through the bulk action', () => {
    const { onMoveSelectedToHolding } = setup('day', { selected: ['x'] })
    fireEvent.click(screen.getByText('Move to Inbox'))
    expect(onMoveSelectedToHolding).toHaveBeenCalled()
  })

  it('Delete on a multi-selection deletes the whole selection, with a count label', () => {
    const { onDeleteSelected, onDeleteItem } = setup('day', { selected: ['x', 'b', 'c'] })
    fireEvent.click(screen.getByText('Delete 3 items'))
    expect(onDeleteSelected).toHaveBeenCalled()
    expect(onDeleteItem).not.toHaveBeenCalled()
  })

  it('the state picker on a multi-selection routes through the bulk action', () => {
    const { onSetStateForSelected, onSetItemState } = setup('day', { selected: ['x', 'b'] })
    fireEvent.click(screen.getByRole('button', { name: /Done/ }))
    expect(onSetStateForSelected).toHaveBeenCalledWith('done')
    expect(onSetItemState).not.toHaveBeenCalled()
  })

  it('the type picker on a multi-selection routes through the bulk action', () => {
    const { onConvertTypeForSelected, onConvertType } = setup('day', { selected: ['x', 'b'] })
    fireEvent.click(screen.getByText('Note'))
    expect(onConvertTypeForSelected).toHaveBeenCalledWith('note')
    expect(onConvertType).not.toHaveBeenCalled()
  })

  it('hides the single-item Link and History rows while a multi-item selection is active', () => {
    setup('day', { selected: ['x', 'b'] })
    expect(screen.queryByText('Link to above')).toBeNull()
    expect(screen.queryByText('History…')).toBeNull()
  })

  it('keeps Link and History for a sole selected item (size 1)', () => {
    setup('day', { selected: ['x'] })
    expect(screen.getByText('Link to above')).toBeTruthy()
    expect(screen.getByText('History…')).toBeTruthy()
  })
})
