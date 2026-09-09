// W3: the settings tree — Sync, day-start hour, division editor (add/remove/reorder/
// rename/recolor/windows), categories editor, and the entry to the Vacuum review.
// Division/category edits accumulate in a local draft and apply as ONE synced settings
// commit; deleting a division in use is confirmed, never silently reassigned.
import { useMemo, useState } from 'react'
import {
  DEFAULT_CATEGORIES, DEFAULT_DAY_START_HOUR, DEFAULT_DIVISIONS,
  formatDivisionMinutes, minutesToTime, newId, parseDivisionTime,
  type CategoryConfig, type DivisionConfig, type SyncedSettings,
} from 'hissycal-shared'
import { collectVacuumCandidates, countDivisionUses } from './ops'
import type { WebConfig, WebStore } from './store'

export default function SettingsPanel({ store, onClose, onOpenVacuum }: {
  store: WebStore
  onClose: () => void
  onOpenVacuum: () => void
}) {
  const base: SyncedSettings = store.settings ?? {
    divisions: DEFAULT_DIVISIONS,
    categories: DEFAULT_CATEGORIES,
    dayStartHour: DEFAULT_DAY_START_HOUR,
  }
  const [divisions, setDivisions] = useState<DivisionConfig[]>(() => structuredClone(base.divisions))
  const [categories, setCategories] = useState<CategoryConfig[]>(() => structuredClone(base.categories))
  const [dayStartHour, setDayStartHour] = useState(base.dayStartHour)
  const [apiUrl, setApiUrl] = useState(store.config.apiUrl)
  const [token, setToken] = useState(store.config.token)

  const vacuumCount = useMemo(
    () => collectVacuumCandidates(store.state, store.state.selectedDate).length,
    [store.state],
  )

  const moveDivision = (i: number, dir: -1 | 1) => {
    const j = i + dir
    if (j < 0 || j >= divisions.length) return
    const next = [...divisions]
    ;[next[i], next[j]] = [next[j], next[i]]
    setDivisions(next)
  }

  const setDiv = (i: number, patch: Partial<DivisionConfig>) => {
    setDivisions(divisions.map((d, k) => (k === i ? { ...d, ...patch } : d)))
  }

  const removeDivision = (i: number) => {
    const division = divisions[i]
    const uses = countDivisionUses(store.state, division.id)
    if (uses > 0 && !window.confirm(
      `${uses} item${uses === 1 ? '' : 's'} reference “${division.name}”. They will fall back to the Anytime band. Delete it?`,
    )) return
    setDivisions(divisions.filter((_, k) => k !== i))
  }

  const setCat = (i: number, patch: Partial<CategoryConfig>) => {
    setCategories(categories.map((c, k) => (k === i ? { ...c, ...patch } : c)))
  }

  const saveSettings = () => {
    store.updateSettings({ divisions, categories, dayStartHour })
    onClose()
  }

  const saveSync = () => {
    const next: WebConfig = { apiUrl: apiUrl.trim().replace(/\/$/, ''), token: token.trim() }
    store.saveConfig(next)
  }

  return (
    <div className="sheet-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="sheet settings-sheet">
        <h2 className="settings-title">Settings</h2>

        <section>
          <h3 className="settings-section">Sync</h3>
          <div className="chip-row">
            <input value={apiUrl} onChange={e => setApiUrl(e.target.value)}
              placeholder="API URL (empty = same origin)" style={{ flex: 1 }} />
            <input value={token} onChange={e => setToken(e.target.value)}
              placeholder="API token" type="password" style={{ flex: 1 }} />
            <button className="chip" onClick={saveSync}>Save & Sync</button>
            <span className={`status status-${store.status}`}>{store.status}</span>
          </div>
        </section>

        <section>
          <h3 className="settings-section">Day starts at</h3>
          <select className="settings-select" value={dayStartHour}
            onChange={e => setDayStartHour(Number(e.target.value))}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>{h}:00</option>
            ))}
          </select>
        </section>

        <section>
          <h3 className="settings-section">Divisions</h3>
          {divisions.map((d, i) => (
            <div key={d.id} className="settings-row-line">
              <input type="color" value={d.color} onChange={e => setDiv(i, { color: e.target.value })} />
              <input className="settings-name" value={d.name}
                onChange={e => setDiv(i, { name: e.target.value })} />
              <TimeCell value={d.startMinutes} onCommit={m => setDiv(i, { startMinutes: m })} />
              <span className="settings-dash">–</span>
              <TimeCell value={d.endMinutes} onCommit={m => setDiv(i, { endMinutes: m })} />
              <button className="settings-icon" onClick={() => moveDivision(i, -1)} title="Move up">↑</button>
              <button className="settings-icon" onClick={() => moveDivision(i, 1)} title="Move down">↓</button>
              <button className="settings-icon settings-danger" onClick={() => removeDivision(i)} title="Delete">×</button>
            </div>
          ))}
          <button className="chip" onClick={() => setDivisions([...divisions, {
            id: newId('div'), name: 'New division', color: '#8b5cf6', startMinutes: 540, endMinutes: 600,
          }])}>＋ Add division</button>
        </section>

        <section>
          <h3 className="settings-section">Categories</h3>
          {categories.map((c, i) => (
            <div key={c.id} className="settings-row-line">
              <input type="color" value={c.color} onChange={e => setCat(i, { color: e.target.value })} />
              <input className="settings-short" value={c.shortcode} placeholder="HC"
                onChange={e => setCat(i, { shortcode: e.target.value })} />
              <input className="settings-name" value={c.name} placeholder="Name"
                onChange={e => setCat(i, { name: e.target.value })} />
              <button className="settings-icon settings-danger"
                onClick={() => setCategories(categories.filter((_, k) => k !== i))} title="Delete">×</button>
            </div>
          ))}
          <button className="chip" onClick={() => setCategories([...categories, {
            id: newId('cat'), shortcode: '', name: '', color: '#22d3ee',
          }])}>＋ Add category</button>
        </section>

        <section>
          <h3 className="settings-section">Review</h3>
          <button className="chip" onClick={onOpenVacuum} disabled={vacuumCount === 0}>
            {vacuumCount === 0 ? 'No unfinished past items' : `Review ${vacuumCount} unfinished past item${vacuumCount === 1 ? '' : 's'}…`}
          </button>
        </section>

        <div className="chip-row sheet-footer">
          <a className="chip" href="/classic">Open classic interface</a>
          <button className="chip" onClick={onClose}>Cancel</button>
          <span style={{ flex: 1 }} />
          <button className="chip chip-primary" onClick={saveSettings}>Save settings</button>
        </div>
      </div>
    </div>
  )
}

// A division-window field: shows the compact form, accepts `6:00` / `24:00` extended
// notation, reverts on invalid input.
function TimeCell({ value, onCommit }: { value: number; onCommit: (minutes: number) => void }) {
  const [text, setText] = useState(minutesToTime(value))
  const [focus, setFocus] = useState(false)
  return (
    <input
      className="settings-time"
      value={focus ? text : formatDivisionMinutes(value)}
      onFocus={() => { setText(minutesToTime(value)); setFocus(true) }}
      onChange={e => setText(e.target.value)}
      onBlur={() => {
        setFocus(false)
        const parsed = parseDivisionTime(text)
        if (parsed !== null) onCommit(parsed)
      }}
    />
  )
}
