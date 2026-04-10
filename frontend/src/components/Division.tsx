import { useDroppable } from '@dnd-kit/core'
import type { Division as DivisionType, CalendarItem } from '../types'
import CalendarItemComponent from './CalendarItem'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { PAST_STRIPES, timeToMinutes, divisionForTime } from '../utils'

const DIVISION_CONFIG: Record<DivisionType, { label: string; color: string; bg: string; endMin: number }> = {
  MN: { label: 'MN', color: '#64748b', bg: 'bg-slate-50',   endMin: 330  },
  AM: { label: 'AM', color: '#059669', bg: 'bg-emerald-50', endMin: 720  },
  NN: { label: 'NN', color: '#d97706', bg: 'bg-amber-50',   endMin: 780  },
  PM: { label: 'PM', color: '#2563eb', bg: 'bg-blue-50',    endMin: 1080 },
  EM: { label: 'EM', color: '#7c3aed', bg: 'bg-violet-50',  endMin: 1440 },
}

interface Props {
  id: DivisionType
  children: React.ReactNode
  looseItems: CalendarItem[]
  todayMinutes: number | null
}

export default function Division({ id, children, looseItems, todayMinutes }: Props) {
  const { activeDragId } = useItemCallbacks()
  const isDragActive = activeDragId !== null

  const { isOver, setNodeRef } = useDroppable({
    id: `division-${id}`,
    data: { type: 'division', division: id },
  })

  const config = DIVISION_CONFIG[id]
  const isPast = todayMinutes !== null && config.endMin <= todayMinutes

  return (
    <div
      ref={setNodeRef}
      className={`${config.bg} border-b border-slate-200/60 relative transition-colors ${isOver ? 'bg-indigo-50/30' : ''}`}
    >
      {isPast && (
        <div className="absolute inset-0 pointer-events-none" style={PAST_STRIPES} />
      )}

      <div className="flex items-center gap-2 px-3 pt-1 pb-0.5 select-none">
        <span
          className="text-xs font-bold tracking-widest uppercase"
          style={{ color: config.color, opacity: isPast ? 0.4 : 0.5 }}
        >
          {config.label}
        </span>
        <div className="flex-1 h-px opacity-20" style={{ backgroundColor: config.color }} />
      </div>

      {/* Block items — indented */}
      <div className="ml-3">
        {children}
      </div>

      {/* Division-level loose tasks */}
      {looseItems.length > 0 && (
        <div>
          {looseItems.map(item => {
            const itemMin = item.scheduledTime ? timeToMinutes(item.scheduledTime) : null
            const hasConflict = itemMin !== null && divisionForTime(itemMin) !== id
            return (
              <CalendarItemComponent
                key={item.id}
                item={item}
                hasConflict={hasConflict}
              />
            )
          })}
        </div>
      )}

      {looseItems.length === 0 && (
        isDragActive
          ? <div className={`mx-4 my-1 h-5 rounded border border-dashed transition-colors ${isOver ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 opacity-50'}`} />
          : <div className="h-3" />
      )}
    </div>
  )
}
