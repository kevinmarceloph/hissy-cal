// Web reboot (Phase W1): the interactive day — shared core + band model, inline
// editing + keyboard suite, edit sheet, hover actions, inbox switcher, blob sync.
import { useMemo, useState } from 'react'
import './App.css'
import { dayToBands, inboxToBands, todayISO } from 'hissycal-shared'
import DayList from './DayList'
import EditSheet from './EditSheet'
import SettingsPanel from './SettingsPanel'
import VacuumModal from './VacuumModal'
import { useWebStore } from './store'

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export default function App() {
  const store = useWebStore()
  const [inboxMode, setInboxMode] = useState(false)
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [vacuumOpen, setVacuumOpen] = useState(false)
  const [inboxPickerOpen, setInboxPickerOpen] = useState(false)

  const { state } = store
  const day = state.days[state.selectedDate]
  const bands = useMemo(() => {
    if (inboxMode) return inboxToBands(store.activeInbox)
    return dayToBands(day?.items ?? [], store.divisionsFor(state.selectedDate))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxMode, day, store.activeInbox, state.selectedDate, store.settings])

  const isToday = state.selectedDate === todayISO(store.settings?.dayStartHour)
  const inboxCount = store.activeInbox.items.length

  return (
    <div className="shell">
      <header>
        {inboxMode ? (
          <div className="date-nav">
            <span className="date-label">{store.activeInbox.name}</span>
            {state.inboxes.length > 1 && (
              <button onClick={() => setInboxPickerOpen(o => !o)}>▾</button>
            )}
          </div>
        ) : (
          <div className="date-nav">
            <button onClick={() => store.shiftDay(-1)}>‹</button>
            <button className="date-label" onClick={store.goToday}>
              {formatDate(state.selectedDate)}{!isToday && <span className="today-hint"> · today</span>}
            </button>
            <button onClick={() => store.shiftDay(1)}>›</button>
          </div>
        )}
        <div className="header-right">
          <button className="inbox-chip" onClick={() => setInboxMode(m => !m)}>
            {inboxMode ? 'Day' : `Inbox${inboxCount > 0 ? ` ${inboxCount}` : ''}`}
          </button>
          <span className={`status status-${store.status}`}>{store.status}</span>
          <button onClick={() => setSettingsOpen(o => !o)}>•••</button>
        </div>
      </header>

      {inboxPickerOpen && (
        <div className="chip-row">
          {state.inboxes.map(ib => (
            <button key={ib.id} className={`chip ${ib.id === state.activeInboxId ? 'chip-active' : ''}`}
              onClick={() => { store.setActiveInbox(ib.id); setInboxPickerOpen(false) }}>
              {ib.name} {ib.items.length > 0 ? ib.items.length : ''}
            </button>
          ))}
        </div>
      )}


      {store.status === 'error' && (
        <div className="banner banner-warn">
          Sync unavailable — working locally. <button className="banner-action" onClick={store.refresh}>Retry</button>
        </div>
      )}
      {store.conflict && (
        <div className="banner banner-conflict">
          Another device saved changes.
          <button className="banner-action" onClick={() => store.resolveConflict(true)}>Load latest</button>
          <button className="banner-action" onClick={() => store.resolveConflict(false)}>Keep mine</button>
        </div>
      )}
      {!store.config.token && (
        <div className="banner">Set the API token (•••) to sync — edits stay local until then.</div>
      )}

      <DayList store={store} bands={bands} inboxMode={inboxMode} onOpenSheet={setSheetId} />

      <EditSheet id={sheetId} store={store} onClose={() => setSheetId(null)} />
      {settingsOpen && (
        <SettingsPanel
          store={store}
          onClose={() => setSettingsOpen(false)}
          onOpenVacuum={() => { setSettingsOpen(false); setVacuumOpen(true) }}
        />
      )}
      {vacuumOpen && <VacuumModal store={store} onClose={() => setVacuumOpen(false)} />}
    </div>
  )
}

