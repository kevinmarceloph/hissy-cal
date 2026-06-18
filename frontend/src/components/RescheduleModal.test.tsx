import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import RescheduleModal from './RescheduleModal'
import type { CalendarItem } from '../types'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'
import { todayISO } from '../utils'

const item: CalendarItem = {
  id: 'x', type: 'task', text: 'Hello', children: [], state: 'todo', priority: 0, expanded: false,
}

const DIVISIONS = [
  { id: 'morning', name: 'Morning', color: '#3b82f6', startMinutes: 360, endMinutes: 720 },
  { id: 'evening', name: 'Evening', color: '#8b5cf6', startMinutes: 1080, endMinutes: 1440 },
]

function setup() {
  const onReschedule = vi.fn()
  const onClose = vi.fn()
  const ctx = {
    onReschedule,
    divisionsForDate: () => DIVISIONS,
  } as unknown as ItemCallbacksContextValue
  render(
    <ItemCallbacksContext.Provider value={ctx}>
      <RescheduleModal item={item} onClose={onClose} />
    </ItemCallbacksContext.Provider>,
  )
  return { onReschedule, onClose }
}

describe('RescheduleModal — unified date + division', () => {
  it('clicking a division applies the selected date + that division', () => {
    const { onReschedule, onClose } = setup()
    fireEvent.click(screen.getByText('Morning'))
    expect(onReschedule).toHaveBeenCalledWith('x', todayISO(), 'morning')
    expect(onClose).toHaveBeenCalled()
  })

  it('Anytime applies the selected date with no division', () => {
    const { onReschedule } = setup()
    fireEvent.click(screen.getByText('Anytime'))
    expect(onReschedule).toHaveBeenCalledWith('x', todayISO(), undefined)
  })

  it('division buttons follow the date picked in the calendar', () => {
    const { onReschedule } = setup()
    // Pick a future day in the current month grid (day "28" is always present).
    fireEvent.click(screen.getByRole('button', { name: '28' }))
    fireEvent.click(screen.getByText('Evening'))
    const [, date, division] = onReschedule.mock.calls[0]
    expect(date.endsWith('-28')).toBe(true)
    expect(division).toBe('evening')
  })

  it('has no division dropdown or separate re-schedule button', () => {
    setup()
    expect(screen.queryByLabelText('Division')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Re-schedule' })).toBeNull()
  })
})
