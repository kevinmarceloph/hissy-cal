import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ItemRow from './ItemRow'
import type { CalendarItem } from '../types'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'
import { formatTimeCompact } from '../utils'

const item: CalendarItem = {
  id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false,
}

// Minimal context: spies for what these tests assert, stubs for the rest.
function setup(opts: { selected?: string[]; focusedId?: string | null } = {}) {
  const onToggleDone = vi.fn()
  const onToggleSelected = vi.fn()
  const onModifierSelect = vi.fn()
  const onEditingChange = vi.fn()
  const ctx = {
    onToggleDone,
    onToggleExpanded: vi.fn(),
    onCreateAfter: vi.fn(),
    onFocusItem: vi.fn(),
    focusedItemIdRef: { current: opts.focusedId ?? null },
    focusCursorAtRef: { current: null },
    flatDayOrder: [],
    flatHoldingOrder: [],
    selectedItemIds: new Set(opts.selected ?? []),
    onToggleSelected,
    onModifierSelect,
  } as unknown as ItemCallbacksContextValue
  render(
    <ItemCallbacksContext.Provider value={ctx}>
      <ItemRow
        item={item}
        lineColor="#94a3b8"
        isDone={false}
        listeners={undefined}
        attributes={{} as never}
        isEditing={false}
        onEditingChange={onEditingChange}
      />
    </ItemCallbacksContext.Provider>,
  )
  return { onToggleDone, onToggleSelected, onModifierSelect, onEditingChange }
}

describe('ItemRow bullet in multi-select mode', () => {
  it('toggles done when no selection is active', () => {
    const { onToggleDone, onToggleSelected } = setup()
    fireEvent.click(screen.getByTitle('Toggle done'))
    expect(onToggleDone).toHaveBeenCalledWith('x')
    expect(onToggleSelected).not.toHaveBeenCalled()
  })

  it('toggles selection instead of done while any selection is active', () => {
    const { onToggleDone, onToggleSelected } = setup({ selected: ['other'] })
    fireEvent.click(screen.getByTitle('Select'))
    expect(onToggleSelected).toHaveBeenCalledWith('x')
    expect(onToggleDone).not.toHaveBeenCalled()
  })

  it('offers unselect on an already-selected item', () => {
    const { onToggleSelected } = setup({ selected: ['x'] })
    fireEvent.click(screen.getByTitle('Unselect'))
    expect(onToggleSelected).toHaveBeenCalledWith('x')
  })
})

describe('ItemRow modifier-click selection (while editing another item)', () => {
  function textTarget() {
    return screen.getByText('Hello').closest('.cursor-text') as HTMLElement
  }

  it('Shift-click selects the range from the edited item and does not enter edit mode', () => {
    const { onModifierSelect, onEditingChange } = setup({ focusedId: 'anchor' })
    const target = textTarget()
    fireEvent.pointerDown(target, { button: 0, shiftKey: true })
    fireEvent.click(target, { shiftKey: true })
    expect(onModifierSelect).toHaveBeenCalledWith('anchor', 'x', 'range')
    expect(onEditingChange).not.toHaveBeenCalled()
  })

  it('Ctrl/Cmd-click selects the edited item + the clicked item', () => {
    const { onModifierSelect } = setup({ focusedId: 'anchor' })
    fireEvent.pointerDown(textTarget(), { button: 0, ctrlKey: true })
    expect(onModifierSelect).toHaveBeenCalledWith('anchor', 'x', 'pair')
  })

  it('falls back to normal edit when no item is being edited', () => {
    const { onModifierSelect, onEditingChange } = setup({ focusedId: null })
    const target = textTarget()
    fireEvent.pointerDown(target, { button: 0, shiftKey: true })
    fireEvent.click(target, { shiftKey: true })
    expect(onModifierSelect).not.toHaveBeenCalled()
    expect(onEditingChange).toHaveBeenCalledWith(true)
  })
})

describe('ItemRow right-aligned time', () => {
  function renderTimed(times: { startTime?: string; endTime?: string }) {
    const timed: CalendarItem = { ...item, ...times }
    const ctx = {
      focusedItemIdRef: { current: null },
      focusCursorAtRef: { current: null },
      flatDayOrder: [],
      flatHoldingOrder: [],
      selectedItemIds: new Set<string>(),
      onSetItemTime: vi.fn(),
      onClearItemTime: vi.fn(),
    } as unknown as ItemCallbacksContextValue
    render(
      <ItemCallbacksContext.Provider value={ctx}>
        <ItemRow
          item={timed}
          lineColor="#94a3b8"
          isDone={false}
          listeners={undefined}
          attributes={{} as never}
          isEditing={false}
          onEditingChange={vi.fn()}
        />
      </ItemCallbacksContext.Provider>,
    )
  }

  it('shows a start–end range when both times are set', () => {
    renderTimed({ startTime: '09:00', endTime: '10:30' })
    const expected = `${formatTimeCompact('09:00')}-${formatTimeCompact('10:30')}`
    expect(screen.getByText(expected)).toBeInTheDocument()
  })

  it('shows only the start time when no end time is set', () => {
    renderTimed({ startTime: '09:00' })
    expect(screen.getByText(formatTimeCompact('09:00'))).toBeInTheDocument()
  })

  it('offers a "Set time" affordance when the item has no time', () => {
    renderTimed({})
    expect(screen.getByTitle('Set time')).toBeInTheDocument()
  })
})
