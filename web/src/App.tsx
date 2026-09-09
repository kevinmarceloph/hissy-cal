// Web reboot scaffold (Phase W): the shared core + band model rendering a day,
// READ-ONLY until K's review of the Phase W feature list lands. Fresh storage keys,
// no legacy migrations — the M0 server normalizes old blob shapes.
import { useCallback, useEffect, useMemo, useState } from 'react'
import './App.css'
import {
  addDaysISO, createStateApi, dayToBands, DEFAULT_DIVISIONS,
  effectiveDivisions, flattenBands, formatTimeCompact, normalizeInboxes, todayISO,
  type DayData, type InboxData, type Row, type SyncDocument,
} from 'hissycal-shared'

const CONFIG_KEY = 'hissycal-web-config-v1'
const CACHE_KEY = 'hissycal-web-cache-v1'

interface WebConfig { apiUrl: string; token: string }

function loadJSON<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null } catch { return null }
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export default function App() {
  const [config, setConfig] = useState<WebConfig>(() => loadJSON<WebConfig>(CONFIG_KEY) ?? { apiUrl: '', token: '' })
  const [doc, setDoc] = useState<SyncDocument | null>(() => loadJSON<SyncDocument>(CACHE_KEY))
  const [selectedDate, setSelectedDate] = useState(() => todayISO())
  const [status, setStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle')
  const [settingsOpen, setSettingsOpen] = useState(false)

  const api = useMemo(() => createStateApi({
    baseUrl: () => config.apiUrl,
    token: () => config.token,
  }), [config])

  const refresh = useCallback(async () => {
    if (!config.token) { setStatus('idle'); return }
    setStatus('syncing')
    try {
      const { data } = await api.fetchState()
      if (data) {
        setDoc(data)
        localStorage.setItem(CACHE_KEY, JSON.stringify(data))
      }
      setStatus('synced')
    } catch {
      setStatus('error')
    }
  }, [api, config.token])

  useEffect(() => { refresh() }, [refresh])

  const saveConfig = (next: WebConfig) => {
    setConfig(next)
    localStorage.setItem(CONFIG_KEY, JSON.stringify(next))
    setSettingsOpen(false)
  }

  const settings = doc?.settings
  const day: DayData | undefined = doc?.days?.[selectedDate]
  const inboxes: InboxData[] = doc ? normalizeInboxes(doc) : []
  const inboxCount = inboxes[0]?.items.length ?? 0
  const rows = useMemo(() => {
    const divisions = effectiveDivisions(day, settings?.divisions ?? DEFAULT_DIVISIONS)
    return flattenBands(dayToBands(day?.items ?? [], divisions))
  }, [day, settings])

  const isToday = selectedDate === todayISO(settings?.dayStartHour)

  return (
    <div className="shell">
      <header>
        <div className="date-nav">
          <button onClick={() => setSelectedDate(d => addDaysISO(d, -1))}>‹</button>
          <button className="date-label" onClick={() => setSelectedDate(todayISO(settings?.dayStartHour))}>
            {formatDate(selectedDate)}{!isToday && <span className="today-hint"> · tap for today</span>}
          </button>
          <button onClick={() => setSelectedDate(d => addDaysISO(d, 1))}>›</button>
        </div>
        <div className="header-right">
          <span className="inbox-chip">Inbox{inboxCount > 0 ? ` ${inboxCount}` : ''}</span>
          <span className={`status status-${status}`}>{status}</span>
          <button onClick={() => setSettingsOpen(o => !o)}>•••</button>
        </div>
      </header>

      {settingsOpen && <SettingsRow config={config} onSave={saveConfig} />}

      <div className="banner">Web reboot scaffold — read-only until the Phase W review lands.</div>

      <main>
        {rows.map(row => <RowView key={row.id} row={row} />)}
        {rows.every(r => r.kind === 'division') && (
          <p className="empty">{config.token ? 'Nothing scheduled today.' : 'Set the API token (•••) to load your calendar.'}</p>
        )}
      </main>
    </div>
  )
}

function SettingsRow({ config, onSave }: { config: WebConfig; onSave: (c: WebConfig) => void }) {
  const [apiUrl, setApiUrl] = useState(config.apiUrl)
  const [token, setToken] = useState(config.token)
  return (
    <div className="settings-row">
      <input value={apiUrl} onChange={e => setApiUrl(e.target.value)} placeholder="API URL (empty = same origin)" />
      <input value={token} onChange={e => setToken(e.target.value)} placeholder="API token" type="password" />
      <button className="save" onClick={() => onSave({ apiUrl: apiUrl.trim().replace(/\/$/, ''), token: token.trim() })}>
        Save
      </button>
    </div>
  )
}

function RowView({ row }: { row: Row }) {
  if (row.kind === 'division') {
    return (
      <div className="division-row">
        <span className="division-label" style={{ color: row.color }}>{row.text.toUpperCase()}</span>
        <span className="division-rule" style={{ background: row.color }} />
      </div>
    )
  }
  const done = row.state === 'done' || row.state === 'cancelled'
  const timeLabel = row.startTime
    ? formatTimeCompact(row.startTime) + (row.endTime ? `–${formatTimeCompact(row.endTime)}` : '')
    : row.endTime ? `–${formatTimeCompact(row.endTime)}` : ''
  return (
    <div className="item-row" style={{ paddingLeft: Math.min(row.depth, 4) * 22 }}>
      {row.type === 'block' ? (
        <span className="block-bar" style={{ background: row.color }} />
      ) : row.type === 'note' ? (
        <span className="note-dash" />
      ) : (
        <span className={`ring ${done ? 'ring-done' : ''} ${row.state === 'doing' ? 'ring-doing' : ''}`}>
          {row.state === 'done' ? '✓' : row.state === 'cancelled' ? '×' : ''}
        </span>
      )}
      {(row.priority ?? 0) > 0 && <span className="priority">{'!'.repeat(row.priority ?? 0)}</span>}
      <span className={`text ${row.type === 'block' ? 'text-block' : ''} ${done ? 'text-done' : ''}`}>
        {row.text}
      </span>
      {timeLabel && <span className="time">{timeLabel}</span>}
      {row.childCount > 0 && <span className="chevron">{row.collapsed ? '▸' : '▾'}</span>}
    </div>
  )
}
