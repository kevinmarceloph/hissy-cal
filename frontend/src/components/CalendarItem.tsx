import { Fragment } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { CalendarItem as CalendarItemType, ItemState } from '../types'
import { BULLET_SIZE, LINE_WIDTH, MENU_COL_WIDTH, ICON_AREA_W, ITEM_GAP, DEPTH_INDENT } from './DurationLine'
import ItemRow from './ItemRow'
import AddItemRow from './AddItemRow'
import SplitDropZone from './SplitDropZone'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { timeToMinutes, isTerminalState } from '../utils'
interface Props {
  item: CalendarItemType
  containerColor?: string    // accent color inherited from parent block; default slate
  depth?: number
  parentId?: string          // set when this item is a sortable child (inside a block or task)
  containerId?: string       // for top-level items in a named container (e.g. 'holding')
  showTimeGutter?: boolean   // passed to ItemRow; false hides the w-14 time column
  todayMinutes?: number | null  // used for block past-dimming and the current-item band
  area?: 'day' | 'holding'  // propagated to children so nested holding items navigate correctly
  elderState?: ItemState | null  // previous visual sibling's state; null if first in its group (Phase 15 lock)
}

export default function CalendarItemComponent({
  item,
  containerColor,
  depth = 0,
  parentId,
  containerId,
  showTimeGutter,
  todayMinutes = null,
  area,
  elderState = null,
}: Props) {
  const itemArea: 'day' | 'holding' = area ?? (containerId === 'holding' ? 'holding' : 'day')
  const {
    activeDragId, overItemId, focusedItemId, onFocusItem, onCreateAfter,
    cursorItemId, onExitEdit,
    onToggleDone, onSetItemState, selectedItemIds, onToggleSelected,
  } = useItemCallbacks()
  const isEditing = focusedItemId === item.id
  const isCursor = cursorItemId === item.id
  const isBlock = item.type === 'block'

  const isSortable = !!parentId || !!containerId
  const effectiveParentId = parentId ?? containerId

  const draggable = useDraggable({
    id: item.id,
    data: { item },
    disabled: isSortable || isEditing,
  })
  const sortable = useSortable({
    id: item.id,
    data: { item, parentId: effectiveParentId },
    disabled: !isSortable || isEditing,
  })

  // Blocks are also a drop target ("drop into this block"). Phase 13 folds this
  // dedicated drop model into the generic nest mechanism.
  const { isOver: isBlockOver, setNodeRef: setBlockRef } = useDroppable({
    id: `block-${item.id}`,
    data: { type: 'block', blockId: item.id },
    disabled: !isBlock,
  })

  const { attributes, listeners, setNodeRef, transform, isDragging } = isSortable
    ? { ...sortable, transform: sortable.transform }
    : draggable
  const transition = isSortable ? sortable.transition : undefined

  // Drag-shell tint is the inherited color for every type; a block's row, accent
  // line, and children use its own blockColor instead.
  const lineColor = containerColor ?? '#94a3b8'
  const accent = isBlock ? (item.blockColor ?? '#94a3b8') : lineColor
  const isDone = item.state === 'done'
  const isDoing = item.state === 'doing'
  const isCancelled = item.state === 'cancelled'
  const hasExpandedChildren = item.expanded && item.children.length > 0
  const isBeingDragged = activeDragId === item.id
  const selectMode = selectedItemIds.size > 0
  const isSelected = selectedItemIds.has(item.id)

  // Block past-dimming: the whole block dims once its end time has passed.
  const blockEnd = item.endTime ? timeToMinutes(item.endTime) : null
  const isPast = isBlock && todayMinutes !== null && blockEnd !== null && blockEnd <= todayMinutes
  // Phase 15: a linked item shows a chain glyph and stays locked (greyed) until its elder
  // (previous visual sibling) is done/cancelled. Lock is purely derived from elderState.
  const showLink = !!item.linked && elderState != null
  const isLocked = showLink && !isTerminalState(elderState!)
  const accentColor = isSelected ? '#6366f1' : (isPast || isDone || isCancelled || isLocked) ? '#cbd5e1' : accent
  const toggleDoing = () => onSetItemState(item.id, isDoing ? 'todo' : 'doing')
  const toggleCancelled = () => onSetItemState(item.id, isCancelled ? 'todo' : 'cancelled')

  const style: React.CSSProperties = {
    transform: (isDragging && depth === 0) ? undefined : (isSortable ? CSS.Transform.toString(transform) : CSS.Translate.toString(transform)),
    transition,
    backgroundColor: (isDragging || isBeingDragged) ? `${lineColor}12` : undefined,
    borderRadius: (isDragging || isBeingDragged) ? 4 : undefined,
    outline: (isDragging || isBeingDragged) ? `1.5px solid ${lineColor}40` : undefined,
  }

  // Blocks ignore the gutter setting: the header keeps its menu column and time
  // cluster everywhere (including the Inbox), so the accent-line geometry holds.
  const effectiveShowTimeGutter = isBlock ? true : showTimeGutter

  // Bullet center x from the left edge of this component:
  // time col (or 0 if hidden) + depth indent + icon area + gap + half bullet
  const effectiveLeftColWidth = effectiveShowTimeGutter !== false ? MENU_COL_WIDTH : 0
  const bulletCenterX = effectiveLeftColWidth + depth * DEPTH_INDENT + ICON_AREA_W + ITEM_GAP + Math.floor(BULLET_SIZE / 2)

  const durationMinutes = item.startTime && item.endTime
    ? timeToMinutes(item.endTime) - timeToMinutes(item.startTime)
    : 0
  const isLongDuration = !isBlock && durationMinutes > 60

  const isCurrentItem = !isBlock && !isDone && !isCancelled && todayMinutes !== null && item.startTime && item.endTime
    ? timeToMinutes(item.startTime) <= todayMinutes && todayMinutes < timeToMinutes(item.endTime)
    : false

  function addChild() {
    const lastChild = item.children[item.children.length - 1]
    const newId = onCreateAfter(lastChild?.id ?? item.id, item.id, '', item.type)
    onFocusItem(newId)
  }

  return (
    <div ref={setNodeRef} style={style}>
      <div
        ref={isBlock ? setBlockRef : undefined}
        className="relative"
        data-blockid={isBlock ? item.id : undefined}
        style={isBlock
          ? {
              outline: isBlockOver ? `2px dashed ${accent}60` : isSelected ? '1.5px solid rgba(99,102,241,0.55)' : undefined,
              outlineOffset: -2,
            }
          : { minHeight: isLongDuration && !hasExpandedChildren ? 64 : undefined }}
      >

        {isBlock ? (
          /* Accent line — the block's bullet, spanning the full block height. The whole
             line is the click target (left: done, right: in-progress, middle: cancelled,
             select mode: select); it sits left of every descendant's bullet/icons, so it
             never overlaps them. */
          <button
            onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); if (selectMode) onToggleSelected(item.id); else onToggleDone(item.id) }}
            onContextMenu={e => { if (selectMode) return; e.preventDefault(); e.stopPropagation(); toggleDoing() }}
            onAuxClick={e => { if (e.button !== 1 || selectMode) return; e.preventDefault(); e.stopPropagation(); toggleCancelled() }}
            className="absolute z-10 flex justify-center cursor-pointer group/line"
            style={{ left: bulletCenterX - Math.floor(BULLET_SIZE / 2), top: 6, bottom: 6, width: BULLET_SIZE }}
            title={selectMode ? (isSelected ? 'Unselect' : 'Select') : isDoing ? 'In progress — right-click to clear' : isCancelled ? 'Cancelled — middle-click to clear' : 'Toggle done (right-click: in progress, middle-click: cancelled)'}
          >
            <span
              className="h-full rounded-sm transition-opacity group-hover/line:opacity-75"
              style={{ width: LINE_WIDTH, backgroundColor: accentColor }}
            />
            {isDoing && !isDone && (
              <span
                className="absolute rounded-full"
                style={{ top: 8, width: 5, height: 5, backgroundColor: 'white' }}
              />
            )}
            {isCancelled && (
              <svg className="absolute" style={{ top: 7 }} width="9" height="9" viewBox="0 0 8 8" fill="none">
                <path d="M1.5 1.5L6.5 6.5M6.5 1.5L1.5 6.5" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            )}
          </button>
        ) : isLongDuration ? (
          /* Duration line — thick for timed items, thin connector for children-only */
          <div
            className="absolute pointer-events-none rounded-full"
            style={{
              left: bulletCenterX - Math.floor(LINE_WIDTH / 2),
              top: 19,
              bottom: 4,
              width: LINE_WIDTH,
              backgroundColor: lineColor,
              opacity: (isDone || isCancelled) ? 0.25 : 0.5,
            }}
          />
        ) : hasExpandedChildren ? (
          <div
            className="absolute pointer-events-none"
            style={{
              left: bulletCenterX - 0.75,
              top: 19,
              bottom: 6,
              width: 1.5,
              backgroundColor: lineColor,
              opacity: 0.3,
            }}
          />
        ) : null}

        {/* Linked indicator (Phase 15): a connector between this bullet and the elder's bullet
            above it, with a small link glyph centered in the gap. Sits in the bullet column and
            reaches up across the row boundary (top:0 = the boundary between the two rows). */}
        {showLink && (
          <>
            <div
              className="absolute pointer-events-none rounded-full"
              style={{ left: bulletCenterX - 1, top: -16, height: 32, width: 2, backgroundColor: '#94a3b8' }}
            />
            <div
              className="absolute pointer-events-none flex items-center justify-center"
              style={{ left: bulletCenterX - 6, top: -6, width: 12, height: 12, borderRadius: '50%', backgroundColor: 'var(--bg-surface, #fff)', color: '#94a3b8' }}
              title="Linked to the item above"
            >
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 13a4 4 0 0 0 5.66 0l2.5-2.5a4 4 0 0 0-5.66-5.66l-1.3 1.3" />
                <path d="M15 11a4 4 0 0 0-5.66 0l-2.5 2.5a4 4 0 0 0 5.66 5.66l1.3-1.3" />
              </svg>
            </div>
          </>
        )}

        <ItemRow
          item={item}
          lineColor={accent}
          isDone={isDone}
          isPast={isPast}
          listeners={listeners}
          attributes={attributes}
          isEditing={isEditing}
          onEditingChange={(editing) => editing ? onFocusItem(item.id) : onExitEdit(item.id)}
          parentId={parentId}
          area={itemArea}
          depth={depth}
          showTimeGutter={effectiveShowTimeGutter}
          isCurrent={isCurrentItem}
          isCursor={isCursor}
          isLocked={isLocked}
        />

        {/* Children — sortable within their parent */}
        {item.expanded && item.children.length > 0 && (
          <SortableContext items={item.children.map(c => c.id)} strategy={verticalListSortingStrategy}>
            {item.children.map((child, i) => (
              <Fragment key={child.id}>
                <CalendarItemComponent
                  item={child}
                  containerColor={accent}
                  depth={depth + 1}
                  parentId={item.id}
                  area={itemArea}
                  elderState={i > 0 ? item.children[i - 1].state : null}
                />
                {/* In-block reorder drop slot — part of the block's dedicated drop model
                    (Phase 13 folds it into the generic mechanism). */}
                {isBlock && overItemId === child.id && (
                  <SplitDropZone
                    slotId={`reorder-${item.id}-${child.id}`}
                    slotData={{ type: 'reorder-in-block', afterId: child.id, blockId: item.id }}
                    nestItemId={child.id}
                  />
                )}
              </Fragment>
            ))}
          </SortableContext>
        )}

        {/* Add-child row for long-duration items */}
        {isLongDuration && (
          <AddItemRow
            onAdd={addChild}
            color={lineColor}
            showTimeGutter={showTimeGutter !== false}
            depth={depth + 1}
          />
        )}

        {isBlock && <div className="h-1.5" />}
      </div>
    </div>
  )
}
