import { useDroppable } from '@dnd-kit/core'
import type { CalendarItem } from '../types'
import type { DivisionConfig } from '../utils'
import CalendarItemComponent from './CalendarItem'
import { useItemCallbacks } from '../context/ItemCallbacks'

interface Props {
  config: DivisionConfig
  looseItems: CalendarItem[]
  todayMinutes: number | null
}

export default function Division({ config, looseItems, todayMinutes }: Props) {
  const { activeDragId } = useItemCallbacks()
  const isDragActive = activeDragId !== null

  const { isOver, setNodeRef } = useDroppable({
    id: `division-${config.id}`,
    data: { type: 'division', division: config.id },
  })

  return (
    <div
      ref={setNodeRef}
      className={`${config.bg} border-b border-slate-200/60 relative transition-colors ${isOver ? 'bg-indigo-50/30' : ''}`}
    >
      <div className="flex items-center gap-2 px-3 pt-1 pb-0.5 select-none">
        <span
          className="text-xs font-bold tracking-widest uppercase opacity-50"
          style={{ color: config.color }}
        >
          {config.name}
        </span>
        <div className="flex-1 h-px opacity-20" style={{ backgroundColor: config.color }} />
      </div>

      {looseItems.length > 0 && (
        <div>
          {looseItems.map(item => (
            <CalendarItemComponent
              key={item.id}
              item={item}
              todayMinutes={todayMinutes}
            />
          ))}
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
