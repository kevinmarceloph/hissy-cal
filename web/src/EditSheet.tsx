// Desktop edit sheet — the evolution of the old ⋯ item menu, mirroring the mobile
// ItemSheet: text (prefix pipeline on commit), type, state, priority, times,
// re-schedule (chips + calendar date + division), move to inbox, delete.
// Keyboard ↔ sheet parity: everything here is reachable from the keyboard and
// vice versa (W verdict #2).
import { useEffect, useMemo, useState } from 'react'
import {
  addDaysISO, findItemById, formatTimeCompact, minutesToTime, parseTimeString, todayISO,
  type CalendarItem, type ItemState, type ItemType, type Priority,
} from 'hissycal-shared'
import type { WebStore } from './store'

const STATES: { value: ItemState; label: string }[] = [
  { value: 'todo', label: 'To do' }, { value: 'doing', label: 'Doing' },
  { value: 'done', label: 'Done' }, { value: 'cancelled', label: 'Cancelled' },
]
const TYPES: { value: ItemType; label: string }[] = [
  { value: 'task', label: 'Task' }, { value: 'note', label: 'Note' }, { value: 'block', label: 'Block' },
]
const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 0, label: '–' }, { value: 1, label: '!' }, { value: 2, label: '!!' }, { value: 3, label: '!!!' },
]

function findItem(store: WebStore, id: string): CalendarItem | null {
  for (const day of Object.values(store.state.days)) {
    const f = findItemById(day.items, id)
    if (f) return f
  }
  for (const ib of store.state.inboxes) {
    const f = findItemById(ib.items, id)
    if (f) return f
  }
  return null
}

export default function EditSheet({ id, store, onClose }: {
  id: string | null
  store: WebStore
  onClose: () => void
}) {
  const item = id ? findItem(store, id) : null
  const [text, setText] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [dateInput, setDateInput] = useState('')
  const [targetDivision, setTargetDivision] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (!item) return
    setText(item.text)
    setStart(item.startTime ? formatTimeCompact(item.startTime) : '')
    setEnd(item.endTime ? formatTimeCompact(item.endTime) : '')
    setDateInput('')
    setTargetDivision(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const divisions = useMemo(
    () => store.divisionsFor(store.state.selectedDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.state.selectedDate, store.settings],
  )

  useEffect(() => {
    if (!id) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [id, onClose])

  if (!id || !item) return null

  const commitText = () => {
    if (text !== item.text) store.commit(store.ops.updateItemText(store.state, id, text))
  }

  // Empty clears; unparseable leaves the stored value unchanged.
  const commitTimes = () => {
    const s = parseTimeString(start)
    const e = parseTimeString(end)
    store.commit(store.ops.setItemField(store.state, id, it => {
      if (start.trim() === '') delete it.startTime
      else if (s !== null) it.startTime = minutesToTime(s)
      if (end.trim() === '') delete it.endTime
      else if (e !== null) it.endTime = minutesToTime(e)
    }))
  }

  const today = todayISO()
  const rescheduleTargets = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDaysISO(today, 1) },
    { label: '+2 days', date: addDaysISO(today, 2) },
    { label: '+1 week', date: addDaysISO(today, 7) },
  ]

  const reschedule = (date: string) => {
    commitText()
    store.commit(store.ops.moveToDate(store.state, id, date, targetDivision))
    onClose()
  }

  return (
    <div className="sheet-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) { commitText(); onClose() } }}>
      <div className="sheet">
        <input
          className="sheet-text" value={text} onChange={e => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={e => { if (e.key === 'Enter') { commitText(); onClose() } }}
          placeholder="Item text (# block · - note · ! priority · 3pm time)"
        />

        <div className="chip-row">
          <span className="chip-label">Type</span>
          {TYPES.map(t => (
            <button key={t.value} className={`chip ${item.type === t.value ? 'chip-active' : ''}`}
              onClick={() => store.commit(store.ops.setItemField(store.state, id, it => { it.type = t.value }))}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="chip-row">
          <span className="chip-label">State</span>
          {STATES.map(s => (
            <button key={s.value} className={`chip ${item.state === s.value ? 'chip-active' : ''}`}
              onClick={() => store.commit(store.ops.setItemField(store.state, id, it => { it.state = s.value }))}>
              {s.label}
            </button>
          ))}
        </div>

        <div className="chip-row">
          <span className="chip-label">Priority</span>
          {PRIORITIES.map(p => (
            <button key={p.value} className={`chip ${item.priority === p.value ? 'chip-active' : ''}`}
              onClick={() => store.commit(store.ops.setItemField(store.state, id, it => { it.priority = p.value }))}>
              {p.label}
            </button>
          ))}
        </div>

        <div className="chip-row">
          <span className="chip-label">Time</span>
          <input className="sheet-time" value={start} onChange={e => setStart(e.target.value)}
            onBlur={commitTimes} placeholder="start (3pm)" />
          <input className="sheet-time" value={end} onChange={e => setEnd(e.target.value)}
            onBlur={commitTimes} placeholder="end (5pm)" />
        </div>

        <div className="chip-row">
          <span className="chip-label">Division</span>
          <button className={`chip ${targetDivision === 'anytime' ? 'chip-active' : ''}`}
            onClick={() => setTargetDivision(targetDivision === 'anytime' ? undefined : 'anytime')}>
            Anytime
          </button>
          {divisions.map(d => (
            <button key={d.id} className={`chip ${targetDivision === d.id ? 'chip-active' : ''}`}
              style={targetDivision === d.id ? undefined : { color: d.color }}
              onClick={() => setTargetDivision(targetDivision === d.id ? undefined : d.id)}>
              {d.name}
            </button>
          ))}
        </div>

        <div className="chip-row">
          <span className="chip-label">Schedule</span>
          {rescheduleTargets.map(t => (
            <button key={t.label} className="chip" onClick={() => reschedule(t.date)}>{t.label}</button>
          ))}
          <input type="date" className="sheet-date" value={dateInput}
            onChange={e => { setDateInput(e.target.value); if (e.target.value) reschedule(e.target.value) }} />
        </div>

        <div className="chip-row sheet-footer">
          <button className="chip" onClick={() => { commitText(); store.commit(store.ops.moveToInbox(store.state, id)); onClose() }}>
            Move to Inbox
          </button>
          <button className="chip chip-danger"
            onClick={() => {
              store.commit(store.ops.deleteItem(store.state, store.ctxFor(store.state.selectedDate), id))
              onClose()
            }}>
            Delete
          </button>
          <span style={{ flex: 1 }} />
          <button className="chip chip-primary" onClick={() => { commitText(); onClose() }}>Done</button>
        </div>
      </div>
    </div>
  )
}
