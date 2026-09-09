// W6: the multi-select action bar — fixed to the bottom while a selection is active.
// Every action consumes the whole selection (in visual order) and exits the mode.
import { useState } from 'react'
import { addDaysISO, todayISO } from 'hissycal-shared'
import type { WebStore } from './store'

export default function SelectionBar({ store, inboxMode, orderedIds, onClear }: {
  store: WebStore
  inboxMode: boolean
  orderedIds: string[] // the selection, already in visual row order
  onClear: () => void
}) {
  const [rescheduling, setRescheduling] = useState(false)
  const [dateInput, setDateInput] = useState('')
  const n = orderedIds.length

  const consume = (next: typeof store.state) => {
    store.commit(next)
    onClear()
  }

  const today = todayISO()
  const rescheduleTargets = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDaysISO(today, 1) },
    { label: '+2 days', date: addDaysISO(today, 2) },
    { label: '+1 week', date: addDaysISO(today, 7) },
  ]

  return (
    <div className="selection-bar">
      {rescheduling ? (
        <div className="chip-row">
          <span className="selection-count">{n} → </span>
          {rescheduleTargets.map(t => (
            <button key={t.label} className="chip"
              onClick={() => consume(store.ops.bulkMoveToDate(store.state, orderedIds, t.date))}>
              {t.label}
            </button>
          ))}
          <input type="date" className="sheet-date" value={dateInput}
            onChange={e => {
              setDateInput(e.target.value)
              if (e.target.value) consume(store.ops.bulkMoveToDate(store.state, orderedIds, e.target.value))
            }} />
          <button className="chip" onClick={() => setRescheduling(false)}>Back</button>
        </div>
      ) : (
        <div className="chip-row">
          <span className="selection-count">{n} selected</span>
          <button className="chip" onClick={() => consume(store.ops.bulkMarkDone(store.state, orderedIds))}>
            ✓ Done
          </button>
          <button className="chip" onClick={() => setRescheduling(true)}>Re-schedule…</button>
          {inboxMode ? (
            <button className="chip" onClick={() => consume(store.ops.bulkMoveToDate(store.state, orderedIds, today))}>
              Move to Today
            </button>
          ) : (
            <button className="chip" onClick={() => consume(store.ops.bulkMoveToInbox(store.state, orderedIds))}>
              Move to Inbox
            </button>
          )}
          <button className="chip" onClick={() => consume(store.ops.bulkDuplicate(store.state, orderedIds))}>
            Duplicate
          </button>
          <button className="chip chip-danger"
            onClick={() => {
              if (confirm(`Delete ${n} item${n === 1 ? '' : 's'}?`)) {
                consume(store.ops.bulkDelete(store.state, orderedIds))
              }
            }}>
            Delete
          </button>
          <span style={{ flex: 1 }} />
          <button className="chip" onClick={onClear}>✕</button>
        </div>
      )}
    </div>
  )
}
