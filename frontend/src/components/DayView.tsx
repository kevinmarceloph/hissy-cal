import { useRef, useState, useEffect } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import { timeToMinutes } from '../utils'
import type { DivisionConfig } from '../utils'
import CalendarItemComponent from './CalendarItem'
import DivisionComp from './Division'
import AddItemRow from './AddItemRow'
import { useItemCallbacks } from '../context/ItemCallbacks'


interface Props {
  dayItems: CalendarItem[]
  divisions: DivisionConfig[]
  dayStartHour: number
  isToday: boolean
  isPastDay?: boolean
}

export default function DayView({ dayItems, divisions, dayStartHour, isToday, isPastDay }: Props) {
  const { activeDragId, onAddItemToDivision, onFocusItem } = useItemCallbacks()

  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date()
    return d.getHours() * 60 + d.getMinutes()
  })
  useEffect(() => {
    if (!isToday) return
    const id = setInterval(() => {
      const d = new Date()
      setNowMinutes(d.getHours() * 60 + d.getMinutes())
    }, 60_000)
    return () => clearInterval(id)
  }, [isToday])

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
      {divisions.map((div: DivisionConfig) => (
        <DivisionComp
          key={div.id}
          config={div}
          items={itemsForDivision(div.id)}
          todayMinutes={todayMinutes}
        />
      ))}

      <div ref={anytimeRef} className={`border-t border-slate-200/60 transition-colors ${anytimeIsOver ? 'bg-indigo-50/30' : ''}`}>
        <div className="flex items-center gap-2 px-3 pt-1 pb-0.5 select-none">
          <span className="text-xs font-bold tracking-widest uppercase text-slate-400 opacity-50">
            Anytime
          </span>
          <div className="flex-1 h-px opacity-20 bg-slate-400" />
        </div>
        {unplacedItems.length > 0 && (
          <SortableContext items={unplacedItems.map(i => i.id)} strategy={verticalListSortingStrategy}>
            {unplacedItems.map(item => (
              <CalendarItemComponent key={item.id} item={item} containerId="anytime" />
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

      {/* Bottom spacer so the last item can be scrolled to the top of the viewport */}
      <div className="h-screen" />
    </div>
  )
}
