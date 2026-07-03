import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DndContext } from '@dnd-kit/core'
import FlowView from './FlowView'
import type { DayData } from '../types'
import { addDaysISO, todayISO, DEFAULT_DAY_START_HOUR, DEFAULT_DIVISIONS } from '../utils'
import { ItemCallbacksContext, type ItemCallbacksContextValue } from '../context/ItemCallbacks'

// Flow view (Phase 18): days stack from (logical) today onwards; each renders its own
// Anytime + division bands, and interactions retarget the store's selected date.

const TODAY = todayISO()
const TOMORROW = addDaysISO(TODAY, 1)

function makeItem(id: string, overrides = {}) {
  return { id, type: 'task' as const, text: id, children: [], state: 'todo' as const, priority: 0 as const, expanded: false, ...overrides }
}

function setup(days: Record<string, DayData>, onNavigateToDate = vi.fn()) {
  const ctx = {
    onToggleDone: vi.fn(),
    onSetItemState: vi.fn(),
    onToggleExpanded: vi.fn(),
    onEdit: vi.fn(),
    onFocusItem: vi.fn(),
    onCreateAfter: vi.fn(),
    onCreateBefore: vi.fn(),
    onAddItemToDivision: vi.fn(() => 'new-id'),
    onSetDivisionWindow: vi.fn(),
    onSetItemTime: vi.fn(),
    focusedItemId: null,
    focusedItemIdRef: { current: null },
    focusCursorAtRef: { current: null },
    cursorItemId: null,
    overItemId: null,
    activeDragId: null,
    flatDayOrder: [],
    flatHoldingOrder: [],
    categories: [],
    selectedItemIds: new Set<string>(),
    divisionsForDate: () => DEFAULT_DIVISIONS,
  } as unknown as ItemCallbacksContextValue
  render(
    <ItemCallbacksContext.Provider value={ctx}>
      <DndContext>
        <FlowView
          days={days}
          dayStartHour={DEFAULT_DAY_START_HOUR}
          onNavigateToDate={onNavigateToDate}
        />
      </DndContext>
    </ItemCallbacksContext.Provider>,
  )
  return { onNavigateToDate }
}

describe('FlowView', () => {
  it('renders Today and Tomorrow day headers from today onwards', () => {
    setup({})
    expect(screen.getByText('Today')).toBeInTheDocument()
    expect(screen.getByText('Tomorrow')).toBeInTheDocument()
    // No past days: exactly one header per rendered day, starting at today.
    const sections = document.querySelectorAll('[data-flowdate]')
    expect(sections[0].getAttribute('data-flowdate')).toBe(TODAY)
    expect(sections.length).toBeGreaterThan(2)
  })

  it("renders each day's items under that day, in its division band", () => {
    setup({
      [TODAY]: { items: [makeItem('walk dog', { division: DEFAULT_DIVISIONS[0].id })] },
      [TOMORROW]: { items: [makeItem('dentist', { division: DEFAULT_DIVISIONS[0].id })] },
    })
    const todaySection = document.querySelector(`[data-flowdate="${TODAY}"]`)!
    const tomorrowSection = document.querySelector(`[data-flowdate="${TOMORROW}"]`)!
    expect(todaySection.textContent).toContain('walk dog')
    expect(todaySection.textContent).not.toContain('dentist')
    expect(tomorrowSection.textContent).toContain('dentist')
  })

  it("shows a day's unplaced items in its Anytime band", () => {
    setup({ [TOMORROW]: { items: [makeItem('loose end')] } })
    const tomorrowSection = document.querySelector(`[data-flowdate="${TOMORROW}"]`)!
    expect(tomorrowSection.textContent).toContain('Anytime')
    expect(tomorrowSection.textContent).toContain('loose end')
  })

  it('retargets the selected date when a day section is pressed', () => {
    const { onNavigateToDate } = setup({})
    const tomorrowSection = document.querySelector(`[data-flowdate="${TOMORROW}"]`)!
    fireEvent.pointerDown(tomorrowSection)
    expect(onNavigateToDate).toHaveBeenCalledWith(TOMORROW)
  })
})
