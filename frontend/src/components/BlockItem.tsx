import { useState, useRef, useEffect } from 'react'
import type { DraggableSyntheticListeners, DraggableAttributes } from '@dnd-kit/core'
import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { CalendarItem } from '../types'
import CalendarItemComponent from './CalendarItem'
import SplitDropZone from './SplitDropZone'
import { useItemCallbacks } from '../context/ItemCallbacks'
import { timeToMinutes, PAST_STRIPES, stripPrefix, extractTimePrefixFromInput } from '../utils'
import { reArmIosAutocapitalize } from '../iosKeyboard'
import { LINE_WIDTH, BULLET_SIZE, MENU_COL_WIDTH, ICON_AREA_W, ITEM_GAP } from './DurationLine'
import TimeField, { type TimeFieldHandle } from './TimeField'
import ItemMenu from './ItemMenu'
import RescheduleModal from './RescheduleModal'
import CategoryText from './CategoryText'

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
    onToggleDone, onIndentItem, onDedentItem, onMoveItemSibling, onSetItemTime,
    flatDayOrder, categories,
  } = useItemCallbacks()

  const isEditing = focusedItemId === item.id
  const isDone = item.state === 'done'
  const [menuOpen, setMenuOpen] = useState(false)
  const [rescheduleOpen, setRescheduleOpen] = useState(false)
  const [wantsToEditTime, setWantsToEditTime] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const timeFieldRef = useRef<TimeFieldHandle>(null)
  const isMovingRef = useRef(false)
  useEffect(() => { isMovingRef.current = false })
  // Set to true while the iOS autocapitalize re-arm blurs+refocuses, so the resulting
  // onBlur doesn't commit/exit edit mode (see reArmIosAutocapitalize).
  const isReArmingRef = useRef(false)

  useEffect(() => {
    if (isEditing && inputRef.current) {
      const input = inputRef.current
      input.focus()
      // iOS Safari quirk: focus jumping to a freshly-mounted empty input while the
      // keyboard is already up keeps the previous field's (lowercase) shift state.
      // Blur+refocus forces a fresh input session that re-arms the shift key; guard
      // the resulting onBlur so it doesn't commit/exit edit mode.
      if (input.value === '') {
        isReArmingRef.current = true
        reArmIosAutocapitalize(input)
        isReArmingRef.current = false
      }
    }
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

  const accentColor = (isPast || isDone) ? '#cbd5e1' : color
  const textColor = (isPast || isDone) ? '#94a3b8' : color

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
    if (isReArmingRef.current) return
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
          {/* Spacer aligns block title with task bullet — ICON_AREA_W (no expand) + BULLET_SIZE */}
          <div className="flex-shrink-0" style={{ width: ICON_AREA_W }} />
          <div className="flex-shrink-0" style={{ width: BULLET_SIZE }} />

          {/* Title */}
          <div className="flex flex-1 items-baseline gap-2 min-w-0 flex-wrap">
            <div
              className="flex-1 min-w-0 min-h-5 cursor-text"
              onPointerDown={e => e.stopPropagation()}
              onClick={e => { e.stopPropagation(); onFocusItem(item.id) }}
            >
              {isEditing ? (
                <input
                  ref={inputRef}
                  autoCapitalize="sentences"
                  defaultValue={item.text}
                  onBlur={commitEdit}
                  onKeyDown={handleKeyDown}
                  onChange={e => {
                    const { stripped, newType } = stripPrefix(e.target.value)
                    if (newType !== null) {
                      if (newType !== item.type) onConvertType(item.id, newType)
                      e.target.value = stripped
                    }
                    const tp = extractTimePrefixFromInput(e.target.value)
                    if (tp) {
                      onSetItemTime(item.id, { start: tp.startTime, end: tp.endTime })
                      e.target.value = tp.rest
                    }
                  }}
                  onPointerDown={e => e.stopPropagation()}
                  className="w-full text-xs font-bold tracking-wider uppercase bg-transparent border-b outline-none leading-5"
                  style={{ color: textColor, borderBottomColor: `${textColor}60` }}
                />
              ) : (
                <span
                  className={`text-xs font-bold tracking-wider uppercase leading-5 select-none ${isDone ? 'line-through' : ''}`}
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
                dimmed={isPast || isDone}
                onCommit={opts => onSetItemTime(item.id, { start: opts.start, end: opts.end })}
                onNavigateBack={returnFocusToTitle}
              />
            ) : wantsToEditTime ? (
              <TimeField
                ref={timeFieldRef}
                showEndTime
                initiallyEditing
                dimmed={isPast || isDone}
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

      {/* Children */}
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

      <div className="h-1.5" />
    </div>
  )
}
