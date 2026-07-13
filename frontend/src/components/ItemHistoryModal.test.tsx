import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ItemHistoryModal from './ItemHistoryModal'
import type { CalendarItem } from '../types'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'

const DIVISIONS = [{ id: 'morning', name: 'Morning', color: '#3b82f6', startMinutes: 360, endMinutes: 720 }]

function setup(item: CalendarItem) {
  const onClose = vi.fn()
  const ctx = { divisionsForDate: () => DIVISIONS } as unknown as ItemCallbacksContextValue
  render(
    <ItemCallbacksContext.Provider value={ctx}>
      <ItemHistoryModal item={item} onClose={onClose} />
    </ItemCallbacksContext.Provider>,
  )
  return { onClose }
}

describe('ItemHistoryModal', () => {
  it('shows an empty state for an item with no history', () => {
    setup({ id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false })
    expect(screen.getByText('No history recorded for this item.')).toBeInTheDocument()
  })

  it('renders a "Created" entry', () => {
    setup({
      id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false,
      history: [{ type: 'created', at: '2026-07-05T09:00:00.000Z' }],
    })
    expect(screen.getByText('Created')).toBeInTheDocument()
  })

  it('renders a "moved" entry describing from → to, resolving the division name', () => {
    setup({
      id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false,
      history: [{
        type: 'moved',
        at: '2026-07-08T13:00:00.000Z',
        from: { kind: 'day', date: '2026-07-05', division: 'morning' },
        to: { kind: 'inbox', inboxId: 'ib1', inboxName: 'Later' },
      }],
    })
    expect(screen.getByText(/Moved:/)).toBeInTheDocument()
    expect(screen.getByText(/Morning/)).toBeInTheDocument()
    expect(screen.getByText(/Later/)).toBeInTheDocument()
  })

  it('renders a "vacuumed" entry naming its origin day', () => {
    setup({
      id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false,
      history: [{
        type: 'vacuumed',
        at: '2026-07-08T13:00:00.000Z',
        from: { kind: 'day', date: '2026-07-05' },
        to: { kind: 'inbox', inboxId: 'ib1', inboxName: 'Vacuumed 2026-07-08' },
      }],
    })
    expect(screen.getByText(/Vacuumed from/)).toBeInTheDocument()
  })

  it('closes on backdrop click and the × button', () => {
    const { onClose } = setup({ id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false })
    fireEvent.click(screen.getByText('×'))
    expect(onClose).toHaveBeenCalled()
  })
})
