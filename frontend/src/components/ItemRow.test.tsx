import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ItemRow from './ItemRow'
import type { CalendarItem } from '../types'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'
import { formatTimeCompact, todayISO, type CategoryConfig } from '../utils'
import { BULLET_SIZE } from './DurationLine'

const item: CalendarItem = {
  id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false,
}

// Minimal context: spies for what these tests assert, stubs for the rest.
function setup(opts: { selected?: string[]; focusedId?: string | null; editing?: boolean; text?: string; state?: CalendarItem['state']; type?: CalendarItem['type']; isLocked?: boolean } = {}) {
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
    categories: [],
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
        isLocked={opts.isLocked ?? false}
      />
    </ItemCallbacksContext.Provider>,
  )
  return { onToggleDone, onSetItemState, onToggleSelected, onModifierSelect, onEditingChange }
}

describe('ItemRow bullet vs. right-edge select circle', () => {
  it('the bullet always toggles done, never selection', () => {
    const { onToggleDone, onToggleSelected } = setup()
    fireEvent.click(screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'))
    expect(onToggleDone).toHaveBeenCalledWith('x')
    expect(onToggleSelected).not.toHaveBeenCalled()
  })

  it('the bullet still toggles done while a selection is active — the circle owns selection', () => {
    const { onToggleDone, onToggleSelected } = setup({ selected: ['other'] })
    fireEvent.click(screen.getByTitle('Select'))
    expect(onToggleSelected).toHaveBeenCalledWith('x')
    expect(onToggleDone).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'))
    expect(onToggleDone).toHaveBeenCalledWith('x')
  })

  it('the circle offers unselect on an already-selected item', () => {
    const { onToggleSelected } = setup({ selected: ['x'] })
    fireEvent.click(screen.getByTitle('Unselect'))
    expect(onToggleSelected).toHaveBeenCalledWith('x')
  })
})

describe('ItemRow linked / locked (Phase 15)', () => {
  it('keeps the checkbox clickable while locked (dim is opacity, not pointer-events)', () => {
    const { onToggleDone } = setup({ isLocked: true })
    fireEvent.click(screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'))
    expect(onToggleDone).toHaveBeenCalledWith('x')
  })
})

describe('ItemRow in-progress (doing) state', () => {
  it('right-click on the checkbox sets the doing state', () => {
    const { onSetItemState, onToggleDone } = setup()
    fireEvent.contextMenu(screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'))
    expect(onSetItemState).toHaveBeenCalledWith('x', 'doing')
    expect(onToggleDone).not.toHaveBeenCalled()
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
    fireEvent.contextMenu(screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'))
    expect(onSetItemState).toHaveBeenCalledWith('x', 'doing')
  })
})

describe('ItemRow cancelled state', () => {
  it('middle-click on the checkbox sets the cancelled state', () => {
    const { onSetItemState } = setup()
    fireEvent(
      screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'),
      new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }),
    )
    expect(onSetItemState).toHaveBeenCalledWith('x', 'cancelled')
  })

  it('middle-click on a cancelled item clears it back to todo', () => {
    const { onSetItemState } = setup({ state: 'cancelled' })
    fireEvent(
      screen.getByTitle('Cancelled — middle-click to clear'),
      new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }),
    )
    expect(onSetItemState).toHaveBeenCalledWith('x', 'todo')
  })

  it('middle-click on a note dash sets the cancelled state', () => {
    const { onSetItemState } = setup({ type: 'note' })
    fireEvent(
      screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)'),
      new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }),
    )
    expect(onSetItemState).toHaveBeenCalledWith('x', 'cancelled')
  })

  it('does not toggle cancelled while a selection is active', () => {
    const { onSetItemState } = setup({ selected: ['other'] })
    fireEvent(
      screen.getByTitle('Select'),
      new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }),
    )
    expect(onSetItemState).not.toHaveBeenCalled()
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
      categories: [],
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

describe('ItemRow Enter at start of text', () => {
  function setupEditing(text: string) {
    const onEdit = vi.fn()
    const onCreateBefore = vi.fn(() => 'new-id')
    const onFocusItem = vi.fn()
    const ctx = {
      onToggleDone: vi.fn(),
      onSetItemState: vi.fn(),
      onToggleExpanded: vi.fn(),
      onConvertType: vi.fn(),
      onCreateAfter: vi.fn(),
      onCreateBefore,
      onFocusItem,
      onEdit,
      focusedItemIdRef: { current: 'x' },
      focusCursorAtRef: { current: null },
      flatDayOrder: [],
      flatHoldingOrder: [],
      selectedItemIds: new Set<string>(),
      onToggleSelected: vi.fn(),
      onModifierSelect: vi.fn(),
      categories: [],
    } as unknown as ItemCallbacksContextValue
    render(
      <ItemCallbacksContext.Provider value={ctx}>
        <ItemRow item={{ ...item, text }} lineColor="#94a3b8" isDone={false} listeners={undefined}
          attributes={{} as never} isEditing onEditingChange={vi.fn()} />
      </ItemCallbacksContext.Provider>,
    )
    return { input: screen.getByRole('textbox') as HTMLInputElement, onEdit, onCreateBefore, onFocusItem }
  }

  it('commits typed-but-unsaved text before inserting the sibling above', () => {
    // New item: store text is still '' — the typed text lives only in the input.
    const { input, onEdit, onCreateBefore, onFocusItem } = setupEditing('')
    input.value = 'World'
    input.setSelectionRange(0, 0)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onEdit).toHaveBeenCalledWith('x', 'World')
    expect(onCreateBefore).toHaveBeenCalledWith('x', null, '', 'task')
    expect(onFocusItem).toHaveBeenCalledWith('new-id', 0)
  })

  it('does not rewrite already-committed text', () => {
    const { input, onEdit, onCreateBefore } = setupEditing('Hello')
    input.setSelectionRange(0, 0)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onEdit).not.toHaveBeenCalled()
    expect(onCreateBefore).toHaveBeenCalledWith('x', null, '', 'task')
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
      categories: [],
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

describe('ItemRow navigate-back from time re-enters text editing', () => {
  // Regression: focusing the time field blurs the text input, which exits edit mode
  // and unmounts it. Pressing ← in the time field must re-enter editing (via
  // onFocusItem) rather than focus nothing. isEditing=false models the torn-down text.
  it('calls onFocusItem at the text end when the text input is no longer mounted', () => {
    const onFocusItem = vi.fn()
    const ctx = {
      focusedItemIdRef: { current: null },
      focusCursorAtRef: { current: null },
      flatDayOrder: [],
      flatHoldingOrder: [],
      selectedItemIds: new Set<string>(),
      onFocusItem,
      onSetItemTime: vi.fn(),
      onClearItemTime: vi.fn(),
      categories: [],
    } as unknown as ItemCallbacksContextValue
    render(
      <ItemCallbacksContext.Provider value={ctx}>
        <ItemRow item={{ ...item, startTime: '09:00' }} lineColor="#94a3b8" isDone={false}
          listeners={undefined} attributes={{} as never} isEditing={false} onEditingChange={vi.fn()} />
      </ItemCallbacksContext.Provider>,
    )
    // Enter the time field, put the caret at the start, then press ← to navigate back.
    fireEvent.click(screen.getByText(formatTimeCompact('09:00')))
    const timeInput = screen.getByRole('textbox') as HTMLInputElement
    timeInput.setSelectionRange(0, 0)
    fireEvent.keyDown(timeInput, { key: 'ArrowLeft' })
    // No text input is mounted (isEditing=false), so it must route through the store
    // at the end of the text ('Hello'.length === 5).
    expect(onFocusItem).toHaveBeenCalledWith('x', 5)
  })
})

describe('ItemRow ArrowRight-at-end opens the time field', () => {
  it('reveals the time editor when the caret is at the end of the text', () => {
    setup({ editing: true, text: 'Hello' })
    const input = screen.getByRole('textbox') as HTMLInputElement
    // Only the text input exists until we navigate right into the time field.
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    input.setSelectionRange(input.value.length, input.value.length)
    fireEvent.keyDown(input, { key: 'ArrowRight' })
    expect(screen.getAllByRole('textbox')).toHaveLength(2)
  })

  it('does not open the time field when the caret is mid-text', () => {
    setup({ editing: true, text: 'Hello' })
    const input = screen.getByRole('textbox') as HTMLInputElement
    input.setSelectionRange(2, 2)
    fireEvent.keyDown(input, { key: 'ArrowRight' })
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
  })
})

describe('ItemRow right-edge quick actions (move / re-schedule)', () => {
  function renderRow(area: 'day' | 'holding') {
    const onMoveToHolding = vi.fn()
    const onReschedule = vi.fn()
    const ctx = {
      focusedItemIdRef: { current: null },
      focusCursorAtRef: { current: null },
      flatDayOrder: [],
      flatHoldingOrder: [],
      selectedItemIds: new Set<string>(),
      onMoveToHolding,
      onReschedule,
      categories: [],
      divisionsForDate: () => [],
    } as unknown as ItemCallbacksContextValue
    render(
      <ItemCallbacksContext.Provider value={ctx}>
        <ItemRow item={item} lineColor="#94a3b8" isDone={false} listeners={undefined}
          attributes={{} as never} isEditing={false} onEditingChange={vi.fn()}
          area={area} showTimeGutter={area === 'day'} />
      </ItemCallbacksContext.Provider>,
    )
    return { onMoveToHolding, onReschedule }
  }

  it('day item: "Move to Inbox" sends the item to holding', () => {
    const { onMoveToHolding, onReschedule } = renderRow('day')
    fireEvent.click(screen.getByTitle('Move to Inbox'))
    expect(onMoveToHolding).toHaveBeenCalledWith('x')
    expect(onReschedule).not.toHaveBeenCalled()
  })

  it('Inbox item: "Move to Today" re-schedules onto today (gutter-less row)', () => {
    const { onMoveToHolding, onReschedule } = renderRow('holding')
    fireEvent.click(screen.getByTitle('Move to Today'))
    expect(onReschedule).toHaveBeenCalledWith('x', todayISO())
    expect(onMoveToHolding).not.toHaveBeenCalled()
  })

  it('"Re-schedule" opens the re-schedule modal', () => {
    renderRow('day')
    fireEvent.click(screen.getByTitle('Re-schedule'))
    expect(screen.getByRole('heading', { name: 'Re-schedule' })).toBeInTheDocument()
  })
})

describe('ItemRow category pill', () => {
  const cats: CategoryConfig[] = [{ id: 'c1', shortcode: 'HC', name: 'HissyCal', color: '#eab308' }]

  function renderWithCats(opts: { text: string; editing?: boolean }) {
    const ctx = {
      focusedItemIdRef: { current: opts.editing ? 'x' : null },
      focusCursorAtRef: { current: null },
      flatDayOrder: [],
      flatHoldingOrder: [],
      selectedItemIds: new Set<string>(),
      categories: cats,
    } as unknown as ItemCallbacksContextValue
    render(
      <ItemCallbacksContext.Provider value={ctx}>
        <ItemRow item={{ ...item, text: opts.text }} lineColor="#94a3b8" isDone={false}
          listeners={undefined} attributes={{} as never} isEditing={opts.editing ?? false} onEditingChange={vi.fn()} />
      </ItemCallbacksContext.Provider>,
    )
  }

  it('wraps a matching leading shortcode in a pill and shows the rest as text', () => {
    renderWithCats({ text: 'HC ship it' })
    const pill = screen.getByText('HC')
    expect(pill).toBeInTheDocument()
    expect(pill.getAttribute('title')).toBe('HissyCal')
    // the remaining text is still present
    expect(screen.getByText(/ship it/)).toBeInTheDocument()
  })

  it('renders non-matching text plainly (no pill)', () => {
    renderWithCats({ text: 'hc lowercase' })
    expect(screen.getByText('hc lowercase')).toBeInTheDocument()
    expect(screen.queryByTitle('HissyCal')).not.toBeInTheDocument()
  })

  it('shows the full raw shortcode in the input while editing (no pill)', () => {
    renderWithCats({ text: 'HC ship it', editing: true })
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('HC ship it')
    expect(screen.queryByTitle('HissyCal')).not.toBeInTheDocument()
  })
})

describe('ItemRow edit keyboard bar (mobile accessory toolbar)', () => {
  function setupEditing() {
    const onMoveItemSibling = vi.fn()
    const onIndentItem = vi.fn()
    const onDedentItem = vi.fn()
    const onFocusItem = vi.fn()
    const ctx = {
      onToggleDone: vi.fn(),
      onSetItemState: vi.fn(),
      onConvertType: vi.fn(),
      onEdit: vi.fn(),
      onMoveItemSibling,
      onIndentItem,
      onDedentItem,
      onFocusItem,
      focusedItemIdRef: { current: 'x' },
      focusCursorAtRef: { current: null },
      flatDayOrder: [],
      flatHoldingOrder: [],
      selectedItemIds: new Set<string>(),
      onToggleSelected: vi.fn(),
      onModifierSelect: vi.fn(),
      categories: [],
    } as unknown as ItemCallbacksContextValue
    render(
      <ItemCallbacksContext.Provider value={ctx}>
        <ItemRow item={item} lineColor="#94a3b8" isDone={false} listeners={undefined}
          attributes={{} as never} isEditing onEditingChange={vi.fn()} />
      </ItemCallbacksContext.Provider>,
    )
    return { onMoveItemSibling, onIndentItem, onDedentItem, onFocusItem }
  }

  it('is present only while editing', () => {
    setup({ editing: false })
    expect(screen.queryByTitle('Move up')).not.toBeInTheDocument()
    setup({ editing: true })
    expect(screen.getByTitle('Move up')).toBeInTheDocument()
  })

  it('Move up / Move down reorder the item among its siblings and keep focus', () => {
    const { onMoveItemSibling, onFocusItem } = setupEditing()
    fireEvent.click(screen.getByTitle('Move up'))
    expect(onMoveItemSibling).toHaveBeenCalledWith('x', 'up')
    fireEvent.click(screen.getByTitle('Move down'))
    expect(onMoveItemSibling).toHaveBeenCalledWith('x', 'down')
    // Focus returns to the moved item so the keyboard stays open.
    expect(onFocusItem).toHaveBeenCalledWith('x')
  })

  it('Indent / Outdent reparent the item', () => {
    const { onIndentItem, onDedentItem } = setupEditing()
    fireEvent.click(screen.getByTitle('Indent'))
    expect(onIndentItem).toHaveBeenCalledWith('x')
    fireEvent.click(screen.getByTitle('Outdent'))
    expect(onDedentItem).toHaveBeenCalledWith('x')
  })

  it('Done blurs the input to dismiss the keyboard', () => {
    setupEditing()
    const input = screen.getByRole('textbox') as HTMLInputElement
    input.focus()
    expect(document.activeElement).toBe(input)
    fireEvent.click(screen.getByTitle('Done'))
    expect(document.activeElement).not.toBe(input)
  })
})

describe('checkbox tap target', () => {
  it('renders the task checkbox at BULLET_SIZE, large enough to tap (≥16px)', () => {
    setup()
    const box = screen.getByTitle('Toggle done (right-click: in progress, middle-click: cancelled)')
    expect(BULLET_SIZE).toBeGreaterThanOrEqual(16)
    expect(box.style.width).toBe(`${BULLET_SIZE}px`)
    expect(box.style.height).toBe(`${BULLET_SIZE}px`)
  })
})
