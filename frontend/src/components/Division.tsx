import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import { PAST_STRIPES, timeToMinutes, type DivisionConfig } from '../utils'
import { TIME_COL_WIDTH } from './DurationLine'
import CalendarItemComponent from './CalendarItem'
import AddItemRow from './AddItemRow'
import { useItemCallbacks } from '../context/ItemCallbacks'

interface Props {
  config: DivisionConfig
  items: CalendarItem[]
  todayMinutes: number | null
}

export default function Division({ config, items, todayMinutes }: Props) {
  const { activeDragId, onAddItemToDivision, onFocusItem } = useItemCallbacks()
  const isDragActive = activeDragId !== null

  const { isOver, setNodeRef } = useDroppable({
    id: `division-${config.id}`,
    data: { type: 'division', division: config.id },
  })

  const isCurrentDivision = todayMinutes !== null
    && todayMinutes >= config.startMinutes && todayMinutes < config.endMinutes
  const isPastDivision = todayMinutes !== null && config.endMinutes <= todayMinutes

  // Index after which to insert the now-line (0 = before all items)
  const nowLineAfterIndex = isCurrentDivision
    ? items.reduce((idx, item, i) =>
        item.startTime && timeToMinutes(item.startTime) <= todayMinutes! ? i + 1 : idx
      , 0)
    : -1

  function handleAddClick() {
    const newId = onAddItemToDivision(config.id)
    onFocusItem(newId)
  }

  return (
    <div
      ref={setNodeRef}
      className={`${config.bg} border-b border-slate-200/60 relative transition-colors ${isOver ? 'bg-indigo-50/30' : ''} ${isPastDivision ? 'past-division' : ''}`}
    >
      {isPastDivision && (
        <div className="past-stripes absolute inset-0 pointer-events-none" style={PAST_STRIPES} />
      )}

      <div className="flex items-center gap-2 px-3 pt-1 pb-0.5 select-none">
        <span
          className="division-label text-xs font-bold tracking-widest uppercase opacity-50"
          style={{ color: config.color }}
        >
          {config.name}
        </span>
        <div className="division-sep flex-1 h-px opacity-20" style={{ backgroundColor: config.color }} />
      </div>

      {/* Now-line at top of division (before any items) */}
      {nowLineAfterIndex === 0 && <NowLine timeColWidth={TIME_COL_WIDTH} />}

      {items.length > 0 && (
        <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          {items.map((item, i) => (
            <div key={item.id}>
              <CalendarItemComponent
                item={item}
                containerId={config.id}
                todayMinutes={todayMinutes}
              />
              {nowLineAfterIndex === i + 1 && <NowLine timeColWidth={TIME_COL_WIDTH} />}
            </div>
          ))}
        </SortableContext>
      )}

      {items.length === 0 && isDragActive && (
        <div className={`mx-4 my-1 h-5 rounded border border-dashed transition-colors ${isOver ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 opacity-50'}`} />
      )}

      {!isDragActive && (
        <AddItemRow onAdd={handleAddClick} color={config.color} />
      )}
    </div>
  )
}

function NowLine({ timeColWidth }: { timeColWidth: number }) {
  return (
    <div className="flex items-center pointer-events-none" style={{ paddingLeft: timeColWidth }}>
      <div className="w-1.5 h-1.5 rounded-full bg-red-400 flex-shrink-0 -mr-0.5" />
      <div className="flex-1 h-px bg-red-400 opacity-70" />
    </div>
  )
}
