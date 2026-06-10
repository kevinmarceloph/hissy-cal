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
function setup(opts: { selected?: string[]; focusedId?: string | null; editing?: boolean; text?: string; state?: CalendarItem['state']; type?: CalendarItem['type'] } = {}) {
  const renderItem: CalendarItem = { ...item, state: opts.state ?? item.state, text: opts.text ?? item.text, type: opts.type ?? item.type }
  const onToggleDone = vi.fn()
  const onSetItemState = vi.fn()
  const onToggleSelected = vi.fn()
  const onModifierSelect = vi.fn()
  const onEditingChange = vi.fn()
  const ctx = {
    onToggleDone,
    onSetItemState,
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
        item={renderItem}
        lineColor="#94a3b8"
        isDone={false}
        listeners={undefined}
        attributes={{} as never}
        isEditing={opts.editing ?? false}
        onEditingChange={onEditingChange}
      />
    </ItemCallbacksContext.Provider>,
  )
  return { onToggleDone, onSetItemState, onToggleSelected, onModifierSelect, onEditingChange }
}

describe('ItemRow bullet in multi-select mode', () => {
  it('toggles done when no selection is active', () => {
    const { onToggleDone, onToggleSelected } = setup()
    fireEvent.click(screen.getByTitle('Toggle done (right-click: in progress)'))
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

describe('ItemRow in-progress (doing) state', () => {
  it('right-click on the checkbox sets the doing state', () => {
    const { onSetItemState, onToggleDone } = setup()
    fireEvent.contextMenu(screen.getByTitle('Toggle done (right-click: in progress)'))
    expect(onSetItemState).toHaveBeenCalledWith('x', 'doing')
    expect(onToggleDone).not.toHaveBeenCalled()
  })

  it('middle-click on the checkbox sets the doing state', () => {
    const { onSetItemState } = setup()
    fireEvent(
      screen.getByTitle('Toggle done (right-click: in progress)'),
      new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }),
    )
    expect(onSetItemState).toHaveBeenCalledWith('x', 'doing')
  })

  it('right-click on a doing item clears it back to todo', () => {
    const { onSetItemState } = setup({ state: 'doing' })
    fireEvent.contextMenu(screen.getByTitle('In progress — right-click to clear'))
    expect(onSetItemState).toHaveBeenCalledWith('x', 'todo')
  })

  it('does not toggle doing while a selection is active', () => {
    const { onSetItemState } = setup({ selected: ['other'] })
    fireEvent.contextMenu(screen.getByTitle('Select'))
    expect(onSetItemState).not.toHaveBeenCalled()
  })

  it('right-click on a note dash sets the doing state', () => {
    const { onSetItemState } = setup({ type: 'note' })
    fireEvent.contextMenu(screen.getByTitle('Toggle done (right-click: in progress)'))
    expect(onSetItemState).toHaveBeenCalledWith('x', 'doing')
  })
})

describe('ItemRow "> " / "< " prefix indents / dedents', () => {
  function setupEditing() {
    const onIndentItem = vi.fn()
    const onDedentItem = vi.fn()
    const onFocusItem = vi.fn()
    const onEdit = vi.fn()
    const ctx = {
      onToggleDone: vi.fn(),
      onToggleExpanded: vi.fn(),
      onConvertType: vi.fn(),
      onSetPriority: vi.fn(),
      onCreateAfter: vi.fn(),
      onFocusItem,
      onEdit,
      onIndentItem,
      onDedentItem,
      focusedItemIdRef: { current: 'x' },
      focusCursorAtRef: { current: null },
      flatDayOrder: [],
      flatHoldingOrder: [],
      selectedItemIds: new Set<string>(),
      onToggleSelected: vi.fn(),
      onModifierSelect: vi.fn(),
    } as unknown as ItemCallbacksContextValue
    render(
      <ItemCallbacksContext.Provider value={ctx}>
        <ItemRow item={item} lineColor="#94a3b8" isDone={false} listeners={undefined}
          attributes={{} as never} isEditing onEditingChange={vi.fn()} />
      </ItemCallbacksContext.Provider>,
    )
    return { input: screen.getByDisplayValue('Hello') as HTMLInputElement, onIndentItem, onDedentItem, onEdit }
  }

  it('"> " indents and consumes the prefix char', () => {
    const { input, onIndentItem, onDedentItem, onEdit } = setupEditing()
    input.value = '>Hello there'
    input.setSelectionRange(1, 1)
    fireEvent.keyDown(input, { key: ' ' })
    expect(onIndentItem).toHaveBeenCalledWith('x')
    expect(onDedentItem).not.toHaveBeenCalled()
    // prefix dropped; the surviving text is committed without the ">"
    expect(onEdit).toHaveBeenCalledWith('x', 'Hello there')
  })

  it('"< " dedents and consumes the prefix char', () => {
    const { input, onIndentItem, onDedentItem } = setupEditing()
    input.value = '<'
    input.setSelectionRange(1, 1)
    fireEvent.keyDown(input, { key: ' ' })
    expect(onDedentItem).toHaveBeenCalledWith('x')
    expect(onIndentItem).not.toHaveBeenCalled()
  })

  it('ignores a space when the cursor is not right after a leading > / <', () => {
    const { input, onIndentItem, onDedentItem } = setupEditing()
    input.value = 'a>b'
    input.setSelectionRange(2, 2)
    fireEvent.keyDown(input, { key: ' ' })
    expect(onIndentItem).not.toHaveBeenCalled()
    expect(onDedentItem).not.toHaveBeenCalled()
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

describe('ItemRow iOS keyboard autocapitalize re-arm', () => {
  it('declares autocapitalize=sentences on the editing input', () => {
    setup({ editing: true, text: 'Hello' })
    expect(screen.getByRole('textbox')).toHaveAttribute('autocapitalize', 'sentences')
  })

  // jsdom doesn't implement execCommand; assign a mock (the real path runs only in browsers).
  function stubExecCommand() {
    const exec = vi.fn()
    ;(document as unknown as { execCommand: unknown }).execCommand = exec
    return exec
  }

  it('re-arms the iOS shift key on an empty editing input by running a char through the edit pipeline and deleting it', () => {
    const exec = stubExecCommand()
    setup({ editing: true, text: '' })
    // Mimics the manual "type a letter, delete it" fix: insert one char, then delete.
    expect(exec.mock.calls).toEqual([['insertText', false, 'x'], ['delete']])
  })

  it('does not re-arm when the editing input already has text', () => {
    const exec = stubExecCommand()
    setup({ editing: true, text: 'Hello' })
    expect(exec).not.toHaveBeenCalled()
  })
})
