import type { DraggableSyntheticListeners, DraggableAttributes } from '@dnd-kit/core'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import CalendarItemComponent from './CalendarItem'
import SplitDropZone from './SplitDropZone'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { timeToMinutes, formatTime, minutesToTime, PAST_STRIPES, divisionForTime } from '../utils'
import { LINE_WIDTH } from './DurationLine'

interface Props {
  item: CalendarItem       // must have type === 'block'
  listeners?: DraggableSyntheticListeners
  attributes?: DraggableAttributes
  todayMinutes: number | null
}

export default function BlockItem({ item, listeners, attributes, todayMinutes }: Props) {
  const { activeDragId, overContainerId, overItemId } = useItemCallbacks()
  const isDragActive = activeDragId !== null
  const isActiveContainer = overContainerId === item.id

  const color = item.blockColor ?? '#94a3b8'
  const bgClass = item.blockBgClass ?? 'bg-white'

  const blockStart = item.startTime ? timeToMinutes(item.startTime) : null
  const blockEnd = item.endTime ? timeToMinutes(item.endTime) : null
  const isCurrent = todayMinutes !== null && blockStart !== null && blockEnd !== null
    && todayMinutes >= blockStart && todayMinutes < blockEnd
  const isPast = todayMinutes !== null && blockEnd !== null && blockEnd <= todayMinutes

  const nowStr = isCurrent && todayMinutes !== null
    ? formatTime(minutesToTime(todayMinutes))
    : null

  const hasDivisionConflict = item.divisionOverride !== undefined
    && blockStart !== null
    && divisionForTime(blockStart) !== item.divisionOverride

  // Block body droppable — catches drops on empty space inside block
  const { isOver: isBlockOver, setNodeRef: setBlockRef } = useDroppable({
    id: `block-${item.id}`,
    data: { type: 'block', blockId: item.id },
  })

  if (item.children.length === 0 && !isDragActive) return null

  const accentColor = isPast ? '#cbd5e1' : color
  const textColor = isPast ? '#94a3b8' : color

  return (
    <div
      ref={setBlockRef}
      className={`${bgClass} relative`}
      style={{
        outline: isBlockOver ? `2px dashed ${color}60` : undefined,
        outlineOffset: -2,
      }}
      data-blockid={item.id}
    >
      {isPast && (
        <div className="absolute inset-0 pointer-events-none" style={PAST_STRIPES} />
      )}

      {/* Vertical line spanning full block (header + children) — replaces square bullet */}
      <div
        className="absolute rounded-sm pointer-events-none"
        style={{
          left: 56,
          top: 6,
          bottom: 6,
          width: LINE_WIDTH,
          backgroundColor: accentColor,
        }}
      />

      {/* Block header */}
      <div className="flex min-w-0">
        {/* Time label — same column as task time labels */}
        <div
          className="flex-shrink-0 w-14 pt-1.5 pr-2 text-right text-xs tabular-nums leading-5 select-none"
          style={{ color: hasDivisionConflict ? '#ef4444' : '#94a3b8' }}
          title={hasDivisionConflict ? 'Block start time is outside this division' : undefined}
        >
          {hasDivisionConflict && '⚠ '}{item.startTime ? formatTime(item.startTime) : ''}
        </div>

        {/* Drag handle + block title (paddingLeft clears the vertical line) */}
        <div
          {...listeners}
          {...attributes}
          className="flex flex-1 items-start min-w-0 pr-3 py-1.5 cursor-grab active:cursor-grabbing"
          style={{ paddingLeft: LINE_WIDTH + 8 }}
        >
          {/* Title + time range + now indicator */}
          <div className="flex-1 min-w-0 flex items-baseline gap-2 flex-wrap">
            <span
              className="text-sm font-semibold leading-5 select-none"
              style={{ color: textColor }}
            >
              {item.text}
            </span>
            {item.endTime && (
              <span className="text-xs tabular-nums text-slate-400 font-normal">
                {`– ${formatTime(item.endTime)}`}
              </span>
            )}
            {nowStr && (
              <span className="text-xs tabular-nums font-bold text-red-400">{nowStr}</span>
            )}
          </div>
        </div>
      </div>

      {/* Start-of-block slot: shown when in this block but not over any specific child */}
      {isActiveContainer && !overItemId && item.startTime && (
        <SplitDropZone
          slotId={`slot-${item.id}-start`}
          slotData={{ type: 'slot', time: item.startTime, blockId: item.id }}
        />
      )}

      {/* Children — depth=1 indents their bullet/text area; time label stays in fixed column */}
      <div>
        <SortableContext items={item.children.map(c => c.id)} strategy={verticalListSortingStrategy}>
          {item.children.map((child, idx) => {
            const childMin = child.scheduledTime ? timeToMinutes(child.scheduledTime) : null
            const hasConflict = childMin !== null && blockStart !== null && blockEnd !== null
              && (childMin < blockStart || childMin >= blockEnd)
            return (
            <div key={child.id}>
              <CalendarItemComponent
                item={child}
                containerColor={color}
                parentId={item.id}
                depth={1}
                timeLabel={child.scheduledTime ? formatTime(child.scheduledTime) : undefined}
                hasConflict={hasConflict}
              />
              {overItemId === child.id && (
                <SplitDropZone
                  slotId={`slot-${item.id}-after-${idx}`}
                  slotData={{ type: 'slot', time: child.scheduledTime ?? item.startTime ?? '00:00', blockId: item.id }}
                  nestItemId={child.id}
                />
              )}
            </div>
            )
          })}
        </SortableContext>
      </div>

      <div className="h-1.5" />
    </div>
  )
}
