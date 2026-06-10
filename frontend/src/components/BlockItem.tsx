import { useState, useRef, useEffect } from 'react'
import type { DraggableSyntheticListeners, DraggableAttributes } from '@dnd-kit/core'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import CalendarItemComponent from './CalendarItem'
import SplitDropZone from './SplitDropZone'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { timeToMinutes, PAST_STRIPES, stripPrefix, extractTimePrefixFromInput, extractPriorityPrefix, autoCapitalizeFirst } from '../utils'
import { LINE_WIDTH, BULLET_SIZE, MENU_COL_WIDTH, ICON_AREA_W, ITEM_GAP } from './DurationLine'
import TimeField, { type TimeFieldHandle } from './TimeField'
import ItemMenu from './ItemMenu'
import RescheduleModal from './RescheduleModal'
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
    focusedItemId, focusedItemIdRef, onFocusItem, onEdit, onConvertType, onCreateAfter, onDeleteItem,
    onToggleDone, onSetItemState, onToggleExpanded, onSetPriority, onClearItemTime,
    onIndentItem, onDedentItem, onMoveItemSibling, onSetItemTime,
    flatDayOrder, categories,
    selectedItemIds, onToggleSelected, onModifierSelect,
  } = useItemCallbacks()

  const isEditing = focusedItemId === item.id
  const isDone = item.state === 'done'
  const isDoing = item.state === 'doing'
  const isCancelled = item.state === 'cancelled'
  const selectMode = selectedItemIds.size > 0
  const isSelected = selectedItemIds.has(item.id)
  // Right-click on the accent line (the block's bullet) toggles in-progress.
  const toggleDoing = () => onSetItemState(item.id, isDoing ? 'todo' : 'doing')
  // Middle-click on the accent line toggles the "cancelled" state.
  const toggleCancelled = () => onSetItemState(item.id, isCancelled ? 'todo' : 'cancelled')
  // Set when a modifier-click was consumed as a selection at pointerdown, so the following
  // click doesn't also enter edit mode (mirrors ItemRow).
  const modifierSelectRef = useRef(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [wantsToEditTime, setWantsToEditTime] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const timeFieldRef = useRef<TimeFieldHandle>(null)
  const isMovingRef = useRef(false)
  useEffect(() => { isMovingRef.current = false })
  // Previous input value, to detect the empty→first-char transition for auto-capitalize.
  const prevTextRef = useRef(item.text)

  useEffect(() => {
    if (isEditing) inputRef.current?.focus()
  }, [isEditing])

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

  function focusTimeField() {
    if (item.startTime) timeFieldRef.current?.enterEditMode()
    else setWantsToEditTime(true)
  }

  function returnFocusToTitle() {
    // Focusing the time field may have exited edit mode and unmounted the title input;
    // re-enter editing via the store when that happened, else just refocus it.
    if (inputRef.current) inputRef.current.focus()
    else onFocusItem(item.id)
  }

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
    // Right at end of title — navigate to the (right-aligned) time field
    if (
      e.key === 'ArrowRight' && !e.metaKey && inputRef.current &&
      inputRef.current.selectionStart === inputRef.current.value.length &&
      inputRef.current.selectionEnd === inputRef.current.value.length
    ) {
      e.preventDefault()
      focusTimeField()
      return
    }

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

    // "> " / "< " at line start — indent / dedent (the prefix char is consumed, not typed)
    if (
      e.key === ' ' && !e.metaKey &&
      inputRef.current?.selectionStart === 1 && inputRef.current?.selectionEnd === 1 &&
      (inputRef.current.value[0] === '>' || inputRef.current.value[0] === '<')
    ) {
      e.preventDefault()
      const indent = inputRef.current.value[0] === '>'
      inputRef.current.value = inputRef.current.value.slice(1) // drop the prefix char
      commitEdit()
      if (indent) onIndentItem(item.id)
      else onDedentItem(item.id)
      onFocusItem(item.id)
      return
    }

    // Backspace on an empty block — delete it and focus the item above (mirrors ItemRow)
    if (e.key === 'Backspace' && !e.metaKey && inputRef.current?.value === '') {
      e.preventDefault()
      const idx = flatDayOrder.indexOf(item.id)
      const prevId = idx > 0 ? flatDayOrder[idx - 1] : null
      onDeleteItem(item.id)
      onFocusItem(prevId)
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
          <div className="relative flex-shrink-0 opacity-0 group-hover/row:opacity-100 transition-opacity" style={{ width: 20 }}>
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
            {menuOpen && <ItemMenu item={item} area={area} onClose={() => setMenuOpen(false)} onReschedule={() => setRescheduleOpen(true)} />}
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
            <div
              className="flex-1 min-w-0 min-h-5 cursor-text"
              onPointerDown={e => {
                e.stopPropagation()
                // Shift/Ctrl/Cmd-click while editing another item — select instead of edit.
                const anchorId = focusedItemIdRef.current
                if (e.button === 0 && (e.shiftKey || e.ctrlKey || e.metaKey) && anchorId && anchorId !== item.id) {
                  e.preventDefault()
                  modifierSelectRef.current = true
                  onModifierSelect(anchorId, item.id, e.shiftKey ? 'range' : 'pair')
                }
              }}
              onClick={e => {
                e.stopPropagation()
                if (modifierSelectRef.current) { modifierSelectRef.current = false; return }
                onFocusItem(item.id)
              }}
            >
              {isEditing ? (
                <input
                  ref={inputRef}
                  autoCapitalize="sentences"
                  defaultValue={item.text}
                  onBlur={commitEdit}
                  onKeyDown={handleKeyDown}
                  onChange={e => {
                    const capped = autoCapitalizeFirst(prevTextRef.current, e.target.value)
                    if (capped !== e.target.value) e.target.value = capped
                    const { stripped, newType } = stripPrefix(e.target.value)
                    if (newType !== null) {
                      if (newType !== item.type) onConvertType(item.id, newType)
                      e.target.value = stripped
                    }
                    const pp = extractPriorityPrefix(e.target.value)
                    if (pp) {
                      onSetPriority(item.id, pp.priority)
                      e.target.value = pp.rest
                    }
                    const tp = extractTimePrefixFromInput(e.target.value)
                    if (tp) {
                      onSetItemTime(item.id, { start: tp.startTime, end: tp.endTime })
                      e.target.value = tp.rest
                    }
                    prevTextRef.current = e.target.value
                  }}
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

          {/* Time — start–end range pinned to the right edge of the block header */}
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
                onNavigateBack={returnFocusToTitle}
              />
            ) : wantsToEditTime ? (
              <TimeField
                ref={timeFieldRef}
                showEndTime
                initiallyEditing
                dimmed={isPast || isDone || isCancelled}
                onCommit={opts => onSetItemTime(item.id, { start: opts.start, end: opts.end })}
                onNavigateBack={() => { setWantsToEditTime(false); returnFocusToTitle() }}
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
          {item.children.map((child) => {
            const childMin = child.startTime ? timeToMinutes(child.startTime) : null
            const hasConflict = childMin !== null && blockStart !== null && blockEnd !== null
              && (childMin < blockStart || childMin >= blockEnd)
            return (
              <div key={child.id}>
                <CalendarItemComponent
                  item={child}
                  containerColor={color}
                  parentId={item.id}
                  depth={1}
                  hasConflict={hasConflict}
                />
                {overItemId === child.id && (
                  <SplitDropZone
                    slotId={`reorder-${item.id}-${child.id}`}
                    slotData={{ type: 'reorder-in-block', afterId: child.id, blockId: item.id }}
                    nestItemId={child.id}
                  />
                )}
              </div>
            )
          })}
        </SortableContext>
      </div>
      )}

      <div className="h-1.5" />
    </div>
  )
}
