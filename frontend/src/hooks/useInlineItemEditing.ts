import { useState, useRef, useEffect } from 'react'
import type { CalendarItem } from '../types'
import { stripPrefix, extractTimePrefixFromInput, extractPriorityPrefix, extractLinkPrefix, cursorAfterDelete } from '../utils'
import { useItemCallbacks } from '../context/ItemCallbacks'
import type { TimeFieldHandle } from '../components/TimeField'

interface Options {
  item: CalendarItem
  parentId?: string | null
  area: 'day' | 'holding'
  isEditing: boolean
  onEditingChange: (editing: boolean) => void
}

// The single inline-editing surface shared by every item renderer: text input refs,
// commit semantics, the full keyboard map, and the live prefix pipeline. Type-specific
// rules (block headers don't state-mark or merge; Enter in a block creates a child)
// live HERE as explicit `item.type` branches — not in parallel per-component copies.
export function useInlineItemEditing({ item, parentId, area, isEditing, onEditingChange }: Options) {
  const {
    onToggleDone, onSetItemState, onEdit, onConvertType, onSetPriority,
    onFocusItem, onSetCursor, focusedItemIdRef, focusCursorAtRef, onCreateAfter, onCreateBefore, onDeleteItem,
    onIndentItem, onDedentItem, onMoveItemSibling, onSetItemTime, onMergeWithPrev,
    flatDayOrder, flatHoldingOrder, onModifierSelect, onSetLinked, onRevealAnytime,
  } = useItemCallbacks()

  const isBlock = item.type === 'block'
  const inputRef = useRef<HTMLInputElement>(null)
  const timeFieldRef = useRef<TimeFieldHandle>(null)
  const [wantsToEditTime, setWantsToEditTime] = useState(false)
  // Set to true before a sibling-move to prevent onBlur from clearing focus during re-mount.
  // Reset after each render (the item has re-mounted by then).
  const isMovingRef = useRef(false)
  useEffect(() => { isMovingRef.current = false })
  // Set when a modifier-click was consumed as a selection at pointerdown, so the
  // following click doesn't also enter edit mode.
  const modifierSelectRef = useRef(false)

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

  function focusTimeField() {
    if (item.startTime) timeFieldRef.current?.enterEditMode()
    else setWantsToEditTime(true)
  }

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

  // Persist `raw` to the item: text + type prefix + (non-block) state marks.
  // allowEmpty: an Enter-split saves even an emptied prefix (clearing the text).
  function saveEdit(raw: string, opts: { allowEmpty?: boolean } = {}) {
    const { stripped, newType, markDone, markUndone, markDoing } = stripPrefix(raw)
    if ((opts.allowEmpty || stripped) && stripped !== item.text) onEdit(item.id, stripped)
    if (newType && newType !== item.type) onConvertType(item.id, newType)
    // Block headers recognize type prefixes but not [x]/[.]/[ ] state-marking.
    if (!isBlock) {
      if (markDone && item.state !== 'done') onToggleDone(item.id)
      if (markUndone && item.state === 'done') onToggleDone(item.id)
      if (markDoing && item.state !== 'doing') onSetItemState(item.id, 'doing')
    }
  }

  function commitEdit() {
    saveEdit(inputRef.current?.value.trim() ?? '')
    // Guard: if focus already moved to another item (e.g. via Enter/↑/↓), or we're moving
    // this item to a new position (sibling move — will re-mount), don't stomp focus.
    if (focusedItemIdRef.current === item.id && !isMovingRef.current) onEditingChange(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const order = area === 'holding' ? flatHoldingOrder : flatDayOrder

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

    // Enter — create. At the very start of a non-empty item: insert a new empty sibling
    // above, leaving this item (text + children) intact and pushed down. A block inserts a
    // plain task above (a new block header would rarely be wanted). Otherwise blocks create
    // a child (they're containers); tasks/notes split at the cursor.
    if (e.key === 'Enter') {
      e.preventDefault()
      const input = inputRef.current!
      const cursor = input.selectionStart ?? input.value.length
      if (cursor === 0 && input.value !== '') {
        // Save this item's text now — inputRef.current may be nullified by React
        // before onBlur fires when onFocusItem triggers a re-render that unmounts this input.
        saveEdit(input.value.trim())
        const newId = onCreateBefore(item.id, parentId ?? null, '', isBlock ? 'task' : item.type)
        onFocusItem(newId, 0)
        return
      }
      if (isBlock) {
        saveEdit(input.value.trim())
        const lastChild = item.children[item.children.length - 1]
        // afterId === item.id signals "prepend / first child" to createItem
        const newId = onCreateAfter(lastChild?.id ?? item.id, item.id, '')
        onFocusItem(newId)
        return
      }
      const before = input.value.slice(0, cursor)
      const after = input.value.slice(cursor).trim()
      // Save the current item's text now — inputRef.current may be nullified by React
      // before onBlur fires when onFocusItem triggers a re-render that unmounts this input.
      saveEdit(before.trim(), { allowEmpty: true })
      // When there's text on the right, this is a true split: the new item below
      // adopts the current item's children (they belong with the text that moved down).
      const newId = onCreateAfter(item.id, parentId ?? null, after, item.type, after !== '')
      onFocusItem(newId, 0)
      return
    }

    // Escape — leave Edit mode (Phase 17). An empty item is removed and the cursor drops to
    // the previous item in Normal mode; a non-empty item is saved and the cursor stays on it
    // (commitEdit → onEditingChange(false) → onExitEdit keeps the indicator).
    if (e.key === 'Escape') {
      e.preventDefault()
      if ((inputRef.current?.value.trim() ?? '') === '') {
        const prevId = cursorAfterDelete(order, item.id)
        onDeleteItem(item.id)
        onSetCursor(prevId)
      } else {
        commitEdit()
      }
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
      const idx = order.indexOf(item.id)
      const prevId = idx > 0 ? order[idx - 1] : null
      onDeleteItem(item.id)
      onFocusItem(prevId)
      return
    }

    // Backspace at start of non-empty item — merge text into the previous item.
    // Blocks don't merge: a block title isn't list text.
    if (
      !isBlock &&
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
      const idx = order.indexOf(item.id)
      if (idx === -1) return
      const next = e.key === 'ArrowUp' ? idx - 1 : idx + 1
      if (next >= 0 && next < order.length) onFocusItem(order[next])
      else if (e.key === 'ArrowUp' && area === 'day' && idx === 0) onRevealAnytime()
      return
    }
  }

  // Live prefix pipeline: type conversion (+ state marks for non-blocks) → priority → time.
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const { stripped, newType, markDone, markUndone, markDoing } = stripPrefix(e.target.value)
    if (newType !== null) {
      if (newType !== item.type) onConvertType(item.id, newType)
      if (!isBlock) {
        if (markDone && item.state !== 'done') onToggleDone(item.id)
        if (markUndone && item.state === 'done') onToggleDone(item.id)
        if (markDoing && item.state !== 'doing') onSetItemState(item.id, 'doing')
      }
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
    // `+ ` links this item to the one above; `0+ ` unlinks. The prefix is consumed, not typed.
    const lp = extractLinkPrefix(e.target.value)
    if (lp) {
      onSetLinked(item.id, lp.linked)
      e.target.value = e.target.value.slice(lp.linked ? 2 : 3)
    }
  }

  // Actions for the on-screen edit toolbar (EditKeyboardBar). Each mirrors an existing
  // keyboard shortcut but is triggered by a pointer tap. The bar's buttons preventDefault on
  // pointerdown so the text input keeps focus (and the mobile keyboard stays open); because
  // focus never leaves, onBlur/commitEdit don't fire on their own, so these call the store
  // directly and re-focus the item — same recipe as the corresponding key handlers above.
  const barActions = {
    // Mirror Cmd+Shift+↑/↓: no commitEdit — the item keeps its React key, so reordering
    // moves the DOM node without remounting the input, preserving typed-but-unsaved text.
    // isMovingRef guards the transient blur that reordering can emit.
    moveUp: () => { isMovingRef.current = true; onMoveItemSibling(item.id, 'up'); onFocusItem(item.id) },
    moveDown: () => { isMovingRef.current = true; onMoveItemSibling(item.id, 'down'); onFocusItem(item.id) },
    // Mirror Tab / Shift-Tab: commit first (indent/dedent reparents), then re-enter editing.
    indent: () => { commitEdit(); onIndentItem(item.id); onFocusItem(item.id) },
    dedent: () => { commitEdit(); onDedentItem(item.id); onFocusItem(item.id) },
    // Dismiss: blur the input, which fires commitEdit → onEditingChange(false) and closes
    // the software keyboard.
    done: () => { inputRef.current?.blur() },
  }

  // Click/pointerdown pair for the text area: modifier-click selects (range/pair) without
  // entering edit mode; a plain click starts editing.
  const textClickProps = {
    onPointerDown: (e: React.PointerEvent) => {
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
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation()
      if (modifierSelectRef.current) { modifierSelectRef.current = false; return }
      if (!isEditing) onEditingChange(true)
    },
  }

  return {
    inputRef, timeFieldRef,
    wantsToEditTime, setWantsToEditTime, focusTimeField, returnFocusToText,
    commitEdit, handleKeyDown, handleChange, textClickProps, barActions,
  }
}
