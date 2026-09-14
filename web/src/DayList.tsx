// The interactive band list: inline editing + the keyboard suite (Enter, Tab/Shift+Tab,
// Backspace-merge, Cmd+Shift+↑↓, ↑↓ row nav, Escape), check-off, collapse, hover
// quick-actions, ghost add-rows, and simplified now-indicators.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  currentDivisionId, findItemById, formatTimeCompact, logicalNowMinutes,
  rangeBetween, readDayStartHour, todayISO,
  type AppState, type Band, type DropTarget, type Row,
} from 'hissycal-shared'
import { useBandDrag } from './drag/useBandDrag'
import SelectionBar from './SelectionBar'
import type { WebStore } from './store'

function textOf(state: AppState, id: string): string {
  for (const day of Object.values(state.days)) {
    const f = findItemById(day.items, id)
    if (f) return f.text
  }
  for (const ib of state.inboxes) {
    const f = findItemById(ib.items, id)
    if (f) return f.text
  }
  return ''
}

export default function DayList({ store, bands, inboxMode, onOpenSheet }: {
  store: WebStore
  bands: Band[]
  inboxMode: boolean
  onOpenSheet: (id: string) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const caretRef = useRef<number | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const skipCommitRef = useRef(false)

  const ctx = store.ctxFor(store.state.selectedDate)
  const onCommitDrop = (dragId: string, t: DropTarget) => {
    store.commit(inboxMode
      ? store.ops.applyInboxDrop(store.state, dragId, t)
      : store.ops.applyDayDrop(store.state, ctx, dragId, t))
  }
  const drag = useBandDrag({ bands, onCommit: onCommitDrop })
  const allRows = drag.rows
  const itemIds = useMemo(() => allRows.filter(r => r.kind === 'item').map(r => r.id), [allRows])

  // Live clock for the now-indicators (today only).
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  const isToday = !inboxMode && store.state.selectedDate === todayISO()
  const nowMinutes = logicalNowMinutes(readDayStartHour())
  const currentDiv = isToday ? currentDivisionId(ctx.divisions, nowMinutes) : null

  // W7 multi-select: selection is view state, active iff non-empty. Ids that leave the
  // visible rows (deleted, day/inbox switched, collapsed away) are pruned so the mode
  // can't get stuck on invisible items.
  useEffect(() => {
    setSelected(sel => {
      const pruned = sel.filter(id => itemIds.includes(id))
      return pruned.length === sel.length ? sel : pruned
    })
  }, [itemIds])

  // Escape exits the mode (the edit input handles its own Escape first).
  useEffect(() => {
    if (selected.length === 0) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) setSelected([])
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [selected.length])

  // Refocus on start-edit AND after structural ops remount the input (indent, move,
  // merge…). Plain typing never re-renders the tree (commits happen on boundaries),
  // so this doesn't fight the caret during normal input.
  useEffect(() => {
    if (editingId === null) return
    const el = inputRef.current
    if (!el) return
    el.focus()
    if (caretRef.current !== null) {
      el.setSelectionRange(caretRef.current, caretRef.current)
      caretRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, store.state])

  const startEdit = (row: Row, caret: number | null = null) => {
    setEditingId(row.id)
    setDraft(row.text)
    caretRef.current = caret
  }

  const findRow = (id: string) => allRows.find(r => r.id === id)

  // Commit the draft. An emptied-out item is deleted (Escape/blur on a blank row).
  const commitText = (opts: { deleteIfEmpty?: boolean } = {}): boolean => {
    if (editingId === null) return false
    const row = findRow(editingId)
    if (!row) return false
    if (draft.trim() === '' && row.text === '' && opts.deleteIfEmpty) {
      store.commit(store.ops.deleteItem(store.state, ctx, editingId))
      return false
    }
    if (draft !== row.text) store.commit(store.ops.updateItemText(store.state, editingId, draft))
    return true
  }

  const stopEdit = () => { setEditingId(null); setDraft('') }

  const toggleSelect = (id: string) => {
    setSelected(sel => sel.includes(id) ? sel.filter(x => x !== id) : [...sel, id])
  }

  // Modifier-click selection, handled at pointerdown — before an active edit input
  // blurs — so the edited item can seed the selection ("clicking selected it first").
  // Shift extends a range from the last-selected anchor; Ctrl/Cmd toggles the item.
  const modifierSelect = (row: Row, isRange: boolean) => {
    window.getSelection()?.removeAllRanges() // no native shift-click text selection
    let seed = selected
    if (editingId !== null && editingId !== row.id) {
      skipCommitRef.current = true
      commitText()
      stopEdit()
      if (!seed.includes(editingId)) seed = [...seed, editingId]
    }
    if (isRange && seed.length > 0) {
      const range = rangeBetween(itemIds, seed[seed.length - 1], row.id)
      setSelected([...new Set([...seed, ...range])])
    } else if (seed.includes(row.id)) {
      setSelected(seed.filter(x => x !== row.id))
    } else {
      setSelected([...seed, row.id])
    }
  }

  const editNeighbor = (dir: 'up' | 'down') => {
    if (editingId === null) return
    const i = itemIds.indexOf(editingId)
    const ni = dir === 'up' ? i - 1 : i + 1
    if (ni < 0 || ni >= itemIds.length) return
    const row = findRow(itemIds[ni])
    if (row) { skipCommitRef.current = true; commitText(); startEdit(row) }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (editingId === null) return
    const input = e.currentTarget
    if (e.key === 'Enter') {
      e.preventDefault()
      const caret = input.selectionStart ?? draft.length
      const after = draft.slice(caret).trim()
      if (caret === 0 && draft !== '') {
        // Enter at the very start: commit the draft, then a blank sibling above —
        // this item (text + children) stays intact, pushed down; focus the blank.
        const base = store.ops.updateItemText(store.state, editingId, draft)
        const { state, newId } = store.ops.createItemBefore(base, ctx, editingId)
        store.commit(state)
        skipCommitRef.current = true
        setEditingId(newId)
        setDraft('')
        caretRef.current = 0
      } else if (after !== '') {
        // Mid-text split: the suffix + this item's children move down to the new
        // sibling; caret lands at 0 so an accidental split undoes with Backspace.
        const { state, newId } = store.ops.splitItem(store.state, ctx, editingId, draft.slice(0, caret).trim(), after)
        store.commit(state)
        skipCommitRef.current = true
        setEditingId(newId)
        setDraft(after)
        caretRef.current = 0
      } else {
        // Commit the draft and open a fresh empty sibling below — one composed commit.
        const base = store.ops.updateItemText(store.state, editingId, draft)
        const { state, newId } = store.ops.createItemAfter(base, ctx, editingId)
        store.commit(state)
        skipCommitRef.current = true
        setEditingId(newId)
        setDraft('')
        caretRef.current = 0
      }
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const base = store.ops.updateItemText(store.state, editingId, draft)
      store.commit(e.shiftKey ? store.ops.dedentItem(base, ctx, editingId) : store.ops.indentItem(base, ctx, editingId))
      caretRef.current = input.selectionStart
    } else if (e.key === 'Backspace' && input.selectionStart === 0 && input.selectionEnd === 0) {
      e.preventDefault()
      if (draft === '') {
        const i = itemIds.indexOf(editingId)
        store.commit(store.ops.deleteItem(store.state, ctx, editingId))
        skipCommitRef.current = true
        const prev = i > 0 ? findRow(itemIds[i - 1]) : null
        if (prev) startEdit(prev)
        else stopEdit()
      } else {
        const base = store.ops.updateItemText(store.state, editingId, draft)
        const merged = store.ops.mergeIntoPrev(base, ctx, editingId)
        if (merged) {
          store.commit(merged.state)
          skipCommitRef.current = true
          setEditingId(merged.focusId)
          setDraft(textOf(merged.state, merged.focusId))
          caretRef.current = merged.caret
        }
      }
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.metaKey && e.shiftKey) {
      e.preventDefault()
      const base = store.ops.updateItemText(store.state, editingId, draft)
      store.commit(store.ops.moveItemSibling(base, ctx, editingId, e.key === 'ArrowUp' ? 'up' : 'down'))
      caretRef.current = input.selectionStart
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      editNeighbor(e.key === 'ArrowUp' ? 'up' : 'down')
    } else if (e.key === 'Escape') {
      e.preventDefault()
      commitText({ deleteIfEmpty: true })
      stopEdit()
    }
  }

  const onBlur = () => {
    if (skipCommitRef.current) { skipCommitRef.current = false; return }
    commitText({ deleteIfEmpty: true })
    stopEdit()
  }

  // Multi-line paste: the first line merges into the draft at the caret; the rest
  // become new items after this one (indentation nests — see createItemsAfter).
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (editingId === null) return
    const pasted = e.clipboardData.getData('text/plain')
    if (!/[\r\n]/.test(pasted)) return
    e.preventDefault()
    const input = e.currentTarget
    const lines = pasted.split(/\r\n?|\n/).filter(l => l.trim() !== '')
    if (lines.length === 0) return
    const selStart = input.selectionStart ?? draft.length
    const selEnd = input.selectionEnd ?? selStart
    const [first, ...rest] = lines
    const merged = draft.slice(0, selStart) + first.trim() + draft.slice(selEnd)
    if (rest.length === 0) {
      setDraft(merged)
      const caret = selStart + first.trim().length
      requestAnimationFrame(() => input.setSelectionRange(caret, caret))
      return
    }
    const base = store.ops.updateItemText(store.state, editingId, merged)
    const { state, lastId } = store.ops.createItemsAfter(base, ctx, editingId, rest, store.ops.indentWidth(first))
    store.commit(state)
    skipCommitRef.current = true
    setEditingId(lastId)
    const lastText = textOf(state, lastId)
    setDraft(lastText)
    caretRef.current = lastText.length
  }

  const ghostAdd = (band: Band) => {
    const target = inboxMode ? 'inbox' : band.id
    const { state, newId } = store.ops.createItemInBand(store.state, ctx, target)
    store.commit(state)
    skipCommitRef.current = true
    setEditingId(newId)
    setDraft('')
    caretRef.current = 0
  }

  // Band status for header styling (dim past, glow current).
  const bandStatus = (bandId: string) => {
    const isCurrent = currentDiv !== null && bandId === currentDiv
    const isPast = isToday && !inboxMode && bandId !== 'anytime' && !isCurrent
      && (ctx.divisions.find(d => d.id === bandId)?.endMinutes ?? Infinity) <= nowMinutes
    return { isCurrent, isPast }
  }

  // Render the engine's flat rows directly (indices must match the drag engine's),
  // inserting each band's ghost-add row right before the next band header.
  const out: React.ReactNode[] = []
  let currentBand: Band | null = null
  const flushGhost = () => {
    if (currentBand) {
      const band = currentBand
      out.push(<button key={`ghost-${band.id}`} className="ghost-add" onClick={() => ghostAdd(band)}>＋</button>)
    }
  }
  drag.rows.forEach((row, index) => {
    if (row.kind === 'division') {
      flushGhost()
      currentBand = bands.find(b => b.id === row.id) ?? null
      const { isCurrent, isPast } = bandStatus(row.id)
      out.push(
        <div
          key={row.id}
          ref={drag.registerRow(row.id)}
          className={`division-row ${isCurrent ? 'division-current' : ''} ${isPast ? 'band-past' : ''}`}
        >
          <span className="division-label" style={{ color: row.color }}>
            {row.text.toUpperCase()}
            {isCurrent && <span className="division-clock"> · {formatClock()}</span>}
          </span>
          <span className="division-rule" style={{ background: row.color }} />
        </div>,
      )
    } else {
      const { isPast } = bandStatus(row.bandId)
      out.push(
        <ItemRow
          key={row.id} row={row} store={store} inboxMode={inboxMode}
          dimmed={isPast} rowRef={drag.registerRow(row.id)}
          onPointerDown={e => {
            // Modifier-clicks select (at pointerdown, before an edit input blurs) and
            // never arm a drag; everything else keeps the normal drag/edit path.
            if ((e.shiftKey || e.ctrlKey || e.metaKey)
              && !(e.target as HTMLElement).closest('input, button, a')) {
              e.preventDefault()
              modifierSelect(row, e.shiftKey)
              return
            }
            drag.onRowPointerDown(row, index)(e)
          }}
          editing={editingId === row.id} draft={draft} inputRef={inputRef}
          selected={selected.includes(row.id)} selectMode={selected.length > 0}
          onToggleSelect={() => toggleSelect(row.id)}
          onStartEdit={caret => startEdit(row, caret)}
          onDraft={setDraft} onKeyDown={onKeyDown} onBlur={onBlur} onPaste={onPaste}
          onOpenSheet={() => {
            if (editingId === row.id) {
              const kept = commitText({ deleteIfEmpty: true })
              stopEdit()
              if (!kept) return
            }
            onOpenSheet(row.id)
          }}
        />,
      )
    }
  })
  flushGhost()

  return (
    <>
      <main className={selected.length > 0 ? 'selecting' : undefined}>{out}</main>
      {selected.length > 0 && (
        <SelectionBar
          store={store} inboxMode={inboxMode}
          orderedIds={itemIds.filter(id => selected.includes(id))}
          onClear={() => setSelected([])}
        />
      )}
    </>
  )
}

function formatClock(): string {
  const d = new Date()
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
}

function ItemRow({ row, store, inboxMode, dimmed, rowRef, onPointerDown, editing, draft, inputRef, selected, selectMode, onToggleSelect, onStartEdit, onDraft, onKeyDown, onBlur, onPaste, onOpenSheet }: {
  row: Row
  store: WebStore
  inboxMode: boolean
  dimmed: boolean
  rowRef: (el: HTMLElement | null) => void
  onPointerDown: (e: React.PointerEvent) => void
  editing: boolean
  draft: string
  inputRef: React.MutableRefObject<HTMLInputElement | null>
  selected: boolean
  selectMode: boolean
  onToggleSelect: () => void
  onStartEdit: (caret: number | null) => void
  onDraft: (v: string) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void
  onBlur: () => void
  onPaste: (e: React.ClipboardEvent<HTMLInputElement>) => void
  onOpenSheet: () => void
}) {
  const done = row.state === 'done' || row.state === 'cancelled'
  const timeLabel = row.startTime
    ? formatTimeCompact(row.startTime) + (row.endTime ? `–${formatTimeCompact(row.endTime)}` : '')
    : row.endTime ? `–${formatTimeCompact(row.endTime)}` : ''
  return (
    <div
      className={`item-row ${dimmed ? 'band-past' : ''} ${selected ? 'item-selected' : ''}`}
      ref={rowRef}
      onPointerDown={onPointerDown}
      style={{ paddingLeft: Math.min(row.depth, 4) * 22 }}
    >
      {row.type === 'block' ? (
        <span className="block-bar" style={{ background: row.color }} />
      ) : row.type === 'note' ? (
        <span className="note-dash" />
      ) : (
        <button
          className={`ring ${done ? 'ring-done' : ''} ${row.state === 'doing' ? 'ring-doing' : ''}`}
          onMouseDown={e => e.preventDefault()}
          onClick={() => store.commit(store.ops.toggleItemState(store.state, row.id))}
        >
          {row.state === 'done' ? '✓' : row.state === 'cancelled' ? '×' : row.state === 'doing' ? <span className="ring-dot" /> : ''}
        </button>
      )}
      {(row.priority ?? 0) > 0 && !editing && <span className="priority">{'!'.repeat(row.priority ?? 0)}</span>}
      {editing ? (
        <input
          ref={inputRef}
          className={`text-input ${row.type === 'block' ? 'text-block' : ''}`}
          value={draft}
          onChange={e => onDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          onPaste={onPaste}
          placeholder="task · # block · - note · ! · 3pm"
        />
      ) : (
        <span
          className={`text ${row.type === 'block' ? 'text-block' : ''} ${done ? 'text-done' : ''}`}
          onClick={e => {
            // Modifier-clicks were consumed at pointerdown; while a selection is
            // active a plain click toggles membership, otherwise it opens the edit.
            if (e.shiftKey || e.ctrlKey || e.metaKey) return
            if (selectMode) onToggleSelect()
            else onStartEdit(null)
          }}
        >
          {row.text || <span className="text-empty">…</span>}
        </span>
      )}
      <span className={`row-actions ${editing ? 'row-actions-editing' : ''}`}>
        {!editing && !inboxMode && (
          <button onMouseDown={e => e.preventDefault()} title="Move to Inbox"
            onClick={() => store.commit(store.ops.moveToInbox(store.state, row.id))}>Inbox</button>
        )}
        {!editing && inboxMode && (
          <button onMouseDown={e => e.preventDefault()} title="Move to Today"
            onClick={() => store.commit(store.ops.moveToDate(store.state, row.id, todayISO()))}>Today</button>
        )}
        <button onMouseDown={e => e.preventDefault()} title="Open sheet" onClick={onOpenSheet}>⋯</button>
      </span>
      {timeLabel && !editing && <span className="time">{timeLabel}</span>}
      {row.childCount > 0 && (
        <button className="chevron" onMouseDown={e => e.preventDefault()}
          onClick={() => store.toggleExpandedLocal(row.id)}>
          {row.collapsed ? '▸' : '▾'}
        </button>
      )}
    </div>
  )
}
