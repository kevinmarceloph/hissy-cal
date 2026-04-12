import { useRef, useEffect } from 'react'
import type { DraggableSyntheticListeners, DraggableAttributes } from '@dnd-kit/core'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import CalendarItemComponent from './CalendarItem'
import SplitDropZone from './SplitDropZone'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { timeToMinutes, formatTime, minutesToTime, PAST_STRIPES, divisionForTime, stripPrefix } from '../utils'
import { LINE_WIDTH, BULLET_SIZE } from './DurationLine'

interface Props {
  item: CalendarItem       // must have type === 'block'
  listeners?: DraggableSyntheticListeners
  attributes?: DraggableAttributes
  todayMinutes: number | null
}

export default function BlockItem({ item, listeners, attributes, todayMinutes }: Props) {
  const {
    activeDragId, overContainerId, overItemId,
    focusedItemId, focusedItemIdRef, onFocusItem, onEdit, onConvertType, onCreateAfter, onDeleteItem,
    onToggleDone, onIndentItem, onDedentItem, onMoveItemSibling,
    flatDayOrder,
  } = useItemCallbacks()

  const isEditing = focusedItemId === item.id
  const isDone = item.state === 'done'
  const inputRef = useRef<HTMLInputElement>(null)
  const isMovingRef = useRef(false)
  useEffect(() => { isMovingRef.current = false })

  useEffect(() => {
    if (isEditing) inputRef.current?.focus()
  }, [isEditing])

  const isDragActive = activeDragId !== null
  const isActiveContainer = overContainerId === item.id

  const color = item.blockColor ?? '#94a3b8'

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

  const { isOver: isBlockOver, setNodeRef: setBlockRef } = useDroppable({
    id: `block-${item.id}`,
    data: { type: 'block', blockId: item.id },
  })

  // Only hide calendar blocks (with startTime) when empty — timeless blocks always show
  if (item.children.length === 0 && !isDragActive && item.startTime) return null

  const accentColor = (isPast || isDone) ? '#cbd5e1' : color
  const textColor = (isPast || isDone) ? '#94a3b8' : color

  function saveCurrentEdit() {
    const raw = inputRef.current?.value.trim() ?? ''
    const { stripped, newType } = stripPrefix(raw)
    if (stripped && stripped !== item.text) onEdit(item.id, stripped)
    if (newType && newType !== item.type) onConvertType(item.id, newType)
  }

  function commitEdit() {
    saveCurrentEdit()
    if (focusedItemIdRef.current === item.id && !isMovingRef.current) onFocusItem(null)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // Cmd+Enter — toggle done
    if (e.key === 'Enter' && e.metaKey) {
      e.preventDefault()
      onToggleDone(item.id)
      return
    }

    // Tab — indent / dedent
    if (e.key === 'Tab') {
      e.preventDefault()
      commitEdit()
      if (e.shiftKey) onDedentItem(item.id)
      else onIndentItem(item.id)
      onFocusItem(item.id)
      return
    }

    // Cmd+Delete / Cmd+Backspace — delete block, focus item above
    if ((e.key === 'Delete' || e.key === 'Backspace') && e.metaKey) {
      e.preventDefault()
      const idx = flatDayOrder.indexOf(item.id)
      const prevId = idx > 0 ? flatDayOrder[idx - 1] : null
      onDeleteItem(item.id)
      onFocusItem(prevId)
      return
    }

    // Enter — create a new task as the last child of this block (first if empty)
    if (e.key === 'Enter') {
      e.preventDefault()
      saveCurrentEdit()
      const lastChild = item.children[item.children.length - 1]
      // afterId === item.id signals "prepend / first child" to createItem
      const newId = onCreateAfter(lastChild?.id ?? item.id, item.id, '')
      onFocusItem(newId)
      return
    }

    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.metaKey && e.shiftKey) {
      e.preventDefault()
      isMovingRef.current = true
      onMoveItemSibling(item.id, e.key === 'ArrowUp' ? 'up' : 'down')
      onFocusItem(item.id)
      return
    }

    if (e.key === 'Escape') {
      e.preventDefault()
      commitEdit()
      return
    }

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      commitEdit()
      const idx = flatDayOrder.indexOf(item.id)
      if (idx === -1) return
      const next = e.key === 'ArrowUp' ? idx - 1 : idx + 1
      if (next >= 0 && next < flatDayOrder.length) onFocusItem(flatDayOrder[next])
      return
    }
  }

  return (
    <div
      ref={setBlockRef}
      className="relative"
      style={{
        backgroundColor: `${isDone ? '#94a3b8' : color}18`,
        outline: isBlockOver ? `2px dashed ${color}60` : undefined,
        outlineOffset: -2,
      }}
      data-blockid={item.id}
    >
      {isPast && (
        <div className="absolute inset-0 pointer-events-none" style={PAST_STRIPES} />
      )}

      {/* Vertical line at bullet x position, spanning full block height */}
      <div
        className="absolute rounded-sm pointer-events-none"
        style={{
          left: 56 + Math.floor(BULLET_SIZE / 2) - Math.floor(LINE_WIDTH / 2),
          top: 6,
          bottom: 6,
          width: LINE_WIDTH,
          backgroundColor: accentColor,
        }}
      />

      {/* Block header — layout mirrors ItemRow so text aligns with tasks */}
      <div className="flex min-w-0">
        {/* Time label */}
        <div
          className="flex-shrink-0 w-14 pt-1.5 pr-2 text-right text-xs tabular-nums leading-5 select-none"
          style={{ color: hasDivisionConflict ? '#ef4444' : '#94a3b8' }}
          title={hasDivisionConflict ? 'Block start time is outside this division' : undefined}
        >
          {hasDivisionConflict && '⚠ '}{item.startTime ? formatTime(item.startTime) : ''}
        </div>

        {/* Drag handle */}
        <div
          {...listeners}
          {...attributes}
          className="flex flex-1 items-start gap-2 min-w-0 pr-3 py-1.5 cursor-grab active:cursor-grabbing"
        >
          {/* Spacer — same width as bullet so text aligns with task text */}
          <div className="flex-shrink-0" style={{ width: BULLET_SIZE, height: 20 }} />

          {/* Title + time range + now indicator */}
          <div className="flex flex-1 items-baseline gap-2 min-w-0 flex-wrap">
            <div
              className="flex-1 min-w-0 min-h-5 cursor-text"
              onPointerDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); onFocusItem(item.id) }}
            >
              {isEditing ? (
                <input
                  ref={inputRef}
                  defaultValue={item.text}
                  onBlur={commitEdit}
                  onKeyDown={handleKeyDown}
                  onChange={e => {
                    const { stripped, newType } = stripPrefix(e.target.value)
                    if (newType !== null) {
                      if (newType !== item.type) onConvertType(item.id, newType)
                      e.target.value = stripped
                    }
                  }}
                  onPointerDown={e => e.stopPropagation()}
                  className="w-full text-xs font-bold tracking-wider uppercase bg-transparent border-b outline-none leading-5"
                  style={{ color: textColor, borderBottomColor: `${textColor}60` }}
                />
              ) : (
                <span
                  className="text-xs font-bold tracking-wider uppercase leading-5 select-none"
                  style={{ color: textColor }}
                >
                  {item.text}
                </span>
              )}
            </div>
            {item.endTime && (
              <span className="text-xs tabular-nums text-slate-400 font-normal flex-shrink-0">
                {`– ${formatTime(item.endTime)}`}
              </span>
            )}
            {nowStr && (
              <span className="text-xs tabular-nums font-bold text-red-400 flex-shrink-0">{nowStr}</span>
            )}
          </div>
        </div>
      </div>

      {/* Start-of-block slot: shown when dragging over empty area inside block */}
      {isActiveContainer && !overItemId && item.startTime && (
        <SplitDropZone
          slotId={`slot-${item.id}-start`}
          slotData={{ type: 'slot', time: item.startTime, blockId: item.id }}
        />
      )}

      {/* Children */}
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
