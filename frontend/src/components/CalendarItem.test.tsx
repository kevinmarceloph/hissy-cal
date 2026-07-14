import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import CalendarItemComponent from './CalendarItem'
import type { CalendarItem } from '../types'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'

// Block-focused tests for the unified renderer: blocks render through the same
// CalendarItem → ItemRow path as tasks/notes, with the accent line as their bullet.

const block: CalendarItem = {
  id: 'blk', type: 'block', text: 'Morning', children: [], state: 'todo', priority: 0, expanded: true,
}

function setup(opts: { item?: Partial<CalendarItem>; selected?: string[]; focusedId?: string | null } = {}) {
  const renderItem: CalendarItem = { ...block, ...opts.item }
  const spies = {
    onToggleDone: vi.fn(),
    onSetItemState: vi.fn(),
    onToggleExpanded: vi.fn(),
    onSetPriority: vi.fn(),
    onClearItemTime: vi.fn(),
    onDeleteItem: vi.fn(),
    onToggleSelected: vi.fn(),
    onCreateAfter: vi.fn(),
    onCreateBefore: vi.fn(),
    onFocusItem: vi.fn(),
  }
  const ctx = {
    ...spies,
    onEdit: vi.fn(),
    onConvertType: vi.fn(),
    onIndentItem: vi.fn(),
    onDedentItem: vi.fn(),
    onMoveItemSibling: vi.fn(),
    onSetItemTime: vi.fn(),
    onModifierSelect: vi.fn(),
    onToggleExpanded: spies.onToggleExpanded,
    focusedItemId: opts.focusedId ?? null,
    focusedItemIdRef: { current: opts.focusedId ?? null },
    focusCursorAtRef: { current: null },
    overItemId: null,
    activeDragId: null,
    flatDayOrder: ['blk'],
    flatHoldingOrder: [],
    categories: [],
    selectedItemIds: new Set(opts.selected ?? []),
  } as unknown as ItemCallbacksContextValue
  render(
    <ItemCallbacksContext.Provider value={ctx}>
      <DndContext>
        <CalendarItemComponent item={renderItem} />
      </DndContext>
    </ItemCallbacksContext.Provider>,
  )
  return spies
}

describe('block accent-line bullet', () => {
  it('left-click toggles done', () => {
    const { onToggleDone, onSetItemState } = setup()
    fireEvent.click(screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'))
    expect(onToggleDone).toHaveBeenCalledWith('blk')
    expect(onSetItemState).not.toHaveBeenCalled()
  })

  it('right-click sets the in-progress (doing) state', () => {
    const { onSetItemState, onToggleDone } = setup()
    fireEvent.contextMenu(screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'))
    expect(onSetItemState).toHaveBeenCalledWith('blk', 'doing')
    expect(onToggleDone).not.toHaveBeenCalled()
  })

  it('middle-click sets the cancelled state', () => {
    const { onSetItemState } = setup()
    fireEvent(
      screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'),
      new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }),
    )
    expect(onSetItemState).toHaveBeenCalledWith('blk', 'cancelled')
  })

  it('right-click on a doing block clears it back to todo', () => {
    const { onSetItemState } = setup({ item: { state: 'doing' } })
    fireEvent.contextMenu(screen.getByTitle('In progress — right-click to clear'))
    expect(onSetItemState).toHaveBeenCalledWith('blk', 'todo')
  })

  it('middle-click on a cancelled block clears it back to todo', () => {
    const { onSetItemState } = setup({ item: { state: 'cancelled' } })
    fireEvent(
      screen.getByTitle('Cancelled — middle-click to clear'),
      new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }),
    )
    expect(onSetItemState).toHaveBeenCalledWith('blk', 'todo')
  })

  it('the right-edge circle toggles selection; the accent line still toggles done', () => {
    const { onToggleSelected, onToggleDone } = setup({ selected: ['other'] })
    fireEvent.click(screen.getByTitle('Select'))
    expect(onToggleSelected).toHaveBeenCalledWith('blk')
    expect(onToggleDone).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'))
    expect(onToggleDone).toHaveBeenCalledWith('blk')
  })
})

describe('block collapse + priority', () => {
  it('the expand toggle calls onToggleExpanded when the block has children', () => {
    const { onToggleExpanded } = setup({ item: { children: [{ ...block, id: 'c', type: 'task', text: 'child', children: [] }] } })
    fireEvent.click(screen.getByTitle('Collapse'))
    expect(onToggleExpanded).toHaveBeenCalledWith('blk')
  })

  it('hides children when collapsed (expanded: false)', () => {
    setup({ item: { expanded: false, children: [{ ...block, id: 'c', type: 'task', text: 'child task', children: [] }] } })
    expect(screen.queryByText('child task')).toBeNull()
    // collapsed block still offers the expand affordance
    expect(screen.getByTitle('Expand')).toBeInTheDocument()
  })

  it('renders a priority badge', () => {
    setup({ item: { priority: 3 } })
    expect(screen.getByText('!!!')).toBeInTheDocument()
  })
})

describe('block backspace-on-empty', () => {
  it('deletes an empty block on Backspace', () => {
    const { onDeleteItem } = setup({ item: { text: '' }, focusedId: 'blk' })
    const input = screen.getByDisplayValue('') as HTMLInputElement
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(onDeleteItem).toHaveBeenCalledWith('blk')
  })
})

describe('block Enter key', () => {
  it('Enter at the start of a non-empty title inserts a default task above', () => {
    const { onCreateBefore, onCreateAfter, onFocusItem } = setup({ focusedId: 'blk' })
    const input = screen.getByDisplayValue('Morning') as HTMLInputElement
    input.setSelectionRange(0, 0)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCreateBefore).toHaveBeenCalledWith('blk', null, '', 'task')
    expect(onCreateAfter).not.toHaveBeenCalled()
    expect(onFocusItem).toHaveBeenCalled()
  })

  it('Enter elsewhere creates a child (first child when the block is empty)', () => {
    const { onCreateAfter, onCreateBefore } = setup({ focusedId: 'blk' })
    const input = screen.getByDisplayValue('Morning') as HTMLInputElement
    input.setSelectionRange(input.value.length, input.value.length)
    fireEvent.keyDown(input, { key: 'Enter' })
    // afterId === parentId signals "prepend / first child" to createItem
    expect(onCreateAfter).toHaveBeenCalledWith('blk', 'blk', '')
    expect(onCreateBefore).not.toHaveBeenCalled()
  })
})

describe('unified children path', () => {
  it('renders block children through the generic CalendarItem loop', () => {
    setup({ item: { children: [{ ...block, id: 'c', type: 'task', text: 'child task', children: [] }] } })
    expect(screen.getByText('child task')).toBeInTheDocument()
  })

  it('renders a nested block (block inside a block) with its own accent line', () => {
    setup({ item: { children: [{ ...block, id: 'nested', text: 'Deep work', children: [] }] } })
    expect(screen.getByText('Deep work')).toBeInTheDocument()
    // both block wrappers emit the data-blockid marker
    expect(document.querySelector('[data-blockid="blk"]')).not.toBeNull()
    expect(document.querySelector('[data-blockid="nested"]')).not.toBeNull()
  })

  it('the add-child button on an empty block creates a default-type (task) child', () => {
    const { onCreateAfter } = setup()
    fireEvent.click(screen.getByTitle('Add child item'))
    expect(onCreateAfter).toHaveBeenCalledWith('blk', 'blk', '', undefined)
  })
})
