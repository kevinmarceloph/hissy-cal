import { useRef, useEffect, useState, useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { CalendarItem, ItemState, ItemType, Priority } from '../types'
import { todayISO } from '../utils'
import { useItemCallbacks } from '../context/ItemCallbacks'

interface Props {
  item: CalendarItem
  area: 'day' | 'holding'
  // The trigger element the menu hangs off. The menu is portaled to <body> and
  // positioned against this rect, so it escapes any ancestor stacking context
  // (e.g. the soft theme's filtered .past-division, which would otherwise clip it).
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
  onReschedule: () => void
  onShowHistory: () => void
}

const TYPE_OPTIONS: { type: ItemType; bullet: string; label: string }[] = [
  { type: 'task',  bullet: '●', label: 'Task'  },
  { type: 'note',  bullet: '–', label: 'Note'  },
  { type: 'block', bullet: '#', label: 'Block' },
]

const STATE_OPTIONS: { state: ItemState; bullet: string; label: string }[] = [
  { state: 'todo',      bullet: '○', label: 'Todo'      },
  { state: 'doing',     bullet: '◑', label: 'Doing'     },
  { state: 'done',      bullet: '✓', label: 'Done'      },
  { state: 'cancelled', bullet: '✕', label: 'Cancelled' },
]

// Priority 0–3, matching the `! `/`!! `/`!!! `/`0! ` text prefixes and the row badge.
const PRIORITY_OPTIONS: { priority: Priority; label: string; color?: string }[] = [
  { priority: 0, label: 'None' },
  { priority: 1, label: '!',    color: '#f97316' },
  { priority: 2, label: '!!',   color: '#ef4444' },
  { priority: 3, label: '!!!',  color: '#dc2626' },
]

export default function ItemMenu({ item, area, anchorRef, onClose, onReschedule, onShowHistory }: Props) {
  const {
    onSetItemState, onConvertType, onSetPriority, onMoveToHolding, onReschedule: onRescheduleTo, onDeleteItem,
    onSetLinked, selectedItemIds, onToggleSelected, onMoveSelectedToHolding, onMoveSelectedToToday,
    onDeleteSelected, onSetStateForSelected, onConvertTypeForSelected, onSetPriorityForSelected,
  } = useItemCallbacks()
  // When this item is part of the selection, every applicable action consumes the whole
  // selection. `multi` gates label pluralization + hides the inherently single-item rows.
  const inSelection = selectedItemIds.has(item.id)
  const multi = inSelection && selectedItemIds.size > 1
  const withCount = (verb: string, tail = '') =>
    multi ? `${verb} ${selectedItemIds.size} items${tail}` : `${verb}${tail}`
  const moveLabel = (dest: string) =>
    multi ? `Move ${selectedItemIds.size} items to ${dest}` : `Move to ${dest}`
  const menuRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  // Hidden until measured so the open-up flip can't flash in the wrong place.
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const anchor = anchorRef.current
    const menu = menuRef.current
    if (!anchor || !menu) return
    const a = anchor.getBoundingClientRect()
    const gap = 4
    const h = menu.offsetHeight
    // Open downward from the anchor's left edge. Only flip above when there isn't
    // room below AND there is room above — otherwise downward is the safer default.
    const roomBelow = window.innerHeight - a.bottom
    const flipUp = roomBelow < h + gap && a.top > h + gap
    setPos({ left: a.left, top: flipUp ? a.top - gap - h : a.bottom + gap })
  }, [anchorRef])

  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      const t = e.target as Node
      if (menuRef.current?.contains(t)) return
      // Clicks on the trigger are handled by its own toggle — don't double-fire.
      if (anchorRef.current?.contains(t)) return
      onCloseRef.current()
    }
    // The menu is fixed-positioned, so any scroll would strand it — close instead.
    function handleScroll() { onCloseRef.current() }
    document.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', handleScroll)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', handleScroll)
    }
  }, [anchorRef])

  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-50 bg-white rounded-lg shadow-lg border border-slate-200 py-1"
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, minWidth: 230, visibility: pos ? 'visible' : 'hidden' }}
      onPointerDown={e => e.stopPropagation()}
    >
      {/* Type picker */}
      <div className="flex gap-1 px-2 pt-1 pb-1.5">
        {TYPE_OPTIONS.map(({ type, bullet, label }) => (
          <button
            key={type}
            onClick={() => { inSelection ? onConvertTypeForSelected(type) : onConvertType(item.id, type); onClose() }}
            className={`flex-1 flex items-center justify-center gap-1 py-0.5 rounded text-xs transition-colors
              ${!multi && item.type === type
                ? 'bg-slate-100 text-slate-700 font-medium'
                : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`}
          >
            <span>{bullet}</span>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="h-px bg-slate-100 mx-2" />
      {/* State picker — Todo / Doing (in progress) / Done */}
      <div className="flex gap-1 px-2 pt-1.5 pb-1.5">
        {STATE_OPTIONS.map(({ state, bullet, label }) => (
          <button
            key={state}
            onClick={() => { inSelection ? onSetStateForSelected(state) : onSetItemState(item.id, state); onClose() }}
            className={`flex-1 flex items-center justify-center gap-1 py-0.5 rounded text-xs whitespace-nowrap transition-colors
              ${!multi && item.state === state
                ? 'bg-slate-100 text-slate-700 font-medium'
                : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`}
          >
            <span>{bullet}</span>
            <span>{label}</span>
          </button>
        ))}
      </div>
      <div className="h-px bg-slate-100 mx-2" />
      {/* Priority picker — None / ! / !! / !!!. Bulk when this item is part of the selection. */}
      <div className="flex gap-1 px-2 pt-1.5 pb-1.5">
        {PRIORITY_OPTIONS.map(({ priority, label, color }) => (
          <button
            key={priority}
            onClick={() => { inSelection ? onSetPriorityForSelected(priority) : onSetPriority(item.id, priority); onClose() }}
            title={priority === 0 ? 'No priority' : `Priority ${label}`}
            className={`flex-1 flex items-center justify-center py-0.5 rounded text-xs font-bold whitespace-nowrap transition-colors
              ${!multi && item.priority === priority
                ? 'bg-slate-100 font-medium'
                : 'hover:bg-slate-50'}`}
            style={{ color: color ?? (!multi && item.priority === priority ? '#334155' : '#94a3b8') }}
          >
            {label}
          </button>
        ))}
      </div>
      {/* Link to / unlink from the sibling above — a single-item, sibling-relative action, so
          it's hidden while a multi-item selection is active. A linked item stays greyed (locked)
          until that elder is completed or cancelled. */}
      {!multi && (
        <button
          onClick={() => { onSetLinked(item.id, !item.linked); onClose() }}
          className="w-full flex items-center px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
        >
          {item.linked ? 'Unlink from above' : 'Link to above'}
        </button>
      )}
      {/* Select multiple — starts (or extends) the multi-select mode with this item.
          Blocks participate too: their accent line acts as the selection bullet. */}
      {!inSelection && (
        <button
          onClick={() => { onToggleSelected(item.id); onClose() }}
          className="w-full flex items-center px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
        >
          Select multiple
        </button>
      )}
      {/* Move to Inbox (scheduled item) / Move to Today (Inbox item). When this item is
          selected, the action moves the entire selection. */}
      {area === 'holding' ? (
        <button
          onClick={() => { inSelection ? onMoveSelectedToToday() : onRescheduleTo(item.id, todayISO()); onClose() }}
          className="w-full flex items-center px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
        >
          {moveLabel('Today')}
        </button>
      ) : (
        <button
          onClick={() => { inSelection ? onMoveSelectedToHolding() : onMoveToHolding(item.id); onClose() }}
          className="w-full flex items-center px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
        >
          {moveLabel('Inbox')}
        </button>
      )}
      {/* Re-schedule — opens a modal owned by the parent row (survives this menu closing). When
          this item is part of the selection, the modal reschedules the whole selection. */}
      <button
        onClick={() => { onReschedule(); onClose() }}
        className="w-full flex items-center px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
      >
        {withCount('Re-schedule', '…')}
      </button>
      {/* History — read-only per-item provenance log (Phase 21); hidden while a multi-item
          selection is active since it targets one item. */}
      {!multi && (
        <button
          onClick={() => { onShowHistory(); onClose() }}
          className="w-full flex items-center px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
        >
          History…
        </button>
      )}
      <div className="h-px bg-slate-100 mx-2" />
      {/* Delete — no confirmation. Deletes the whole selection when this item is part of it. */}
      <button
        onClick={() => { inSelection ? onDeleteSelected() : onDeleteItem(item.id); onClose() }}
        className="w-full flex items-center px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
      >
        {withCount('Delete')}
      </button>
    </div>,
    document.body,
  )
}
