import { useRef, useEffect } from 'react'
import type { CalendarItem, ItemState, ItemType } from '../types'
import { useItemCallbacks } from '../context/ItemCallbacks'

interface Props {
  item: CalendarItem
  area: 'day' | 'holding'
  onClose: () => void
  onReschedule: () => void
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

function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function ItemMenu({ item, area, onClose, onReschedule }: Props) {
  const {
    onSetItemState, onConvertType, onMoveToHolding, onReschedule: onRescheduleTo, onDeleteItem,
    selectedItemIds, onToggleSelected, onMoveSelectedToHolding, onMoveSelectedToToday,
  } = useItemCallbacks()
  // When this item is part of the selection, the move actions consume the whole selection.
  const inSelection = selectedItemIds.has(item.id)
  const moveLabel = (dest: string) =>
    inSelection && selectedItemIds.size > 1 ? `Move ${selectedItemIds.size} items to ${dest}` : `Move to ${dest}`
  const menuRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onCloseRef.current()
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [])

  return (
    <div
      ref={menuRef}
      className="absolute left-0 top-full mt-1 z-50 bg-white rounded-lg shadow-lg border border-slate-200 py-1"
      style={{ minWidth: 230 }}
      onPointerDown={e => e.stopPropagation()}
    >
      {/* Type picker */}
      <div className="flex gap-1 px-2 pt-1 pb-1.5">
        {TYPE_OPTIONS.map(({ type, bullet, label }) => (
          <button
            key={type}
            onClick={() => { onConvertType(item.id, type); onClose() }}
            className={`flex-1 flex items-center justify-center gap-1 py-0.5 rounded text-xs transition-colors
              ${item.type === type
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
            onClick={() => { onSetItemState(item.id, state); onClose() }}
            className={`flex-1 flex items-center justify-center gap-1 py-0.5 rounded text-xs whitespace-nowrap transition-colors
              ${item.state === state
                ? 'bg-slate-100 text-slate-700 font-medium'
                : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`}
          >
            <span>{bullet}</span>
            <span>{label}</span>
          </button>
        ))}
      </div>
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
      {/* Re-schedule — opens a modal owned by the parent row (survives this menu closing). */}
      <button
        onClick={() => { onReschedule(); onClose() }}
        className="w-full flex items-center px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
      >
        Re-schedule…
      </button>
      <div className="h-px bg-slate-100 mx-2" />
      {/* Delete — no confirmation. */}
      <button
        onClick={() => { onDeleteItem(item.id); onClose() }}
        className="w-full flex items-center px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
      >
        Delete
      </button>
    </div>
  )
}
