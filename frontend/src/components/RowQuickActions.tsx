import type { CalendarItem } from '../types'
import { todayISO } from '../utils'
import { useItemCallbacks } from '../context/ItemCallbacks'

interface Props {
  item: CalendarItem
  area: 'day' | 'holding'
  onReschedule: () => void   // opens the RescheduleModal owned by the parent row
}

// Hover-revealed quick actions pinned beside the row's right-edge time cluster:
// move to Inbox (or to Today when the item already lives in the Inbox) and Re-schedule.
// Shared by ItemRow and BlockItem so both surfaces stay in parity.
export default function RowQuickActions({ item, area, onReschedule }: Props) {
  const { onMoveToHolding, onReschedule: onRescheduleTo } = useItemCallbacks()
  return (
    <div className="flex-shrink-0 flex items-center opacity-0 group-hover/row:opacity-100 transition-opacity">
      <button
        onPointerDown={e => e.stopPropagation()}
        onClick={e => {
          e.stopPropagation()
          if (area === 'holding') onRescheduleTo(item.id, todayISO())
          else onMoveToHolding(item.id)
        }}
        className="text-slate-400 hover:text-slate-600 rounded p-0.5 leading-none"
        title={area === 'holding' ? 'Move to Today' : 'Move to Inbox'}
      >
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 9v3A1.5 1.5 0 004 13.5h8a1.5 1.5 0 001.5-1.5V9" />
          <path d="M2.5 9h3l1 1.5h3l1-1.5h3" />
          {area === 'holding'
            ? <path d="M8 7V2.5M6 4.5l2-2 2 2" />
            : <path d="M8 2.5V7M6 5l2 2 2-2" />}
        </svg>
      </button>
      <button
        onPointerDown={e => e.stopPropagation()}
        onClick={e => { e.stopPropagation(); onReschedule() }}
        className="text-slate-400 hover:text-slate-600 rounded p-0.5 leading-none"
        title="Re-schedule"
      >
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2.5" y="3" width="11" height="10.5" rx="1.5" />
          <path d="M2.5 6.5h11" />
          <path d="M5.5 1.5V4M10.5 1.5V4" />
        </svg>
      </button>
    </div>
  )
}
