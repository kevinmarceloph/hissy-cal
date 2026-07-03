import { useEffect, useRef, useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem, DayData } from '../types'
import { addDaysISO, logicalNowMinutes, todayISO } from '../utils'
import CalendarItemComponent from './CalendarItem'
import DivisionComp from './Division'
import AddItemRow from './AddItemRow'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { usePullToRefresh, PULL_TRIGGER } from '../hooks/usePullToRefresh'

// Flow view (Phase 18): a continuous scroll of days from (logical) today onwards.
// Days stack vertically — each renders its Anytime band + division bands with the same
// components as the day view, so items stay fully interactive. The window grows as the
// user scrolls (no past days). Interactions retarget the store's selectedDate via the
// section's pointer/focus capture, so selected-date actions (add, Enter, indent, reorder)
// land on the day being touched.

interface Props {
  days: Record<string, DayData>
  dayStartHour: number
  onNavigateToDate: (date: string) => void
  onRefresh?: () => void
  refreshing?: boolean
  // Increments when the header's Today button asks the view to jump back to the top.
  scrollTopSignal?: number
}

const INITIAL_DAYS = 14
const EXTEND_BY = 14
const EXTEND_THRESHOLD_PX = 600

function formatFlowDate(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
}

function FlowDay({ date, items, todayMinutes, isToday }: {
  date: string
  items: CalendarItem[]
  todayMinutes: number | null
  isToday: boolean
}) {
  const { activeDragId, divisionsForDate, onAddItemToDivision, onFocusItem } = useItemCallbacks()
  const divisions = divisionsForDate(date)

  const { isOver: anytimeIsOver, setNodeRef: anytimeRef } = useDroppable({
    id: `division-anytime@${date}`,
    data: { type: 'division', division: null },
  })

  // Items with no division — or a stale division id — fall into the Anytime band (same
  // rule as the day view).
  const knownDivisionIds = new Set(divisions.map(d => d.id))
  const unplacedItems = items.filter(i => !i.division || !knownDivisionIds.has(i.division))

  const dayLabel = isToday ? 'Today' : date === addDaysISO(todayISO(), 1) ? 'Tomorrow' : null

  return (
    <section data-flowdate={date}>
      {/* Day header — sticky within the scroll container so the current day stays labeled */}
      <div className="sticky top-0 z-20 flex items-baseline gap-2 px-3 py-1.5 bg-white border-b border-slate-200 shadow-sm">
        <span className={`text-sm font-semibold ${isToday ? 'text-indigo-600' : 'text-slate-700'}`}>
          {dayLabel ?? formatFlowDate(date)}
        </span>
        {dayLabel && <span className="text-xs text-slate-400">{formatFlowDate(date)}</span>}
      </div>

      {/* Anytime band — hidden until it holds an item or a drag needs it as a target */}
      {(unplacedItems.length > 0 || activeDragId) && (
        <div ref={anytimeRef} className={`border-b border-slate-200/60 transition-colors ${anytimeIsOver ? 'bg-indigo-50/30' : ''}`}>
          <div className="flex items-center gap-2 px-3 pt-1 pb-0.5 select-none">
            <span className="text-xs font-bold tracking-widest uppercase text-slate-400 opacity-50">
              Anytime
            </span>
            <div className="flex-1 h-px opacity-20 bg-slate-400" />
          </div>
          {unplacedItems.length > 0 && (
            <SortableContext items={unplacedItems.map(i => i.id)} strategy={verticalListSortingStrategy}>
              {unplacedItems.map((item, i) => (
                <CalendarItemComponent
                  key={item.id}
                  item={item}
                  containerId={`anytime@${date}`}
                  elderState={i > 0 ? unplacedItems[i - 1].state : null}
                />
              ))}
            </SortableContext>
          )}
          {unplacedItems.length === 0 && activeDragId && (
            <div className={`mx-4 my-1 h-5 rounded border border-dashed transition-colors ${anytimeIsOver ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 opacity-50'}`} />
          )}
          {!activeDragId && (
            <AddItemRow onAdd={() => { const id = onAddItemToDivision(null); onFocusItem(id) }} />
          )}
        </div>
      )}

      {divisions.map(div => (
        <DivisionComp
          key={div.id}
          config={div}
          items={items.filter(i => i.division === div.id)}
          todayMinutes={todayMinutes}
          date={date}
        />
      ))}
    </section>
  )
}

export default function FlowView({ days, dayStartHour, onNavigateToDate, onRefresh, refreshing, scrollTopSignal }: Props) {
  const { activeDragId } = useItemCallbacks()

  const [nowMinutes, setNowMinutes] = useState(() => logicalNowMinutes(dayStartHour))
  useEffect(() => {
    setNowMinutes(logicalNowMinutes(dayStartHour))
    const id = setInterval(() => setNowMinutes(logicalNowMinutes(dayStartHour)), 60_000)
    return () => clearInterval(id)
  }, [dayStartHour])

  const today = todayISO(dayStartHour)
  const [numDays, setNumDays] = useState(INITIAL_DAYS)
  // One extension per render pass — several scroll events can fire before React re-renders,
  // and each functional +EXTEND_BY would compound into a runaway horizon.
  const extendingRef = useRef(false)
  useEffect(() => { extendingRef.current = false }, [numDays])

  const containerRef = useRef<HTMLDivElement>(null)
  const pull = usePullToRefresh(containerRef, onRefresh, activeDragId !== null)

  useEffect(() => {
    if (scrollTopSignal) containerRef.current?.scrollTo({ top: 0, behavior: 'instant' })
  }, [scrollTopSignal])

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    if (!extendingRef.current && el.scrollHeight - el.scrollTop - el.clientHeight < EXTEND_THRESHOLD_PX) {
      extendingRef.current = true
      setNumDays(n => n + EXTEND_BY)
    }
  }

  const dates = Array.from({ length: numDays }, (_, i) => addDaysISO(today, i))

  return (
    <div ref={containerRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
      {(pull > 0 || refreshing) && (
        <div
          className="flex items-center justify-center overflow-hidden text-slate-400 text-xs select-none"
          style={{ height: refreshing ? 44 : pull }}
        >
          {refreshing ? (
            <div className="w-5 h-5 rounded-full border-2 border-slate-300 border-t-slate-500 animate-spin" />
          ) : (
            <span>{pull >= PULL_TRIGGER ? 'Release to refresh' : 'Pull to refresh'}</span>
          )}
        </div>
      )}
      {dates.map(date => (
        <div
          key={date}
          onPointerDownCapture={() => onNavigateToDate(date)}
          onFocusCapture={() => onNavigateToDate(date)}
        >
          <FlowDay
            date={date}
            items={days[date]?.items ?? []}
            todayMinutes={date === today ? nowMinutes : null}
            isToday={date === today}
          />
        </div>
      ))}
    </div>
  )
}
