// W3 (#13): Vacuum, reimagined — not an inbox dump but a right-here-right-now review.
// One unfinished past item at a time, with its day and ancestry, and four fates:
// Schedule (today/tomorrow/picked date), Move to Inbox, Already Done, Cancel — the
// last two mark the item but leave it on its original day and tree.
import { useMemo, useState } from 'react'
import { addDaysISO, todayISO } from 'hissycal-shared'
import { collectVacuumCandidates } from './ops'
import type { WebStore } from './store'

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export default function VacuumModal({ store, onClose }: {
  store: WebStore
  onClose: () => void
}) {
  // The queue is fixed at open; each action advances. (Items acted on disappear from
  // a future re-open anyway once done/cancelled/moved.)
  const [queue] = useState(() => collectVacuumCandidates(store.state, store.state.selectedDate))
  const [index, setIndex] = useState(0)
  const [dateInput, setDateInput] = useState('')

  const current = queue[index]
  const today = useMemo(() => todayISO(store.settings?.dayStartHour), [store.settings])

  const advance = () => {
    setDateInput('')
    setIndex(i => i + 1)
  }

  const schedule = (date: string) => {
    store.commit(store.ops.moveToDate(store.state, current.id, date))
    advance()
  }
  const toInbox = () => {
    store.commit(store.ops.moveToInbox(store.state, current.id))
    advance()
  }
  const markState = (state: 'done' | 'cancelled') => {
    store.commit(store.ops.setItemField(store.state, current.id, it => { it.state = state }))
    advance()
  }

  return (
    <div className="sheet-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sheet vacuum-sheet">
        {current ? (
          <>
            <div className="vacuum-progress">Reviewing {index + 1} of {queue.length}</div>
            <div className="vacuum-card">
              <div className="vacuum-date">{formatDate(current.date)}</div>
              {current.path.length > 0 && (
                <div className="vacuum-path">{current.path.join(' › ')} ›</div>
              )}
              <div className="vacuum-text">{current.text || '(untitled)'}</div>
            </div>
            <div className="chip-row">
              <span className="chip-label">Schedule</span>
              <button className="chip" onClick={() => schedule(today)}>Today</button>
              <button className="chip" onClick={() => schedule(addDaysISO(today, 1))}>Tomorrow</button>
              <input type="date" className="sheet-date" value={dateInput}
                onChange={e => { setDateInput(e.target.value); if (e.target.value) schedule(e.target.value) }} />
            </div>
            <div className="chip-row">
              <button className="chip" onClick={toInbox}>Move to Inbox</button>
              <button className="chip" onClick={() => markState('done')}>Already Done</button>
              <button className="chip" onClick={() => markState('cancelled')}>Cancel it</button>
              <span style={{ flex: 1 }} />
              <button className="chip" onClick={advance}>Skip</button>
            </div>
          </>
        ) : (
          <>
            <div className="vacuum-done">
              {queue.length === 0 ? 'Nothing to review — all clear.' : 'All reviewed. Clean slate. ✨'}
            </div>
            <div className="chip-row sheet-footer">
              <span style={{ flex: 1 }} />
              <button className="chip chip-primary" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
