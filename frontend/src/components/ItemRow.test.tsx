import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import ItemRow from './ItemRow'
import type { CalendarItem } from '../types'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'

const item: CalendarItem = {
  id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false,
}

// Minimal context: spies for what these tests assert, stubs for the rest.
function setup(opts: { selected?: string[]; focusedId?: string | null; editing?: boolean; text?: string } = {}) {
  const renderItem: CalendarItem = { ...item, text: opts.text ?? item.text }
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

describe('ItemRow iOS keyboard autocapitalize coax', () => {
  const flushRaf = () => act(() => new Promise(r => requestAnimationFrame(() => r(undefined))))

  it('declares autocapitalize=sentences on the editing input', () => {
    setup({ editing: true, text: 'Hello' })
    expect(screen.getByRole('textbox')).toHaveAttribute('autocapitalize', 'sentences')
  })

  it('toggles autocapitalize off→sentences on an empty editing input to force WebKit to re-evaluate shift state', async () => {
    setup({ editing: true, text: '' })
    // The focus effect flips it off synchronously so iOS re-reads the shift state…
    const input = screen.getByRole('textbox')
    expect(input).toHaveAttribute('autocapitalize', 'off')
    // …then restores sentences on the next frame.
    await flushRaf()
    expect(screen.getByRole('textbox')).toHaveAttribute('autocapitalize', 'sentences')
  })

  it('does not toggle when the editing input already has text', async () => {
    setup({ editing: true, text: 'Hello' })
    expect(screen.getByRole('textbox')).toHaveAttribute('autocapitalize', 'sentences')
    await flushRaf()
    expect(screen.getByRole('textbox')).toHaveAttribute('autocapitalize', 'sentences')
  })
})
