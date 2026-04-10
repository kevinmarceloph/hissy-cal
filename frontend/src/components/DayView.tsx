import { useRef, useState, useEffect } from 'react'
import type { CalendarItem, Division as DivisionType } from '../types'
import { timeToMinutes, divisionForTime, DIVISION_RANGES } from '../utils'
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

  // Assign block items to divisions by startTime / divisionOverride
  const blocksByDivision: Record<DivisionType, CalendarItem[]> = { MN: [], AM: [], NN: [], PM: [], EM: [] }
  for (const item of dayItems) {
    if (item.type !== 'block' || !item.startTime) continue
    const div = item.divisionOverride ?? divisionForTime(timeToMinutes(item.startTime))
    blocksByDivision[div].push(item)
  }

  // Loose tasks/notes: non-block, no scheduledTime, placed via division field
  function looseItemsForDivision(divId: DivisionType): CalendarItem[] {
    return dayItems.filter(i => i.type !== 'block' && !i.scheduledTime && i.division === divId)
  }

  // Unplaced tasks/notes: no division assigned — day-scoped but not yet categorized
  const unplacedItems = dayItems.filter(i => i.type !== 'block' && !i.division)

  return (
    <div ref={containerRef} className="flex-1 overflow-y-auto">
      {DIVISION_RANGES.map(([divId]) => (
        <DivisionComp
          key={divId}
          id={divId}
          looseItems={looseItemsForDivision(divId)}
          todayMinutes={todayMinutes}
        >
          {blocksByDivision[divId].map(block => (
            <CalendarItemComponent
              key={block.id}
              item={block}
              todayMinutes={todayMinutes}
            />
          ))}
        </DivisionComp>
      ))}

      {unplacedItems.length > 0 && (
        <div className="border-t border-slate-200/60">
          <div className="flex items-center gap-2 px-3 pt-1 pb-0.5 select-none">
            <span className="text-xs font-bold tracking-widest uppercase text-slate-400 opacity-50">
              Anytime
            </span>
            <div className="flex-1 h-px opacity-20 bg-slate-400" />
          </div>
          {unplacedItems.map(item => (
            <CalendarItemComponent key={item.id} item={item} />
          ))}
        </div>
      )}

      {/* Bottom spacer so the last item can be scrolled to the top of the viewport */}
      <div className="h-screen" />
    </div>
  )
}
