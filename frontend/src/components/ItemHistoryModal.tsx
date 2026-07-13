import { createPortal } from 'react-dom'
import type { CalendarItem, HistoryEntry, HistoryLocation } from '../types'
import { useItemCallbacks } from '../context/ItemCallbacks'

interface Props {
  item: CalendarItem
  onClose: () => void
}

function formatWhen(at: string): string {
  return new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function formatDate(iso: string): string {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

function locationLabel(loc: HistoryLocation | undefined, divisionsForDate: (date: string) => { id: string; name: string }[]): string {
  if (!loc) return 'nowhere'
  if (loc.kind === 'inbox') return loc.inboxName
  const divisionName = loc.division ? divisionsForDate(loc.date).find(d => d.id === loc.division)?.name : undefined
  return divisionName ? `${formatDate(loc.date)} · ${divisionName}` : formatDate(loc.date)
}

function describe(entry: HistoryEntry, divisionsForDate: (date: string) => { id: string; name: string }[]): string {
  if (entry.type === 'created') return 'Created'
  if (entry.type === 'vacuumed') return `Vacuumed from ${locationLabel(entry.from, divisionsForDate)}`
  return `Moved: ${locationLabel(entry.from, divisionsForDate)} → ${locationLabel(entry.to, divisionsForDate)}`
}

// Read-only provenance log (Phase 21) — created + day/inbox-identity-changing moves only,
// not a full field-edit audit trail (see HistoryEntry in types.ts). Portaled/centered like
// RescheduleModal, but purely informational: no actions, just a chronological list.
export default function ItemHistoryModal({ item, onClose }: Props) {
  const { divisionsForDate } = useItemCallbacks()
  const entries = item.history ?? []

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-2xl border border-slate-200 w-[380px] max-h-[70vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
        onPointerDown={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 sticky top-0 bg-white">
          <h2 className="text-sm font-semibold text-slate-800">History</h2>
          <button onClick={onClose} className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-400 text-lg leading-none">×</button>
        </div>

        <div className="px-5 py-2 border-b border-slate-100">
          <p className="text-sm text-slate-600 truncate" title={item.text}>{item.text || '(untitled)'}</p>
        </div>

        <div className="px-5 py-3">
          {entries.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">No history recorded for this item.</p>
          ) : (
            <ol className="space-y-3">
              {entries.map((entry, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-400 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-slate-700">{describe(entry, divisionsForDate)}</p>
                    <p className="text-[11px] text-slate-400 tabular-nums">{formatWhen(entry.at)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
