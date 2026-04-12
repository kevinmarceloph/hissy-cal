import { useRef, useState, useEffect } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import { timeToMinutes, DIVISIONS } from '../utils'
import type { DivisionConfig } from '../utils'
import CalendarItemComponent from './CalendarItem'
import DivisionComp from './Division'
import { useItemCallbacks } from '../context/ItemCallbacks'


interface Props {
  dayItems: CalendarItem[]
  isToday: boolean
  isPastDay?: boolean
}

export default function DayView({ dayItems, isToday, isPastDay }: Props) {
  const { activeDragId } = useItemCallbacks()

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

  const todayMinutes = isToday ? nowMinutes : isPastDay ? 1440 : null

  // Current block id for scroll-to-now
  const currentBlockId = isToday
    ? dayItems.find(item =>
        item.type === 'block' && item.startTime && item.endTime &&
        nowMinutes >= timeToMinutes(item.startTime) &&
        nowMinutes < timeToMinutes(item.endTime)
      )?.id
    : undefined

  const containerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!isToday || !currentBlockId) return
    requestAnimationFrame(() => {
      const el = containerRef.current?.querySelector(`[data-blockid="${currentBlockId}"]`)
      el?.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function itemsForDivision(divId: string): CalendarItem[] {
    return dayItems.filter(i => i.division === divId)
  }

  const unplacedItems = dayItems.filter(i => !i.division)

  return (
    <div ref={containerRef} className="flex-1 overflow-y-auto">
      {DIVISIONS.map((div: DivisionConfig) => (
        <DivisionComp
          key={div.id}
          config={div}
          items={itemsForDivision(div.id)}
          todayMinutes={todayMinutes}
        />
      ))}

      {unplacedItems.length > 0 && (
        <div className="border-t border-slate-200/60">
          <div className="flex items-center gap-2 px-3 pt-1 pb-0.5 select-none">
            <span className="text-xs font-bold tracking-widest uppercase text-slate-400 opacity-50">
              Anytime
            </span>
            <div className="flex-1 h-px opacity-20 bg-slate-400" />
          </div>
          <SortableContext items={unplacedItems.map(i => i.id)} strategy={verticalListSortingStrategy}>
            {unplacedItems.map(item => (
              <CalendarItemComponent key={item.id} item={item} containerId="anytime" />
            ))}
          </SortableContext>
        </div>
      )}

      {/* Bottom spacer so the last item can be scrolled to the top of the viewport */}
      <div className="h-screen" />
    </div>
  )
}
