import { useDraggable } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { CalendarItem as CalendarItemType } from '../types'
import { BULLET_SIZE, LINE_WIDTH, MENU_COL_WIDTH, ICON_AREA_W, ITEM_GAP, DEPTH_INDENT } from './DurationLine'
import ItemRow from './ItemRow'
import BlockItem from './BlockItem'
import AddItemRow from './AddItemRow'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { timeToMinutes } from '../utils'
interface Props {
  item: CalendarItemType
  containerColor?: string    // accent color inherited from parent block; default slate
  depth?: number
  parentId?: string          // set when this item is a sortable child (inside a block or task)
  containerId?: string       // for top-level items in a named container (e.g. 'holding')
  showTimeGutter?: boolean   // passed to ItemRow; false hides the w-14 time column
  hasConflict?: boolean      // time outside parent block range → red label
  todayMinutes?: number | null  // passed through to BlockItem only
  area?: 'day' | 'holding'  // propagated to children so nested holding items navigate correctly
}

export default function CalendarItemComponent({
  item,
  containerColor,
  depth = 0,
  parentId,
  containerId,
  showTimeGutter,
  hasConflict,
  todayMinutes = null,
  area,
}: Props) {
  const itemArea: 'day' | 'holding' = area ?? (containerId === 'holding' ? 'holding' : 'day')
  const { activeDragId, focusedItemId, onFocusItem, onCreateAfter } = useItemCallbacks()
  const isEditing = focusedItemId === item.id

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

  const { attributes, listeners, setNodeRef, transform, isDragging } = isSortable
    ? { ...sortable, transform: sortable.transform }
    : draggable
  const transition = isSortable ? sortable.transition : undefined

  const lineColor = containerColor ?? '#94a3b8'
  const isDone = item.state === 'done'
  const isCancelled = item.state === 'cancelled'
  const hasExpandedChildren = item.expanded && item.children.length > 0
  const isBeingDragged = activeDragId === item.id

  const style: React.CSSProperties = {
    transform: (isDragging && depth === 0) ? undefined : (isSortable ? CSS.Transform.toString(transform) : CSS.Translate.toString(transform)),
    transition,
    backgroundColor: (isDragging || isBeingDragged) ? `${lineColor}12` : undefined,
    borderRadius: (isDragging || isBeingDragged) ? 4 : undefined,
    outline: (isDragging || isBeingDragged) ? `1.5px solid ${lineColor}40` : undefined,
  }

  // Blocks get their own specialised renderer; we provide the drag shell
  if (item.type === 'block') {
    return (
      <div ref={setNodeRef} style={style}>
        <BlockItem
          item={item}
          listeners={listeners}
          attributes={attributes}
          todayMinutes={todayMinutes}
          area={itemArea}
        />
      </div>
    )
  }

  // Bullet center x from the left edge of this component:
  // time col (or 0 if hidden) + depth indent + icon area + gap + half bullet
  const effectiveLeftColWidth = showTimeGutter !== false ? MENU_COL_WIDTH : 0
  const bulletCenterX = effectiveLeftColWidth + depth * DEPTH_INDENT + ICON_AREA_W + ITEM_GAP + Math.floor(BULLET_SIZE / 2)

  const durationMinutes = item.startTime && item.endTime
    ? timeToMinutes(item.endTime) - timeToMinutes(item.startTime)
    : 0
  const isLongDuration = durationMinutes > 60

  const isCurrentItem = !isDone && !isCancelled && todayMinutes !== null && item.startTime && item.endTime
    ? timeToMinutes(item.startTime) <= todayMinutes && todayMinutes < timeToMinutes(item.endTime)
    : false

  function addChild() {
    const lastChild = item.children[item.children.length - 1]
    const newId = onCreateAfter(lastChild?.id ?? item.id, item.id, '', item.type)
    onFocusItem(newId)
  }

  return (
    <div ref={setNodeRef} style={style}>
      <div className="relative" style={{ minHeight: isLongDuration && !hasExpandedChildren ? 64 : undefined }}>

        {/* Duration line — thick for timed items, thin connector for children-only */}
        {isLongDuration ? (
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

        <ItemRow
          item={item}
          lineColor={lineColor}
          isDone={isDone}
          listeners={listeners}
          attributes={attributes}
          isEditing={isEditing}
          onEditingChange={(editing) => onFocusItem(editing ? item.id : null)}
          parentId={parentId}
          area={itemArea}
          depth={depth}
          showTimeGutter={showTimeGutter}
          hasConflict={hasConflict}
          isCurrent={isCurrentItem}
        />

        {/* Children — sortable within their parent */}
        {item.expanded && item.children.length > 0 && (
          <SortableContext items={item.children.map(c => c.id)} strategy={verticalListSortingStrategy}>
            {item.children.map(child => (
              <CalendarItemComponent
                key={child.id}
                item={child}
                containerColor={lineColor}
                depth={depth + 1}
                parentId={item.id}
                area={itemArea}
              />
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
      </div>
    </div>
  )
}
