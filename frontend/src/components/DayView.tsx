import { useRef, useState, useEffect } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import { timeToMinutes, logicalNowMinutes } from '../utils'
import type { DivisionConfig } from '../utils'
import CalendarItemComponent from './CalendarItem'
import DivisionComp from './Division'
import AddItemRow from './AddItemRow'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { usePullToRefresh, PULL_TRIGGER } from '../hooks/usePullToRefresh'


interface Props {
  dayItems: CalendarItem[]
  divisions: DivisionConfig[]
  dayStartHour: number
  isToday: boolean
  isPastDay?: boolean
  onRefresh?: () => void
  refreshing?: boolean
}

export default function DayView({ dayItems, divisions, dayStartHour, isToday, isPastDay, onRefresh, refreshing }: Props) {
  const { activeDragId, onAddItemToDivision, onFocusItem } = useItemCallbacks()

  // Logical-day minutes: past midnight but before the day-start hour this is in the
  // extended 1440–1800 range, so the now-zone lands in the Midnight/Graveyard bands.
  const [nowMinutes, setNowMinutes] = useState(() => logicalNowMinutes(dayStartHour))
  useEffect(() => {
    if (!isToday) return
    setNowMinutes(logicalNowMinutes(dayStartHour))
    const id = setInterval(() => setNowMinutes(logicalNowMinutes(dayStartHour)), 60_000)
    return () => clearInterval(id)
  }, [isToday, dayStartHour])

  const todayMinutes = isToday ? nowMinutes : isPastDay ? 1800 : null

  const currentBlockId = isToday
    ? dayItems.find(item =>
        item.type === 'block' && item.startTime && item.endTime &&
        nowMinutes >= timeToMinutes(item.startTime) &&
        nowMinutes < timeToMinutes(item.endTime)
      )?.id
    : undefined

  const containerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    requestAnimationFrame(() => {
      // Prefer scrolling to today's current block; otherwise open at the day-start hour's division.
      if (isToday && currentBlockId) {
        const el = containerRef.current?.querySelector(`[data-blockid="${currentBlockId}"]`)
        el?.scrollIntoView({ block: 'start', behavior: 'instant' })
        return
      }
      const startMin = dayStartHour * 60
      const startDiv = divisions.find(d => startMin >= d.startMinutes && startMin < d.endMinutes) ?? divisions[0]
      if (!startDiv) return
      const el = containerRef.current?.querySelector(`[data-divid="${startDiv.id}"]`)
      el?.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const pull = usePullToRefresh(containerRef, onRefresh, activeDragId !== null)

  const { isOver: anytimeIsOver, setNodeRef: anytimeRef } = useDroppable({
    id: 'division-anytime',
    data: { type: 'division', division: null },
  })

  function itemsForDivision(divId: string): CalendarItem[] {
    return dayItems.filter(i => i.division === divId)
  }

  // Items with no division — or a division id that no longer exists (e.g. deleted
  // in settings, or stale from imported data) — fall into the Anytime band.
  const knownDivisionIds = new Set(divisions.map(d => d.id))
  const unplacedItems = dayItems.filter(i => !i.division || !knownDivisionIds.has(i.division))

  return (
    <div ref={containerRef} className="flex-1 overflow-y-auto">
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
      {/* Anytime leads the timeline, but stays hidden until it holds an item or a drag is
          in flight (a drop target is needed then). Up-from-the-first-item reveals it by
          creating an Anytime item (see App.onRevealAnytime). */}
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
                  containerId="anytime"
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

      {divisions.map((div: DivisionConfig) => (
        <DivisionComp
          key={div.id}
          config={div}
          items={itemsForDivision(div.id)}
          todayMinutes={todayMinutes}
        />
      ))}

      {/* Bottom spacer so the last item can be scrolled to the top of the viewport */}
      <div className="h-screen" />
    </div>
  )
}
