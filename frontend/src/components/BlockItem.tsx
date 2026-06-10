import { useState, useRef } from 'react'
import type { DraggableSyntheticListeners, DraggableAttributes } from '@dnd-kit/core'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import CalendarItemComponent from './CalendarItem'
import SplitDropZone from './SplitDropZone'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { useInlineItemEditing } from '../hooks/useInlineItemEditing'
import { timeToMinutes, PAST_STRIPES } from '../utils'
import { LINE_WIDTH, BULLET_SIZE, MENU_COL_WIDTH, ICON_AREA_W, ITEM_GAP } from './DurationLine'
import TimeField from './TimeField'
import ItemMenu from './ItemMenu'
import RescheduleModal from './RescheduleModal'
import RowQuickActions from './RowQuickActions'
import CategoryText from './CategoryText'

const priorityLabel: Record<number, string> = { 0: '', 1: '!', 2: '!!', 3: '!!!' }
const priorityColor: Record<number, string> = { 1: '#f97316', 2: '#ef4444', 3: '#dc2626' }

interface Props {
  item: CalendarItem       // must have type === 'block'
  listeners?: DraggableSyntheticListeners
  attributes?: DraggableAttributes
  todayMinutes: number | null
  area?: 'day' | 'holding'  // drives the menu's Move to Inbox / Move to Today action
}

export default function BlockItem({ item, listeners, attributes, todayMinutes, area = 'day' }: Props) {
  const {
    overItemId,
    focusedItemId, onFocusItem, onCreateAfter,
    onToggleDone, onSetItemState, onToggleExpanded, onClearItemTime, onSetItemTime,
    categories,
    selectedItemIds, onToggleSelected,
  } = useItemCallbacks()

  const isEditing = focusedItemId === item.id
  const {
    inputRef, timeFieldRef,
    wantsToEditTime, setWantsToEditTime, returnFocusToText,
    commitEdit, handleKeyDown, handleChange, textClickProps,
  } = useInlineItemEditing({
    item, parentId: null, area, isEditing,
    onEditingChange: editing => onFocusItem(editing ? item.id : null),
  })
  const isDone = item.state === 'done'
  const isDoing = item.state === 'doing'
  const isCancelled = item.state === 'cancelled'
  const selectMode = selectedItemIds.size > 0
  const isSelected = selectedItemIds.has(item.id)
  // Right-click on the accent line (the block's bullet) toggles in-progress.
  const toggleDoing = () => onSetItemState(item.id, isDoing ? 'todo' : 'doing')
  // Middle-click on the accent line toggles the "cancelled" state.
  const toggleCancelled = () => onSetItemState(item.id, isCancelled ? 'todo' : 'cancelled')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuAnchorRef = useRef<HTMLDivElement>(null)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)

  const color = item.blockColor ?? '#94a3b8'

  const blockStart = item.startTime ? timeToMinutes(item.startTime) : null
  const blockEnd = item.endTime ? timeToMinutes(item.endTime) : null
  const isCurrent = todayMinutes !== null && blockStart !== null && blockEnd !== null
    && todayMinutes >= blockStart && todayMinutes < blockEnd
  const isPast = todayMinutes !== null && blockEnd !== null && blockEnd <= todayMinutes

  const { isOver: isBlockOver, setNodeRef: setBlockRef } = useDroppable({
    id: `block-${item.id}`,
    data: { type: 'block', blockId: item.id },
  })

  const accentColor = isSelected ? '#6366f1' : (isPast || isDone || isCancelled) ? '#cbd5e1' : color
  const textColor = (isPast || isDone || isCancelled) ? '#94a3b8' : color

  return (
    <div
      ref={setBlockRef}
      className="relative"
      style={{
        backgroundColor: `${(isDone || isCancelled) ? '#94a3b8' : color}18`,
        outline: isBlockOver ? `2px dashed ${color}60` : isSelected ? '1.5px solid rgba(99,102,241,0.55)' : undefined,
        outlineOffset: -2,
      }}
      data-blockid={item.id}
    >
      {isPast && (
        <div className="past-stripes absolute inset-0 pointer-events-none" style={PAST_STRIPES} />
      )}

      {/* Vertical line at bullet x position, spanning full block height */}
      <div
        className="absolute rounded-sm pointer-events-none"
        style={{
          left: MENU_COL_WIDTH + ICON_AREA_W + ITEM_GAP + Math.floor(BULLET_SIZE / 2) - Math.floor(LINE_WIDTH / 2),
          top: 6,
          bottom: 6,
          width: LINE_WIDTH,
          backgroundColor: accentColor,
        }}
      />

      {/* Block header — layout mirrors ItemRow so text aligns with tasks */}
      <div className="group/row flex items-center min-w-0 py-1.5" style={isCurrent ? { backgroundColor: `${color}30` } : undefined}>
        {/* Narrow left column — holds only the ⋯ menu (time moved to the right edge) */}
        <div className="relative flex-shrink-0 flex items-center justify-end" style={{ width: MENU_COL_WIDTH }}>
          <div ref={menuAnchorRef} className="relative flex-shrink-0 opacity-0 group-hover/row:opacity-100 transition-opacity" style={{ width: 20 }}>
            <button
              onPointerDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); setMenuOpen(v => !v) }}
              className="flex items-center justify-center text-slate-400 hover:text-slate-600 rounded"
              style={{ width: 20, height: 20 }}
              title="More options"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
                <circle cx="3" cy="8" r="1.5" /><circle cx="8" cy="8" r="1.5" /><circle cx="13" cy="8" r="1.5" />
              </svg>
            </button>
            {menuOpen && <ItemMenu item={item} area={area} anchorRef={menuAnchorRef} onClose={() => setMenuOpen(false)} onReschedule={() => setRescheduleOpen(true)} />}
          </div>
        </div>

        {rescheduleOpen && <RescheduleModal item={item} onClose={() => setRescheduleOpen(false)} />}

        {/* Drag handle */}
        <div
          {...listeners}
          {...attributes}
          className="flex flex-1 items-center gap-2 min-w-0 pr-3 cursor-grab active:cursor-grabbing"
        >
          {/* Left group: expand/add-child + bullet (mirrors ItemRow for title alignment) */}
          <div className="flex-shrink-0 flex items-center gap-1">
            <div
              className="flex items-center opacity-0 group-hover/row:opacity-100 transition-opacity"
              style={{ width: ICON_AREA_W }}
            >
              {item.children.length > 0 ? (
                <button
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => { e.stopPropagation(); onToggleExpanded(item.id) }}
                  className="flex items-center justify-center text-slate-400 hover:text-slate-600 rounded"
                  style={{ width: ICON_AREA_W, height: ICON_AREA_W }}
                  title={item.expanded ? 'Collapse' : 'Expand'}
                >
                  <svg width="9" height="9" viewBox="0 0 9 9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    {item.expanded ? <path d="M1 3l3.5 3L8 3" /> : <path d="M3 1l3 3.5L3 8" />}
                  </svg>
                </button>
              ) : (
                <button
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => {
                    e.stopPropagation()
                    const newId = onCreateAfter(item.id, item.id, '')
                    onFocusItem(newId)
                  }}
                  className="flex items-center justify-center text-slate-400 hover:text-slate-600 rounded"
                  style={{ width: ICON_AREA_W, height: ICON_AREA_W }}
                  title="Add child item"
                >
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 2v5h6" />
                    <path d="M7 5l2 2-2 2" />
                  </svg>
                </button>
              )}
            </div>
            {/* Bullet — the accent line passes behind this; clicking it acts on the block's
                state (left: done, right/middle: in-progress) or toggles selection. */}
            <button
              onPointerDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); if (selectMode) onToggleSelected(item.id); else onToggleDone(item.id) }}
              onContextMenu={e => { if (selectMode) return; e.preventDefault(); e.stopPropagation(); toggleDoing() }}
              onAuxClick={e => { if (e.button !== 1 || selectMode) return; e.preventDefault(); e.stopPropagation(); toggleCancelled() }}
              className="flex-shrink-0 flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
              style={{ width: BULLET_SIZE, height: BULLET_SIZE }}
              title={selectMode ? (isSelected ? 'Unselect' : 'Select') : isDoing ? 'In progress — right-click to clear' : isCancelled ? 'Cancelled — middle-click to clear' : 'Toggle done (right-click: in progress, middle-click: cancelled)'}
            >
              {isDoing && !isDone && (
                <span style={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: accentColor, display: 'block' }} />
              )}
              {isCancelled && (
                <svg width="9" height="9" viewBox="0 0 8 8" fill="none">
                  <path d="M1.5 1.5L6.5 6.5M6.5 1.5L1.5 6.5" stroke={accentColor} strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              )}
            </button>
          </div>

          {/* Title */}
          <div className="flex flex-1 items-baseline gap-1 min-w-0 flex-wrap">
            {item.priority > 0 && (
              <span
                className="flex-shrink-0 text-xs font-bold leading-none"
                style={{ color: priorityColor[item.priority] }}
              >
                {priorityLabel[item.priority]}
              </span>
            )}
            <div className="flex-1 min-w-0 min-h-5 cursor-text" {...textClickProps}>
              {isEditing ? (
                <input
                  ref={inputRef}
                  autoCapitalize="sentences"
                  defaultValue={item.text}
                  onBlur={commitEdit}
                  onKeyDown={handleKeyDown}
                  onChange={handleChange}
                  onPointerDown={e => e.stopPropagation()}
                  className="w-full text-xs font-bold tracking-wider uppercase bg-transparent border-b outline-none leading-5"
                  style={{ color: textColor, borderBottomColor: `${textColor}60` }}
                />
              ) : (
                <span
                  className={`text-xs font-bold tracking-wider uppercase leading-5 select-none ${(isDone || isCancelled) ? 'line-through' : ''}`}
                  style={{ color: textColor }}
                >
                  <CategoryText text={item.text} categories={categories} />
                </span>
              )}
            </div>
          </div>

          {/* Quick actions + time — pinned to the right edge of the block header */}
          <RowQuickActions item={item} area={area} onReschedule={() => setRescheduleOpen(true)} />
          <div className="flex-shrink-0 flex items-center justify-end">
            {item.startTime ? (
              <TimeField
                ref={timeFieldRef}
                startTime={item.startTime}
                endTime={item.endTime}
                showEndTime
                dimmed={isPast || isDone || isCancelled}
                onCommit={opts => onSetItemTime(item.id, { start: opts.start, end: opts.end })}
                onClear={() => onClearItemTime(item.id)}
                onNavigateBack={returnFocusToText}
              />
            ) : wantsToEditTime ? (
              <TimeField
                ref={timeFieldRef}
                showEndTime
                initiallyEditing
                dimmed={isPast || isDone || isCancelled}
                onCommit={opts => onSetItemTime(item.id, { start: opts.start, end: opts.end })}
                onNavigateBack={() => { setWantsToEditTime(false); returnFocusToText() }}
                onEditingChange={editing => { if (!editing) setWantsToEditTime(false) }}
              />
            ) : (
              <button
                onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); setWantsToEditTime(true) }}
                className="text-slate-400 hover:text-slate-600 rounded p-0.5 opacity-0 group-hover/row:opacity-100 transition-opacity"
                title="Set time"
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <circle cx="8" cy="8" r="6.25" />
                  <path d="M8 5v3.5l2 2" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Children — hidden when the block is collapsed */}
      {item.expanded && (
      <div>
        <SortableContext items={item.children.map(c => c.id)} strategy={verticalListSortingStrategy}>
          {item.children.map((child) => (
              <div key={child.id}>
                <CalendarItemComponent
                  item={child}
                  containerColor={color}
                  parentId={item.id}
                  depth={1}
                />
                {overItemId === child.id && (
                  <SplitDropZone
                    slotId={`reorder-${item.id}-${child.id}`}
                    slotData={{ type: 'reorder-in-block', afterId: child.id, blockId: item.id }}
                    nestItemId={child.id}
                  />
                )}
              </div>
          ))}
        </SortableContext>
      </div>
      )}

      <div className="h-1.5" />
    </div>
  )
}
