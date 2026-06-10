import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ItemMenu from './ItemMenu'
import type { CalendarItem } from '../types'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'

const item: CalendarItem = {
  id: 'x', type: 'task', text: 'Task', children: [], state: 'todo', priority: 0, expanded: false,
}

// Minimal context: only the callbacks ItemMenu reads need real spies; the rest are stubs.
function setup(area: 'day' | 'holding') {
  const onMoveToHolding = vi.fn()
  const onRescheduleTo = vi.fn()
  const onDeleteItem = vi.fn()
  const ctx = {
    onToggleDone: vi.fn(),
    onConvertType: vi.fn(),
    onMoveToHolding,
    onReschedule: onRescheduleTo,
    onDeleteItem,
  } as unknown as ItemCallbacksContextValue
  render(
    <ItemCallbacksContext.Provider value={ctx}>
      <ItemMenu item={item} area={area} onClose={vi.fn()} onReschedule={vi.fn()} />
    </ItemCallbacksContext.Provider>,
  )
  return { onMoveToHolding, onRescheduleTo, onDeleteItem }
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
    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    expect(onRescheduleTo).toHaveBeenCalledWith('x', today)
  })
})

describe('ItemMenu Delete action', () => {
  it('calls onDeleteItem with the item id (no confirmation)', () => {
    const { onDeleteItem } = setup('day')
    fireEvent.click(screen.getByText('Delete'))
    expect(onDeleteItem).toHaveBeenCalledWith('x')
  })
})
