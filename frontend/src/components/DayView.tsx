import { useRef, useState, useEffect } from 'react'
import type { CalendarItem, Division as DivisionType } from '../types'
import { timeToMinutes } from '../utils'
import CalendarItemComponent from './CalendarItem'
import DivisionComp from './Division'
import { useItemCallbacks } from '../context/ItemCallbacks'

const DIVISION_RANGES: { id: DivisionType; startMin: number; endMin: number }[] = [
  { id: 'MN', startMin: 0,    endMin: 330  }, // 00:00 – 05:30
  { id: 'AM', startMin: 330,  endMin: 720  }, // 05:30 – 12:00
  { id: 'NN', startMin: 720,  endMin: 780  }, // 12:00 – 13:00
  { id: 'PM', startMin: 780,  endMin: 1080 }, // 13:00 – 18:00
  { id: 'EM', startMin: 1080, endMin: 1440 }, // 18:00 – 24:00
]

function divisionForTime(minutes: number): DivisionType {
  return DIVISION_RANGES.find(d => minutes >= d.startMin && minutes < d.endMin)?.id ?? 'EM'
}

interface Props {
  dayItems: CalendarItem[]
  isToday: boolean
}

export default function DayView({ dayItems, isToday }: Props) {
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

  const todayMinutes = isToday ? nowMinutes : null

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

  // Loose tasks: type=task, no scheduledTime, placed via division field
  function looseItemsForDivision(divId: DivisionType): CalendarItem[] {
    return dayItems.filter(i => i.type === 'task' && !i.scheduledTime && i.division === divId)
  }

  function divisionHasContent(divId: DivisionType): boolean {
    return blocksByDivision[divId].length > 0 || looseItemsForDivision(divId).length > 0
  }

  return (
    <div ref={containerRef} className="flex-1 overflow-y-auto">
      {DIVISION_RANGES.map(({ id: divId }) => (
        <DivisionComp
          key={divId}
          id={divId}
          looseItems={looseItemsForDivision(divId)}
          hasContent={divisionHasContent(divId)}
          todayMinutes={todayMinutes}
        >
          {blocksByDivision[divId].map(block => (
            <CalendarItemComponent
              key={block.id}
              item={block}
              showDurationLine={false}
              todayMinutes={todayMinutes}
            />
          ))}
        </DivisionComp>
      ))}
      {/* Bottom spacer so the last item can be scrolled to the top of the viewport */}
      <div className="h-screen" />
    </div>
  )
}
