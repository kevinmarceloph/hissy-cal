import { useState, useRef, useEffect } from 'react'
import { useDraggable } from '@dnd-kit/core'
import type { CalendarItem } from '../types'
import { BULLET_SIZE, MENU_COL_WIDTH, ICON_AREA_W, DEPTH_INDENT } from './DurationLine'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { stripPrefix, extractTimePrefixFromInput, extractPriorityPrefix, autoCapitalizeFirst } from '../utils'
import TimeField, { type TimeFieldHandle } from './TimeField'
import ItemMenu from './ItemMenu'
import RescheduleModal from './RescheduleModal'
import CategoryText from './CategoryText'

const priorityLabel: Record<number, string> = { 0: '', 1: '!', 2: '!!', 3: '!!!' }
const priorityColor: Record<number, string> = { 1: '#f97316', 2: '#ef4444', 3: '#dc2626' }

type DragHandle = ReturnType<typeof useDraggable>

interface Props {
  item: CalendarItem
  lineColor: string
  isDone: boolean
  listeners: DragHandle['listeners']
  attributes: DragHandle['attributes']
  isEditing: boolean
  onEditingChange: (editing: boolean) => void
  parentId?: string
  area?: 'day' | 'holding'
  depth?: number
  showTimeGutter?: boolean
  hasConflict?: boolean
  isCurrent?: boolean
}

export default function ItemRow({
  item,
  lineColor,
  isDone,
  listeners,
  attributes,
  isEditing,
  onEditingChange,
  parentId,
  area = 'day',
  depth = 0,
  showTimeGutter = true,
  hasConflict = false,
  isCurrent = false,
}: Props) {
  const {
    onToggleDone, onSetItemState, onToggleExpanded, onEdit, onConvertType, onSetPriority, onClearItemTime,
    onFocusItem, focusedItemIdRef, focusCursorAtRef, onCreateAfter, onCreateBefore, onDeleteItem, onIndentItem, onDedentItem,
    onMoveItemSibling, onSetItemTime, onMergeWithPrev,
    flatDayOrder, flatHoldingOrder,
    selectedItemIds, onToggleSelected, onModifierSelect,
    categories,
  } = useItemCallbacks()
  const selectMode = selectedItemIds.size > 0
  const isSelected = selectedItemIds.has(item.id)
  const isDoing = item.state === 'doing'
  const isCancelled = item.state === 'cancelled'
  // Right-click on the checkbox toggles the in-progress ("doing") state.
  const toggleDoing = () => onSetItemState(item.id, isDoing ? 'todo' : 'doing')
  // Middle-click on the checkbox toggles the "cancelled" state.
  const toggleCancelled = () => onSetItemState(item.id, isCancelled ? 'todo' : 'cancelled')
  // Set when a modifier-click was consumed as a selection at pointerdown, so the
  // following click doesn't also enter edit mode.
  const modifierSelectRef = useRef(false)
  const [wantsToEditTime, setWantsToEditTime] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const timeFieldRef = useRef<TimeFieldHandle>(null)
  // Set to true before a sibling-move to prevent onBlur from clearing focus during re-mount.
  // Reset after each render (the item has re-mounted by then).
  const isMovingRef = useRef(false)
  useEffect(() => { isMovingRef.current = false })
  // Previous input value, to detect the empty→first-char transition for auto-capitalize.
  const prevTextRef = useRef(item.text)

  function startEditing() {
    onEditingChange(true)
  }

  function focusTimeField() {
    if (item.startTime) timeFieldRef.current?.enterEditMode()
    else setWantsToEditTime(true)
  }

  function commitEdit() {
    const raw = inputRef.current?.value.trim() ?? ''
    const { stripped, newType, markDone, markUndone, markDoing } = stripPrefix(raw)
    if (stripped && stripped !== item.text) onEdit(item.id, stripped)
    if (newType && newType !== item.type) onConvertType(item.id, newType)
    if (markDone && item.state !== 'done') onToggleDone(item.id)
    if (markUndone && item.state === 'done') onToggleDone(item.id)
    if (markDoing && item.state !== 'doing') onSetItemState(item.id, 'doing')
    // Guard: if focus already moved to another item (e.g. via Enter/↑/↓), or we're moving
    // this item to a new position (sibling move — will re-mount), don't stomp focus.
    if (focusedItemIdRef.current === item.id && !isMovingRef.current) onEditingChange(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // Right at end of text — navigate to the (right-aligned) time field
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

    // Enter — create sibling or split at cursor
    if (e.key === 'Enter') {
      e.preventDefault()
      const input = inputRef.current!
      const cursor = input.selectionStart ?? input.value.length
      // At the very start of a non-empty item — insert a new empty sibling above,
      // leaving this item (text + children) intact and pushed down.
      if (cursor === 0 && input.value !== '') {
        const newId = onCreateBefore(item.id, parentId ?? null, '', item.type)
        onFocusItem(newId, 0)
        return
      }
      const before = input.value.slice(0, cursor)
      const after = input.value.slice(cursor).trim()
      // Save the current item's text now — inputRef.current may be nullified by React
      // before onBlur fires when onFocusItem triggers a re-render that unmounts this input.
      const { stripped, newType, markDone, markUndone, markDoing } = stripPrefix(before.trim())
      if (stripped !== item.text) onEdit(item.id, stripped)
      if (newType && newType !== item.type) onConvertType(item.id, newType)
      if (markDone && item.state !== 'done') onToggleDone(item.id)
      if (markUndone && item.state === 'done') onToggleDone(item.id)
      if (markDoing && item.state !== 'doing') onSetItemState(item.id, 'doing')
      // When there's text on the right, this is a true split: the new item below
      // adopts the current item's children (they belong with the text that moved down).
      const newId = onCreateAfter(item.id, parentId ?? null, after, item.type, after !== '')
      onFocusItem(newId, 0)
      return
    }

    // Escape — commit and blur
    if (e.key === 'Escape') {
      e.preventDefault()
      commitEdit()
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

    // Backspace on empty item — delete and focus item above
    if (e.key === 'Backspace' && !e.metaKey && inputRef.current?.value === '') {
      e.preventDefault()
      const order = area === 'holding' ? flatHoldingOrder : flatDayOrder
      const idx = order.indexOf(item.id)
      const prevId = idx > 0 ? order[idx - 1] : null
      onDeleteItem(item.id)
      onFocusItem(prevId)
      return
    }

    // Backspace at start of non-empty item — merge text into the previous item
    if (
      e.key === 'Backspace' && !e.metaKey &&
      inputRef.current?.selectionStart === 0 &&
      inputRef.current?.selectionEnd === 0 &&
      inputRef.current?.value !== ''
    ) {
      e.preventDefault()
      const result = onMergeWithPrev(item.id, inputRef.current.value)
      if (result) onFocusItem(result.prevId, result.cursorPos)
      return
    }

    // Cmd+Delete or Cmd+Backspace — delete item, focus item above
    if ((e.key === 'Delete' || e.key === 'Backspace') && e.metaKey) {
      e.preventDefault()
      const order = area === 'holding' ? flatHoldingOrder : flatDayOrder
      const idx = order.indexOf(item.id)
      const prevId = idx > 0 ? order[idx - 1] : null
      onDeleteItem(item.id)
      onFocusItem(prevId)
      return
    }

    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.metaKey && e.shiftKey) {
      e.preventDefault()
      isMovingRef.current = true
      onMoveItemSibling(item.id, e.key === 'ArrowUp' ? 'up' : 'down')
      onFocusItem(item.id)
      return
    }

    // Arrow up/down — navigate visual order
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      commitEdit()
      const order = area === 'holding' ? flatHoldingOrder : flatDayOrder
      const idx = order.indexOf(item.id)
      if (idx === -1) return
      const next = e.key === 'ArrowUp' ? idx - 1 : idx + 1
      if (next >= 0 && next < order.length) onFocusItem(order[next])
      return
    }
  }

  useEffect(() => {
    if (isEditing && inputRef.current) {
      const input = inputRef.current
      input.focus()
      const pos = focusCursorAtRef.current
      if (pos !== null) {
        focusCursorAtRef.current = null
        requestAnimationFrame(() => input.setSelectionRange(pos, pos))
      }
    }
  }, [isEditing])

  const timeEndTime = item.endTime

  const returnFocusToText = () => {
    // Time sits to the right of the text, so coming back lands the caret at the text's end.
    const pos = inputRef.current?.value.length ?? item.text.length
    if (inputRef.current) {
      inputRef.current.focus()
      requestAnimationFrame(() => inputRef.current?.setSelectionRange(pos, pos))
    } else {
      // Focusing the time field blurred the text input, which exited edit mode and
      // unmounted it — re-enter editing at the end via the store's focus machinery.
      onFocusItem(item.id, pos)
    }
  }

  // Rendered inside the time gutter when shown, or standalone in gutter-less rows
  // (the Inbox) so the item menu stays reachable everywhere.
  const menuButton = (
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
  )

  // Time label / clock button — pinned to the right edge of the row (mirrors the
  // division header's right-aligned time). Renders the start–end range when both exist.
  const timeCluster = (
    <div
      className="flex-shrink-0 flex items-center justify-end"
      title={hasConflict ? 'Scheduled time is outside block range' : undefined}
    >
      {item.startTime ? (
        <>
          {hasConflict && <span className="text-xs text-red-400 mr-0.5">⚠</span>}
          <TimeField
            ref={timeFieldRef}
            startTime={item.startTime}
            endTime={timeEndTime}
            showEndTime
            dimmed={isDone || isCancelled}
            onCommit={opts => onSetItemTime(item.id, { start: opts.start, end: opts.end })}
            onClear={() => onClearItemTime(item.id)}
            onNavigateBack={returnFocusToText}
          />
        </>
      ) : wantsToEditTime ? (
        <TimeField
          ref={timeFieldRef}
          showEndTime
          initiallyEditing
          dimmed={isDone}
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

  return (
    <div
      className="group/row flex items-center min-w-0 py-1.5"
      style={isSelected
        ? { backgroundColor: 'rgba(99,102,241,0.10)', boxShadow: 'inset 0 0 0 1.5px rgba(99,102,241,0.35)', borderRadius: 4 }
        : isCurrent ? { backgroundColor: `${lineColor}22` } : undefined}
    >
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

      {rescheduleOpen && <RescheduleModal item={item} onClose={() => setRescheduleOpen(false)} />}

      {/* Content column — indented by depth */}
      <div
        {...listeners}
        {...attributes}
        className="flex flex-1 items-center gap-2 min-w-0 pr-3 cursor-grab active:cursor-grabbing"
        style={{ paddingLeft: depth * DEPTH_INDENT }}
      >
        {/* Left group: icon + bullet with tight gap-1 */}
        <div className="flex-shrink-0 flex items-center gap-1">
          {/* Expand/collapse or add-child button — opacity:0 by default, no layout shift */}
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
                  const newId = onCreateAfter(lastChild?.id ?? item.id, item.id, '', item.type)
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
          {item.type === 'note' ? (
            <span
              onClick={e => { e.stopPropagation(); if (selectMode) onToggleSelected(item.id); else onToggleDone(item.id) }}
              onContextMenu={e => { if (selectMode) return; e.preventDefault(); e.stopPropagation(); toggleDoing() }}
              onAuxClick={e => { if (e.button !== 1 || selectMode) return; e.preventDefault(); e.stopPropagation(); toggleCancelled() }}
              className="select-none cursor-pointer transition-opacity hover:opacity-60"
              style={{ fontSize: 13, lineHeight: 1, width: BULLET_SIZE, textAlign: 'center', display: 'block', opacity: (isDone || isCancelled) ? 0.4 : 1, color: isSelected ? '#6366f1' : '#94a3b8' }}
              title={selectMode ? (isSelected ? 'Unselect' : 'Select') : isDoing ? 'In progress — right-click to clear' : isCancelled ? 'Cancelled — middle-click to clear' : 'Toggle done (right-click: in progress, middle-click: cancelled)'}
            >{isCancelled ? '✕' : isDoing && !isDone ? '•' : '–'}</span>
          ) : (
            <button
              onClick={e => { e.stopPropagation(); if (selectMode) onToggleSelected(item.id); else onToggleDone(item.id) }}
              onContextMenu={e => { if (selectMode) return; e.preventDefault(); e.stopPropagation(); toggleDoing() }}
              onAuxClick={e => { if (e.button !== 1 || selectMode) return; e.preventDefault(); e.stopPropagation(); toggleCancelled() }}
              className="transition-all hover:scale-110 flex items-center justify-center"
              style={{
                width: BULLET_SIZE,
                height: BULLET_SIZE,
                borderRadius: 3,
                backgroundColor: isSelected ? '#6366f1' : isDone ? lineColor : 'transparent',
                border: `1.5px solid ${isSelected ? '#6366f1' : (isDone || isDoing) ? lineColor : '#94a3b8'}`,
                opacity: (isDone || isCancelled) && !isSelected ? 0.7 : 1,
                flexShrink: 0,
              }}
              title={selectMode ? (isSelected ? 'Unselect' : 'Select') : isDoing ? 'In progress — right-click to clear' : isCancelled ? 'Cancelled — middle-click to clear' : 'Toggle done (right-click: in progress, middle-click: cancelled)'}
            >
              {(isDone || isSelected) ? (
                <svg width="8" height="6" viewBox="0 0 8 6" fill="none">
                  <path d="M1 3L3 5L7 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              ) : isCancelled ? (
                <svg width="7" height="7" viewBox="0 0 8 8" fill="none">
                  <path d="M1.5 1.5L6.5 6.5M6.5 1.5L1.5 6.5" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
              ) : isDoing ? (
                <span style={{ width: 4, height: 4, borderRadius: '50%', backgroundColor: lineColor, display: 'block' }} />
              ) : null}
            </button>
          )}
        </div>
        </div>{/* end left group */}

        {/* Text block — full-width click target so empty items are focusable */}
        <div
          className="flex-1 min-w-0 min-h-5 cursor-text"
          onPointerDown={e => {
            e.stopPropagation()
            // Shift/Ctrl/Cmd-click while editing another item — select instead of edit.
            // Handled at pointerdown (before the editing input blurs); preventDefault
            // keeps focus (and the edit) on the anchor item.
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
            if (!isEditing) startEditing()
          }}
        >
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
                onChange={e => {
                  // Auto-capitalize the first letter of a fresh item (iOS keyboard fails to).
                  const capped = autoCapitalizeFirst(prevTextRef.current, e.target.value)
                  if (capped !== e.target.value) e.target.value = capped
                  const { stripped, newType, markDone, markUndone, markDoing } = stripPrefix(e.target.value)
                  if (newType !== null) {
                    if (newType !== item.type) onConvertType(item.id, newType)
                    if (markDone && item.state !== 'done') onToggleDone(item.id)
                    if (markUndone && item.state === 'done') onToggleDone(item.id)
                    if (markDoing && item.state !== 'doing') onSetItemState(item.id, 'doing')
                    // Save text immediately — a type change can remount this component
                    // (e.g. task→block), losing unsaved input text before onBlur fires.
                    if (stripped !== item.text) onEdit(item.id, stripped)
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
                className={`flex-1 min-w-0 text-sm leading-5 bg-transparent border-b border-indigo-400 outline-none ${item.type === 'note' ? 'text-slate-400' : 'text-slate-800'}`}
              />
            ) : (
              <span className={`text-sm leading-5 break-words ${(isDone || isCancelled) ? 'line-through text-slate-400' : item.type === 'note' ? 'text-slate-400' : 'text-slate-800'}`}>
                <CategoryText text={item.text} categories={categories} />
              </span>
            )}
          </div>
        </div>

        {/* Time — pinned to the right edge of the row */}
        {showTimeGutter && timeCluster}
      </div>
    </div>
  )
}
