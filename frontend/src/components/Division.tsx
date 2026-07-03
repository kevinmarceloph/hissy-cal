import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import { PAST_STRIPES, formatTime, minutesToTime, divisionBg, type DivisionConfig } from '../utils'
import CalendarItemComponent from './CalendarItem'
import AddItemRow from './AddItemRow'
import DivisionTimeField from './DivisionTimeField'
import { useItemCallbacks } from '../context/ItemCallbacks'

interface Props {
  config: DivisionConfig
  items: CalendarItem[]
  todayMinutes: number | null
  // Flow view (Phase 18): the band's day. Namespaces the droppable/container ids per day
  // ("<id>@<date>") so the same division on stacked days stays a distinct drop target.
  date?: string
}

export default function Division({ config, items, todayMinutes, date }: Props) {
  const { activeDragId, onAddItemToDivision, onFocusItem, onSetDivisionWindow } = useItemCallbacks()
  const isDragActive = activeDragId !== null
  const containerId = date ? `${config.id}@${date}` : config.id

  const { isOver, setNodeRef } = useDroppable({
    id: `division-${containerId}`,
    data: { type: 'division', division: config.id },
  })

  const isCurrentDivision = todayMinutes !== null
    && todayMinutes >= config.startMinutes && todayMinutes < config.endMinutes
  const isPastDivision = todayMinutes !== null && config.endMinutes <= todayMinutes

  function handleAddClick() {
    const newId = onAddItemToDivision(config.id)
    onFocusItem(newId)
  }

  return (
    <div
      ref={setNodeRef}
      data-divid={config.id}
      className={`border-b border-slate-200/60 relative transition-colors ${isPastDivision ? 'past-division' : ''}`}
      style={{ backgroundColor: isOver ? 'rgba(99,102,241,0.12)' : divisionBg(config.color) }}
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
        {isCurrentDivision && todayMinutes !== null && (
          <span className="text-xs tabular-nums font-bold text-red-400 flex-shrink-0">
            {formatTime(minutesToTime(todayMinutes % 1440))}
          </span>
        )}
        <DivisionTimeField
          startMinutes={config.startMinutes}
          endMinutes={config.endMinutes}
          onCommit={(start, end) => onSetDivisionWindow(config.id, start, end)}
        />
      </div>

      {items.length > 0 && (
        <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          {items.map((item, i) => (
            <div key={item.id}>
              <CalendarItemComponent
                item={item}
                containerId={containerId}
                todayMinutes={todayMinutes}
                elderState={i > 0 ? items[i - 1].state : null}
              />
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
