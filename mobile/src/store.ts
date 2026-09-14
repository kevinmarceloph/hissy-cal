// Mobile calendar store: local-first (AsyncStorage) with the same blob-sync contract as
// the web app — hydrate GET on boot/foreground, debounced PUT with base_updated_at, 409 →
// Load latest / Keep mine. Mirrors frontend/src/store.ts's sync shape at a fraction of
// the surface: only the actions the mobile v1 UI needs.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState as RNAppState } from 'react-native'
import {
  addDaysISO, appendHistory, applyExpanded, cloneItemsWithNewIds, collectExpanded,
  createStateApi, DEFAULT_DAY_START_HOUR, DEFAULT_DIVISIONS, effectiveDivisions, newId,
  normalizeInboxes, pruneNestedIds, SaveConflictError, setDayStartHourProvider,
  stripViewState, todayISO,
  type AppState, type CalendarItem, type DivisionConfig, type HistoryLocation,
  type ItemState, type Priority, type ServerState, type SyncDocument, type SyncedSettings,
  ANYTIME_ID, applyBandsDrop, bandsToDayItems, dayToBands, inboxToBands,
  type DropTarget,
  parseItemInput,
} from 'hissycal-shared'
import { writeWidgetConfigNative } from '../modules/hissycal-widget/src'

const STATE_KEY = 'hissycal-mobile-state-v1'
const CONFIG_KEY = 'hissycal-mobile-config-v1'
const SYNC_KEY = 'hissycal-mobile-sync-v1'
// EXPO_PUBLIC_* env vars serve as dev-time defaults (e.g. pointing Metro at a local
// backend); anything the user saves in Settings overrides them.
export const DEFAULT_API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'https://hissycal.onrender.com'
export const DEFAULT_API_TOKEN = process.env.EXPO_PUBLIC_API_TOKEN ?? ''

export interface MobileConfig {
  apiUrl: string
  token: string
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error' | 'conflict'

function emptyState(): AppState {
  return {
    days: {},
    inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [] }],
    activeInboxId: 'inbox-default',
    selectedDate: todayISO(DEFAULT_DAY_START_HOUR),
  }
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

// Finds `id` anywhere (days + inboxes) in a cloned state, removes it, and reports where
// it lived — the single primitive under move/delete actions.
function removeEverywhere(state: AppState, id: string): { item: CalendarItem; from: HistoryLocation } | null {
  const removeIn = (items: CalendarItem[]): CalendarItem | null => {
    const i = items.findIndex(it => it.id === id)
    if (i >= 0) return items.splice(i, 1)[0]
    for (const it of items) {
      const found = removeIn(it.children)
      if (found) return found
    }
    return null
  }
  for (const [date, day] of Object.entries(state.days)) {
    const item = removeIn(day.items)
    if (item) return { item, from: { kind: 'day', date, division: item.division } }
  }
  for (const ib of state.inboxes) {
    const item = removeIn(ib.items)
    if (item) return { item, from: { kind: 'inbox', inboxId: ib.id, inboxName: ib.name } }
  }
  return null
}

// Clears startTime + division on entry (inbox items have neither); endTime rides along.
// Mutates the draft; shared by the single-item action and the W7 bulk one.
function moveOneToInbox(d: AppState, id: string): void {
  const removed = removeEverywhere(d, id)
  if (!removed) return
  const ib = d.inboxes.find(i => i.id === d.activeInboxId) ?? d.inboxes[0]
  delete removed.item.startTime
  delete removed.item.division
  removed.item.history = appendHistory(removed.item.history, {
    type: 'moved', at: new Date().toISOString(),
    from: removed.from, to: { kind: 'inbox', inboxId: ib.id, inboxName: ib.name },
  })
  ib.items.push(removed.item)
}

// Re-schedule: move to a day (optionally into a division). Times are preserved.
function moveOneToDate(d: AppState, id: string, date: string, division?: string): void {
  const removed = removeEverywhere(d, id)
  if (!removed) return
  if (division !== undefined) {
    if (division === ANYTIME_ID) delete removed.item.division
    else removed.item.division = division
  }
  removed.item.history = appendHistory(removed.item.history, {
    type: 'moved', at: new Date().toISOString(),
    from: removed.from, to: { kind: 'day', date, division: removed.item.division },
  })
  ;(d.days[date] ??= { items: [] }).items.push(removed.item)
}

// Finds the list containing `id` (days first, then inboxes) plus whether that list is
// a day's top level — where inserted siblings inherit the anchor's division.
function locateList(
  state: AppState, id: string,
): { list: CalendarItem[]; index: number; topLevelDay: boolean } | null {
  const search = (items: CalendarItem[]): { list: CalendarItem[]; index: number } | null => {
    const i = items.findIndex(it => it.id === id)
    if (i >= 0) return { list: items, index: i }
    for (const it of items) {
      const deep = search(it.children)
      if (deep) return deep
    }
    return null
  }
  for (const day of Object.values(state.days)) {
    const found = search(day.items)
    if (found) return { ...found, topLevelDay: found.list === day.items }
  }
  for (const ib of state.inboxes) {
    const found = search(ib.items)
    if (found) return { ...found, topLevelDay: false }
  }
  return null
}

function mutateItem(state: AppState, id: string, fn: (item: CalendarItem) => void): boolean {
  const visit = (items: CalendarItem[]): boolean => {
    for (const it of items) {
      if (it.id === id) { fn(it); return true }
      if (visit(it.children)) return true
    }
    return false
  }
  for (const day of Object.values(state.days)) if (visit(day.items)) return true
  for (const ib of state.inboxes) if (visit(ib.items)) return true
  return false
}

export function useCalendarStore() {
  const [state, setState] = useState<AppState>(emptyState)
  const [settings, setSettings] = useState<SyncedSettings | null>(null)
  const [config, setConfig] = useState<MobileConfig>({ apiUrl: DEFAULT_API_URL, token: DEFAULT_API_TOKEN })
  const [status, setStatus] = useState<SyncStatus>('local')
  const [conflict, setConflict] = useState<ServerState | null>(null)
  const [booted, setBooted] = useState(false)

  const settingsRef = useRef<SyncedSettings | null>(null)
  settingsRef.current = settings
  const configRef = useRef(config)
  configRef.current = config
  const stateRef = useRef(state)
  stateRef.current = state
  const conflictRef = useRef<ServerState | null>(null)
  conflictRef.current = conflict
  const hydratedRef = useRef(false)
  const serverUpdatedAtRef = useRef<string | null>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savingRef = useRef(false)
  const dirtyRef = useRef(false)

  // The shared core's `todayISO()` default follows the synced day-start setting.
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
    AsyncStorage.setItem(SYNC_KEY, JSON.stringify({ updatedAt })).catch(() => {})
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
      // Offline / bad token: keep local cache editable; PUTs stay paused until a
      // successful hydrate so a stale device can't clobber the server.
      setStatus('error')
    }
  }, [api, applyServer])

  // Boot: local cache first (instant UI), then server hydrate.
  useEffect(() => {
    ;(async () => {
      try {
        const [rawConfig, rawState, rawSync] = await Promise.all([
          AsyncStorage.getItem(CONFIG_KEY), AsyncStorage.getItem(STATE_KEY), AsyncStorage.getItem(SYNC_KEY),
        ])
        if (rawConfig) {
          const c = JSON.parse(rawConfig) as Partial<MobileConfig>
          configRef.current = { apiUrl: c.apiUrl || DEFAULT_API_URL, token: c.token ?? '' }
          setConfig(configRef.current)
          writeWidgetConfigNative(JSON.stringify(configRef.current))
        }
        if (rawSync) serverUpdatedAtRef.current = (JSON.parse(rawSync) as { updatedAt: string | null }).updatedAt
        if (rawState) {
          const s = JSON.parse(rawState) as AppState
          setState({ ...s, inboxes: normalizeInboxes(s), selectedDate: todayISO(DEFAULT_DAY_START_HOUR) })
        }
        const rawSettings = await AsyncStorage.getItem(STATE_KEY + ':settings')
        if (rawSettings) setSettings(JSON.parse(rawSettings) as SyncedSettings)
      } catch {}
      writeWidgetConfigNative(JSON.stringify(configRef.current))
      setBooted(true)
      hydrate()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Refetch on app foreground (mirror of the web's visibilitychange refresh), but never
  // while local edits are pending — the debounced PUT wins first.
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', s => {
      if (s === 'active' && hydratedRef.current && !dirtyRef.current && !savingRef.current && !conflictRef.current) {
        hydrate()
      }
    })
    return () => sub.remove()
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
      AsyncStorage.setItem(SYNC_KEY, JSON.stringify({ updatedAt: updated_at })).catch(() => {})
      setStatus('synced')
    } catch (e) {
      if (e instanceof SaveConflictError) {
        setConflict(e.server)
        setStatus('conflict')
      } else {
        dirtyRef.current = true // retry on next change/foreground save
        setStatus('error')
      }
    } finally {
      savingRef.current = false
    }
  }, [api])

  // Every state change persists locally at once and schedules the debounced PUT.
  useEffect(() => {
    if (!booted) return
    AsyncStorage.setItem(STATE_KEY, JSON.stringify(state)).catch(() => {})
    if (settings) AsyncStorage.setItem(STATE_KEY + ':settings', JSON.stringify(settings)).catch(() => {})
    if (!dirtyRef.current) return // only user edits (marked dirty) trigger a PUT
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(doSave, 1200)
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current) }
  }, [state, settings, booted, doSave])

  // Wraps a mutation of the whole state; marks it dirty so the PUT pipeline runs.
  const edit = useCallback((fn: (draft: AppState) => void) => {
    setState(prev => {
      const draft = clone(prev)
      fn(draft)
      return draft
    })
    dirtyRef.current = true
  }, [])

  const divisionsFor = useCallback((date: string): DivisionConfig[] => {
    return effectiveDivisions(stateRef.current.days[date], settingsRef.current?.divisions ?? DEFAULT_DIVISIONS)
  }, [])

  const activeInbox = state.inboxes.find(i => i.id === state.activeInboxId) ?? state.inboxes[0]

  // ── Actions ──────────────────────────────────────────────────────────────

  const setSelectedDate = useCallback((date: string) => {
    setState(prev => ({ ...prev, selectedDate: date }))
  }, [])

  const shiftDay = useCallback((n: number) => {
    setState(prev => ({ ...prev, selectedDate: addDaysISO(prev.selectedDate, n) }))
  }, [])

  const goToday = useCallback(() => {
    setState(prev => ({ ...prev, selectedDate: todayISO() }))
  }, [])

  const toggleItemState = useCallback((id: string) => {
    edit(d => {
      mutateItem(d, id, it => { it.state = it.state === 'done' || it.state === 'cancelled' ? 'todo' : 'done' })
    })
  }, [edit])

  const setItemState = useCallback((id: string, s: ItemState) => {
    edit(d => { mutateItem(d, id, it => { it.state = s }) })
  }, [edit])

  const setItemPriority = useCallback((id: string, p: Priority) => {
    edit(d => { mutateItem(d, id, it => { it.priority = p }) })
  }, [edit])

  const toggleExpanded = useCallback((id: string) => {
    // View state only: not marked dirty, no PUT (expanded is stripped from sync anyway).
    setState(prev => {
      const draft = clone(prev)
      mutateItem(draft, id, it => { it.expanded = !(it.expanded !== false) })
      return draft
    })
  }, [])

  // Text edit re-runs the prefix pipeline: `# `/`- `/`* ` switch type, `!`s set
  // priority, a leading time sets times; absent prefixes leave fields untouched.
  const updateItemText = useCallback((id: string, raw: string) => {
    const p = parseItemInput(raw)
    edit(d => {
      mutateItem(d, id, it => {
        it.text = p.text
        if (p.type) it.type = p.type
        if (p.state) it.state = p.state
        if (p.priority !== null) it.priority = p.priority
        if (p.startTime !== undefined) it.startTime = p.startTime
        if (p.endTime !== undefined) it.endTime = p.endTime
      })
    })
  }, [edit])

  const setItemTimes = useCallback((id: string, start: string | null, end: string | null) => {
    edit(d => {
      mutateItem(d, id, it => {
        if (start === null) delete it.startTime
        else it.startTime = start
        if (end === null) delete it.endTime
        else it.endTime = end
      })
    })
  }, [edit])

  const addItem = useCallback((raw: string, dest: { date?: string; division?: string; inbox?: boolean }) => {
    const p = parseItemInput(raw)
    if (!p.text.trim() && !p.startTime) return
    const now = new Date().toISOString()
    const item: CalendarItem = {
      id: newId(),
      type: p.type ?? 'task',
      text: p.text,
      children: [],
      state: p.state ?? 'todo',
      priority: p.priority ?? 0,
      expanded: true,
      ...(p.startTime ? { startTime: p.startTime } : {}),
      ...(p.endTime ? { endTime: p.endTime } : {}),
      history: appendHistory(undefined, { type: 'created', at: now }),
    }
    edit(d => {
      if (dest.inbox) {
        const ib = d.inboxes.find(i => i.id === d.activeInboxId) ?? d.inboxes[0]
        ib.items.push(item)
      } else {
        const date = dest.date ?? d.selectedDate
        if (dest.division && dest.division !== ANYTIME_ID) item.division = dest.division
        ;(d.days[date] ??= { items: [] }).items.push(item)
      }
    })
  }, [edit])

  // Return-key sibling insert (ItemSheet): a new empty item right before/after `id`,
  // inheriting the anchor's type (blocks spawn tasks) and, at a day's top level, its
  // division. Returns the new item's id so the sheet can switch to it.
  const createItemAdjacent = useCallback((id: string, side: 'before' | 'after'): string => {
    const nid = newId()
    edit(d => {
      const loc = locateList(d, id)
      if (!loc) return
      const anchor = loc.list[loc.index]
      const item: CalendarItem = {
        id: nid, type: anchor.type === 'block' ? 'task' : anchor.type,
        text: '', children: [], state: 'todo', priority: 0, expanded: true,
        history: appendHistory(undefined, { type: 'created', at: new Date().toISOString() }),
      }
      if (loc.topLevelDay && anchor.division) item.division = anchor.division
      loc.list.splice(side === 'before' ? loc.index : loc.index + 1, 0, item)
    })
    return nid
  }, [edit])

  // Return mid-text (ItemSheet): the item keeps `before` (through the prefix pipeline);
  // the suffix becomes a new sibling right after, adopting the item's children — the
  // text that moved down keeps its subtree. Returns the new item's id.
  const splitItem = useCallback((id: string, before: string, after: string): string => {
    const nid = newId()
    const p = parseItemInput(before)
    edit(d => {
      const loc = locateList(d, id)
      if (!loc) return
      const anchor = loc.list[loc.index]
      const item: CalendarItem = {
        id: nid, type: anchor.type, text: after, children: anchor.children,
        state: 'todo', priority: 0, expanded: true,
        history: appendHistory(undefined, { type: 'created', at: new Date().toISOString() }),
      }
      anchor.children = []
      anchor.text = p.text
      if (p.type) anchor.type = p.type
      if (p.state) anchor.state = p.state
      if (p.priority !== null) anchor.priority = p.priority
      if (p.startTime !== undefined) anchor.startTime = p.startTime
      if (p.endTime !== undefined) anchor.endTime = p.endTime
      if (loc.topLevelDay && anchor.division) item.division = anchor.division
      loc.list.splice(loc.index + 1, 0, item)
    })
    return nid
  }, [edit])

  const deleteItem = useCallback((id: string) => {
    edit(d => { removeEverywhere(d, id) })
  }, [edit])

  const moveToInbox = useCallback((id: string) => {
    edit(d => { moveOneToInbox(d, id) })
  }, [edit])

  const moveToDate = useCallback((id: string, date: string, division?: string) => {
    edit(d => { moveOneToDate(d, id, date, division) })
  }, [edit])

  // ── W7 multi-select bulk actions. Callers pass ids in visual order; structural
  // ops prune nested selections (a moved/deleted/duplicated parent covers its kids).

  const bulkMarkDone = useCallback((ids: string[]) => {
    edit(d => { for (const id of ids) mutateItem(d, id, it => { it.state = 'done' }) })
  }, [edit])

  const bulkMoveToDate = useCallback((ids: string[], date: string, division?: string) => {
    edit(d => { for (const id of pruneNestedIds(d, ids)) moveOneToDate(d, id, date, division) })
  }, [edit])

  const bulkMoveToInbox = useCallback((ids: string[]) => {
    edit(d => { for (const id of pruneNestedIds(d, ids)) moveOneToInbox(d, id) })
  }, [edit])

  const bulkDelete = useCallback((ids: string[]) => {
    edit(d => { for (const id of pruneNestedIds(d, ids)) removeEverywhere(d, id) })
  }, [edit])

  // Each duplicate lands right after its original (children cloned, ids fresh) with a
  // fresh 'created' history instead of the original's provenance.
  const bulkDuplicate = useCallback((ids: string[]) => {
    edit(d => {
      const findList = (id: string): { list: CalendarItem[]; index: number } | null => {
        const search = (items: CalendarItem[]): { list: CalendarItem[]; index: number } | null => {
          const i = items.findIndex(it => it.id === id)
          if (i >= 0) return { list: items, index: i }
          for (const it of items) {
            const deep = search(it.children)
            if (deep) return deep
          }
          return null
        }
        for (const day of Object.values(d.days)) {
          const found = search(day.items)
          if (found) return found
        }
        for (const ib of d.inboxes) {
          const found = search(ib.items)
          if (found) return found
        }
        return null
      }
      const stripHistory = (it: CalendarItem) => {
        delete it.history
        it.children.forEach(stripHistory)
      }
      for (const id of pruneNestedIds(d, ids)) {
        const loc = findList(id)
        if (!loc) continue
        const copy = cloneItemsWithNewIds([loc.list[loc.index]])[0]
        stripHistory(copy)
        copy.history = appendHistory(undefined, { type: 'created', at: new Date().toISOString() })
        loc.list.splice(loc.index + 1, 0, copy)
      }
    })
  }, [edit])

  const applyDayDrop = useCallback((date: string, dragId: string, t: DropTarget) => {
    edit(d => {
      const day = d.days[date]
      if (!day) return
      const bands = dayToBands(day.items, effectiveDivisions(day, settingsRef.current?.divisions ?? DEFAULT_DIVISIONS))
      day.items = bandsToDayItems(applyBandsDrop(bands, dragId, t), t.parentId ? null : dragId)
    })
  }, [edit])

  const applyInboxDrop = useCallback((dragId: string, t: DropTarget) => {
    edit(d => {
      const ib = d.inboxes.find(i => i.id === d.activeInboxId) ?? d.inboxes[0]
      ib.items = applyBandsDrop(inboxToBands(ib), dragId, t)[0].items
    })
  }, [edit])

  const setActiveInbox = useCallback((id: string) => {
    setState(prev => ({ ...prev, activeInboxId: id }))
  }, [])

  const saveConfig = useCallback(async (next: MobileConfig) => {
    configRef.current = next
    writeWidgetConfigNative(JSON.stringify(next))
    setConfig(next)
    await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(next)).catch(() => {})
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
      // Keep mine: force-overwrite the server with this device's state.
      setStatus('syncing')
      const payload: SyncDocument = {
        ...stripViewState(stateRef.current),
        ...(settingsRef.current ? { settings: settingsRef.current } : {}),
      }
      api.saveState(payload, serverUpdatedAtRef.current, true)
        .then(({ updated_at }) => {
          serverUpdatedAtRef.current = updated_at
          AsyncStorage.setItem(SYNC_KEY, JSON.stringify({ updatedAt: updated_at })).catch(() => {})
          setStatus('synced')
        })
        .catch(() => setStatus('error'))
    }
  }, [api, applyServer])

  return {
    state, settings, config, status, conflict, booted, activeInbox,
    divisionsFor,
    setSelectedDate, shiftDay, goToday,
    toggleItemState, setItemState, setItemPriority, toggleExpanded,
    updateItemText, setItemTimes, addItem, createItemAdjacent, splitItem, deleteItem,
    moveToInbox, moveToDate, applyDayDrop, applyInboxDrop, setActiveInbox,
    bulkMarkDone, bulkMoveToDate, bulkMoveToInbox, bulkDelete, bulkDuplicate,
    saveConfig, resolveConflict, refresh: hydrate,
  }
}

export type CalendarStore = ReturnType<typeof useCalendarStore>
