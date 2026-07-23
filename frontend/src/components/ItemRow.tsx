import { useState, useRef } from 'react'
import { useDraggable } from '@dnd-kit/core'
import type { CalendarItem } from '../types'
import { BULLET_SIZE, MENU_COL_WIDTH, ICON_AREA_W, DEPTH_INDENT } from './DurationLine'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { useInlineItemEditing } from '../hooks/useInlineItemEditing'
import TimeField from './TimeField'
import ItemMenu from './ItemMenu'
import RowQuickActions from './RowQuickActions'
import RescheduleModal from './RescheduleModal'
import ItemHistoryModal from './ItemHistoryModal'
import CategoryText from './CategoryText'
import EditKeyboardBar from './EditKeyboardBar'

const priorityLabel: Record<number, string> = { 0: '', 1: '!', 2: '!!', 3: '!!!' }
const priorityColor: Record<number, string> = { 1: '#f97316', 2: '#ef4444', 3: '#dc2626' }

type DragHandle = ReturnType<typeof useDraggable>

interface Props {
  item: CalendarItem
  lineColor: string
  isDone: boolean
  isPast?: boolean           // block-only: the block's end time has passed (dims title + time)
  listeners: DragHandle['listeners']
  attributes: DragHandle['attributes']
  isEditing: boolean
  onEditingChange: (editing: boolean) => void
  parentId?: string
  area?: 'day' | 'holding'
  depth?: number
  showTimeGutter?: boolean
  isCurrent?: boolean
  isCursor?: boolean         // Phase 17: the modal-editor current item → left-edge chevron indicator
  isLocked?: boolean         // Phase 15: linked & elder not yet done/cancelled → greyed (still clickable)
}

export default function ItemRow({
  item,
  lineColor,
  isDone,
  isPast = false,
  listeners,
  attributes,
  isEditing,
  onEditingChange,
  parentId,
  area = 'day',
  depth = 0,
  showTimeGutter = true,
  isCurrent = false,
  isCursor = false,
  isLocked = false,
}: Props) {
  const {
    onToggleDone, onSetItemState, onToggleExpanded, onClearItemTime,
    onFocusItem, onCreateAfter, onSetItemTime,
    selectedItemIds, onToggleSelected,
    categories,
  } = useItemCallbacks()
  const {
    inputRef, timeFieldRef,
    wantsToEditTime, setWantsToEditTime, returnFocusToText,
    commitEdit, handleKeyDown, handleChange, textClickProps, barActions,
  } = useInlineItemEditing({ item, parentId, area, isEditing, onEditingChange })
  const selectMode = selectedItemIds.size > 0
  const isSelected = selectedItemIds.has(item.id)
  const isBlock = item.type === 'block'
  const isDoing = item.state === 'doing'
  const isCancelled = item.state === 'cancelled'
  // Block header title: uppercase/bold in the block's own color, dimmed when past/finished.
  const blockTextColor = (isPast || isDone || isCancelled) ? '#94a3b8' : lineColor
  // Right-click on the checkbox toggles the in-progress ("doing") state.
  const toggleDoing = () => onSetItemState(item.id, isDoing ? 'todo' : 'doing')
  // Middle-click on the checkbox toggles the "cancelled" state.
  const toggleCancelled = () => onSetItemState(item.id, isCancelled ? 'todo' : 'cancelled')
  const [menuOpen, setMenuOpen] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  // Whether the reschedule modal was opened from the ⋯ menu (bulk-capable) vs. the row's
  // right-edge quick action (always single-item, per the quick-action contract).
  const [rescheduleBulk, setRescheduleBulk] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const menuAnchorRef = useRef<HTMLDivElement>(null)

  // Rendered inside the time gutter when shown, or standalone in gutter-less rows
  // (the Inbox) so the item menu stays reachable everywhere.
  const menuButton = (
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
      {menuOpen && <ItemMenu item={item} area={area} anchorRef={menuAnchorRef} onClose={() => setMenuOpen(false)} onReschedule={() => { setRescheduleBulk(true); setRescheduleOpen(true) }} onShowHistory={() => setHistoryOpen(true)} />}
    </div>
  )

  // Time label / clock button — pinned to the right edge of the row (mirrors the
  // division header's right-aligned time). Renders the start–end range when both exist.
  const timeCluster = (
    <div className="flex-shrink-0 flex items-center justify-end">
      {item.startTime ? (
        <TimeField
          ref={timeFieldRef}
          startTime={item.startTime}
          endTime={item.endTime}
          showEndTime
          dimmed={isDone || isCancelled || isPast}
          onCommit={opts => onSetItemTime(item.id, { start: opts.start, end: opts.end })}
          onClear={() => onClearItemTime(item.id)}
          onNavigateBack={returnFocusToText}
        />
      ) : wantsToEditTime ? (
        <TimeField
          ref={timeFieldRef}
          showEndTime
          initiallyEditing
          dimmed={isDone || isCancelled || isPast}
          onCommit={opts => onSetItemTime(item.id, { start: opts.start, end: opts.end })}
          onNavigateBack={() => { setWantsToEditTime(false); returnFocusToText() }}
          onEditingChange={editing => { if (!editing) setWantsToEditTime(false) }}
        />
      ) : (
        <button
          onPointerDown={e => e.stopPropagation()}
          onClick={e => { e.stopPropagation(); setWantsToEditTime(true) }}
          className="text-slate-400 hover:text-slate-600 rounded p-0.5 leading-none opacity-0 group-hover/row:opacity-100 transition-opacity"
          title="Set time"
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <circle cx="8" cy="8" r="6.25" />
            <path d="M8 5v3.5l2 2" />
          </svg>
        </button>
      )}
    </div>
  )

  // Multi-select circle — pinned to the row's right edge. Always visible while a
  // selection is active (or this row is selected); otherwise revealed on hover so a
  // fresh selection can be started here. Replaces the old left-bullet repurposing.
  const selectCircle = (
    <button
      onPointerDown={e => e.stopPropagation()}
      onClick={e => { e.stopPropagation(); onToggleSelected(item.id) }}
      className={`flex-shrink-0 flex items-center justify-center transition-opacity ${selectMode || isSelected ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100'}`}
      style={{
        width: 16, height: 16, marginLeft: 4,
        borderRadius: '50%',
        border: `1.5px solid ${isSelected ? '#6366f1' : '#cbd5e1'}`,
        backgroundColor: isSelected ? '#6366f1' : 'transparent',
      }}
      title={isSelected ? 'Unselect' : 'Select'}
    >
      {isSelected && (
        <svg width="9" height="7" viewBox="0 0 8 6" fill="none">
          <path d="M1 3L3 5L7 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  )

  return (
    <div
      className="group/row relative flex items-center min-w-0 py-1.5"
      style={isSelected && !isBlock
        ? { backgroundColor: 'rgba(99,102,241,0.10)', boxShadow: 'inset 0 0 0 1.5px rgba(99,102,241,0.35)', borderRadius: 4 }
        : isCurrent ? { backgroundColor: `${lineColor}22` } : undefined}
    >
      {/* Phase 17: modal-editor current-item indicator — a left-edge chevron, always shown
          (Normal and Edit mode) so there's a persistent pointer at the current item. */}
      {isCursor && (
        <span
          className="absolute left-0 top-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none text-indigo-500"
          style={{ width: 12 }}
          aria-hidden
        >
          <svg width="7" height="11" viewBox="0 0 7 11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1.5 1.5L5.5 5.5L1.5 9.5" />
          </svg>
        </span>
      )}
      {/* Narrow left column — holds only the ⋯ menu (time moved to the right edge) */}
      {showTimeGutter && (
        <div
          className="relative flex-shrink-0 flex items-center justify-end"
          style={{ width: MENU_COL_WIDTH }}
        >
          {menuButton}
        </div>
      )}
      {!showTimeGutter && menuButton}

      {rescheduleOpen && <RescheduleModal item={item} bulk={rescheduleBulk} onClose={() => setRescheduleOpen(false)} />}
      {historyOpen && <ItemHistoryModal item={item} onClose={() => setHistoryOpen(false)} />}
      {isEditing && (
        <EditKeyboardBar
          moveUp={barActions.moveUp}
          moveDown={barActions.moveDown}
          indent={barActions.indent}
          dedent={barActions.dedent}
          done={barActions.done}
        />
      )}

      {/* Content column — indented by depth */}
      <div
        {...listeners}
        {...attributes}
        className="flex flex-1 items-center gap-2 min-w-0 pr-3 cursor-grab active:cursor-grabbing"
        style={{ paddingLeft: depth * DEPTH_INDENT, opacity: isLocked ? 0.5 : undefined }}
      >
        {/* Left group: icon + bullet with tight gap-1 */}
        <div className="flex-shrink-0 flex items-center gap-1">
          {/* Expand/collapse or add-child button — opacity:0 by default, no layout shift. */}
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
                  {item.expanded
                    ? <path d="M1 3l3.5 3L8 3" />
                    : <path d="M3 1l3 3.5L3 8" />
                  }
                </svg>
              </button>
            ) : (
              <button
                onPointerDown={e => e.stopPropagation()}
                onClick={e => {
                  e.stopPropagation()
                  const lastChild = item.children[item.children.length - 1]
                  const newId = onCreateAfter(lastChild?.id ?? item.id, item.id, '', isBlock ? undefined : item.type)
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

          {/* Bullet */}
          <div className="flex-shrink-0 flex items-center">
          {isBlock ? (
            /* Spacer where a task's checkbox would sit — the accent-line bullet
               (in CalendarItem, z-10) passes through this x position and owns the clicks. */
            <div className="flex-shrink-0" style={{ width: BULLET_SIZE }} />
          ) : item.type === 'note' ? (
            <span
              onClick={e => { e.stopPropagation(); onToggleDone(item.id) }}
              onContextMenu={e => { e.preventDefault(); e.stopPropagation(); toggleDoing() }}
              onAuxClick={e => { if (e.button !== 1) return; e.preventDefault(); e.stopPropagation(); toggleCancelled() }}
              className="select-none cursor-pointer transition-opacity hover:opacity-60"
              style={{ fontSize: 15, lineHeight: 1, width: BULLET_SIZE, textAlign: 'center', display: 'block', opacity: (isDone || isCancelled) ? 0.4 : 1, color: '#94a3b8' }}
              title={isDoing ? 'In progress — right-click to clear' : isCancelled ? 'Cancelled — middle-click to clear' : 'Toggle done (right-click: in progress, middle-click: cancelled)'}
            >{isCancelled ? '✕' : isDoing && !isDone ? '•' : '–'}</span>
          ) : (
            <button
              onClick={e => { e.stopPropagation(); onToggleDone(item.id) }}
              onContextMenu={e => { e.preventDefault(); e.stopPropagation(); toggleDoing() }}
              onAuxClick={e => { if (e.button !== 1) return; e.preventDefault(); e.stopPropagation(); toggleCancelled() }}
              className="transition-all hover:scale-110 flex items-center justify-center"
              style={{
                width: BULLET_SIZE,
                height: BULLET_SIZE,
                borderRadius: 3,
                backgroundColor: isDone ? lineColor : 'transparent',
                border: `1.5px solid ${(isDone || isDoing) ? lineColor : '#94a3b8'}`,
                opacity: (isDone || isCancelled) ? 0.7 : 1,
                flexShrink: 0,
              }}
              title={isDoing ? 'In progress — right-click to clear' : isCancelled ? 'Cancelled — middle-click to clear' : 'Toggle done (right-click: in progress, middle-click: cancelled)'}
            >
              {isDone ? (
                <svg width="10" height="7.5" viewBox="0 0 8 6" fill="none">
                  <path d="M1 3L3 5L7 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              ) : isCancelled ? (
                <svg width="9" height="9" viewBox="0 0 8 8" fill="none">
                  <path d="M1.5 1.5L6.5 6.5M6.5 1.5L1.5 6.5" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              ) : isDoing ? (
                <span style={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: lineColor, display: 'block' }} />
              ) : null}
            </button>
          )}
        </div>
        </div>{/* end left group */}

        {/* Text block — full-width click target so empty items are focusable */}
        <div className="flex-1 min-w-0 min-h-5 cursor-text" {...textClickProps}>
          <div className="flex items-baseline gap-1 min-w-0 flex-wrap">
            {item.priority > 0 && (
              <span
                className="flex-shrink-0 text-xs font-bold leading-none"
                style={{ color: priorityColor[item.priority] }}
              >
                {priorityLabel[item.priority]}
              </span>
            )}
            {isEditing ? (
              <input
                ref={inputRef}
                autoCapitalize="sentences"
                defaultValue={item.text}
                onBlur={commitEdit}
                onKeyDown={handleKeyDown}
                onChange={handleChange}
                onPointerDown={e => e.stopPropagation()}
                className={isBlock
                  ? 'flex-1 min-w-0 text-xs font-bold tracking-wider uppercase bg-transparent border-b outline-none leading-5'
                  : `flex-1 min-w-0 text-sm leading-5 bg-transparent border-b border-indigo-400 outline-none ${item.type === 'note' ? 'text-slate-400' : 'text-slate-800'}`}
                style={isBlock ? { color: blockTextColor, borderBottomColor: `${blockTextColor}60` } : undefined}
              />
            ) : (
              <span
                className={isBlock
                  ? `text-xs font-bold tracking-wider uppercase leading-5 select-none ${(isDone || isCancelled) ? 'line-through' : ''}`
                  : `text-sm leading-5 break-words ${(isDone || isCancelled) ? 'line-through text-slate-400' : item.type === 'note' ? 'text-slate-400' : 'text-slate-800'}`}
                style={isBlock ? { color: blockTextColor } : undefined}
              >
                <CategoryText text={item.text} categories={categories} />
              </span>
            )}
          </div>
        </div>

        {/* Quick actions + time — pinned to the right edge of the row */}
        <RowQuickActions item={item} area={area} onReschedule={() => { setRescheduleBulk(false); setRescheduleOpen(true) }} />
        {showTimeGutter && timeCluster}
        {selectCircle}
      </div>
    </div>
  )
}
