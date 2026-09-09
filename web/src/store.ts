// Web store: localStorage-first with the same blob-sync contract as mobile/web-legacy —
// hydrate GET on boot/focus, debounced PUT with base_updated_at, 409 → Load latest /
// Keep mine. Structural/content mutations delegate to the pure ops module.
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  addDaysISO, applyExpanded, collectExpanded, createStateApi, DEFAULT_DAY_START_HOUR,
  DEFAULT_DIVISIONS, effectiveDivisions, normalizeInboxes, SaveConflictError,
  setDayStartHourProvider, stripViewState, todayISO,
  type AppState, type DivisionConfig, type ServerState, type SyncDocument, type SyncedSettings,
} from 'hissycal-shared'
import * as ops from './ops'
import type { OpCtx } from './ops'

const CONFIG_KEY = 'hissycal-web-config-v1'
const STATE_KEY = 'hissycal-web-state-v1'
const SYNC_KEY = 'hissycal-web-sync-v1'

export interface WebConfig { apiUrl: string; token: string }
export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error' | 'conflict'

function loadJSON<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null } catch { return null }
}

function emptyState(): AppState {
  return {
    days: {},
    inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [] }],
    activeInboxId: 'inbox-default',
    selectedDate: todayISO(DEFAULT_DAY_START_HOUR),
  }
}

export function useWebStore() {
  const [state, setState] = useState<AppState>(() => {
    const cached = loadJSON<AppState>(STATE_KEY)
    if (!cached) return emptyState()
    return { ...cached, inboxes: normalizeInboxes(cached), selectedDate: todayISO(DEFAULT_DAY_START_HOUR) }
  })
  const [settings, setSettings] = useState<SyncedSettings | null>(() => loadJSON<SyncedSettings>(STATE_KEY + ':settings'))
  const [config, setConfig] = useState<WebConfig>(() => {
    const stored = loadJSON<WebConfig>(CONFIG_KEY)
    if (stored) return stored
    // W4 switchover nicety: inherit the classic interface's token (same origin) so
    // existing users land signed in. New key from then on; classic remains untouched.
    const legacyToken = localStorage.getItem('hissycal-api-token') ?? ''
    return { apiUrl: '', token: legacyToken }
  })
  const [status, setStatus] = useState<SyncStatus>('local')
  const [conflict, setConflict] = useState<ServerState | null>(null)

  const stateRef = useRef(state); stateRef.current = state
  const settingsRef = useRef(settings); settingsRef.current = settings
  const configRef = useRef(config); configRef.current = config
  const conflictRef = useRef(conflict); conflictRef.current = conflict
  const hydratedRef = useRef(false)
  const serverUpdatedAtRef = useRef<string | null>(loadJSON<{ updatedAt: string | null }>(SYNC_KEY)?.updatedAt ?? null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savingRef = useRef(false)
  const dirtyRef = useRef(false)

  useEffect(() => {
    setDayStartHourProvider(() => settingsRef.current?.dayStartHour ?? DEFAULT_DAY_START_HOUR)
  }, [])

  const api = useRef(createStateApi({
    baseUrl: () => configRef.current.apiUrl,
    token: () => configRef.current.token,
  })).current

  const applyServer = useCallback((data: SyncDocument | null, updatedAt: string | null) => {
    const doc = data ?? { days: {} }
    const inboxes = normalizeInboxes(doc)
    setSettings(doc.settings ?? null)
    setState(prev => {
      const expandedMap = collectExpanded(prev)
      const days: AppState['days'] = {}
      for (const [date, d] of Object.entries(doc.days ?? {})) {
        days[date] = { ...d, items: applyExpanded(d.items, expandedMap) }
      }
      const ibs = inboxes.map(ib => ({ ...ib, items: applyExpanded(ib.items, expandedMap) }))
      const activeInboxId = ibs.some(i => i.id === prev.activeInboxId) ? prev.activeInboxId : ibs[0].id
      return { days, inboxes: ibs, activeInboxId, selectedDate: prev.selectedDate }
    })
    serverUpdatedAtRef.current = updatedAt
    localStorage.setItem(SYNC_KEY, JSON.stringify({ updatedAt }))
    hydratedRef.current = true
    setStatus('synced')
  }, [])

  const hydrate = useCallback(async () => {
    if (!configRef.current.token) { hydratedRef.current = true; setStatus('local'); return }
    setStatus('syncing')
    try {
      const { data, updated_at } = await api.fetchState()
      applyServer(data, updated_at)
    } catch {
      setStatus('error') // PUTs stay paused until a successful hydrate
    }
  }, [api, applyServer])

  useEffect(() => { hydrate() }, [hydrate])

  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible' && hydratedRef.current && !dirtyRef.current
        && !savingRef.current && !conflictRef.current) hydrate()
    }
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [hydrate])

  const doSave = useCallback(async () => {
    if (savingRef.current || conflictRef.current || !configRef.current.token || !hydratedRef.current) return
    savingRef.current = true
    dirtyRef.current = false
    setStatus('syncing')
    try {
      const payload: SyncDocument = {
        ...stripViewState(stateRef.current),
        ...(settingsRef.current ? { settings: settingsRef.current } : {}),
      }
      const { updated_at } = await api.saveState(payload, serverUpdatedAtRef.current)
      serverUpdatedAtRef.current = updated_at
      localStorage.setItem(SYNC_KEY, JSON.stringify({ updatedAt: updated_at }))
      setStatus('synced')
    } catch (e) {
      if (e instanceof SaveConflictError) {
        setConflict(e.server)
        setStatus('conflict')
      } else {
        dirtyRef.current = true
        setStatus('error')
      }
    } finally {
      savingRef.current = false
    }
  }, [api])

  useEffect(() => {
    localStorage.setItem(STATE_KEY, JSON.stringify(state))
    if (settings) localStorage.setItem(STATE_KEY + ':settings', JSON.stringify(settings))
    if (!dirtyRef.current) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(doSave, 1200)
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current) }
  }, [state, settings, doSave])

  // Applies a pure-op result and marks the state dirty for the PUT pipeline.
  const commit = useCallback((next: AppState) => {
    if (next === stateRef.current) return
    setState(next)
    dirtyRef.current = true
  }, [])

  const divisionsFor = useCallback((date: string): DivisionConfig[] => {
    return effectiveDivisions(stateRef.current.days[date], settingsRef.current?.divisions ?? DEFAULT_DIVISIONS)
  }, [])

  const ctxFor = useCallback((date: string): OpCtx => ({ date, divisions: divisionsFor(date) }), [divisionsFor])

  const saveConfig = useCallback((next: WebConfig) => {
    configRef.current = next
    setConfig(next)
    localStorage.setItem(CONFIG_KEY, JSON.stringify(next))
    hydratedRef.current = false
    serverUpdatedAtRef.current = null
    hydrate()
  }, [hydrate])

  const resolveConflict = useCallback((loadLatest: boolean) => {
    const c = conflictRef.current
    setConflict(null)
    if (loadLatest && c) {
      applyServer(c.data, c.updated_at)
    } else {
      setStatus('syncing')
      const payload: SyncDocument = {
        ...stripViewState(stateRef.current),
        ...(settingsRef.current ? { settings: settingsRef.current } : {}),
      }
      api.saveState(payload, serverUpdatedAtRef.current, true)
        .then(({ updated_at }) => {
          serverUpdatedAtRef.current = updated_at
          localStorage.setItem(SYNC_KEY, JSON.stringify({ updatedAt: updated_at }))
          setStatus('synced')
        })
        .catch(() => setStatus('error'))
    }
  }, [api, applyServer])

  const activeInbox = state.inboxes.find(i => i.id === state.activeInboxId) ?? state.inboxes[0]

  // W3: settings edits sync like content (they ride the same PUT payload).
  const updateSettings = useCallback((next: SyncedSettings) => {
    dirtyRef.current = true
    setSettings(next)
  }, [])

  return {
    state, settings, config, status, conflict, activeInbox,
    divisionsFor, ctxFor, commit, ops,
    setSelectedDate: (date: string) => setState(prev => ({ ...prev, selectedDate: date })),
    shiftDay: (n: number) => setState(prev => ({ ...prev, selectedDate: addDaysISO(prev.selectedDate, n) })),
    goToday: () => setState(prev => ({ ...prev, selectedDate: todayISO() })),
    setActiveInbox: (id: string) => setState(prev => ({ ...prev, activeInboxId: id })),
    toggleExpandedLocal: (id: string) => setState(prev => ops.toggleExpanded(prev, id)), // view state: no PUT
    updateSettings,
    saveConfig, resolveConflict, refresh: hydrate,
  }
}

export type WebStore = ReturnType<typeof useWebStore>
