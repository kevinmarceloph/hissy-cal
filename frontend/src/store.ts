import { useState, useEffect, useCallback, useRef } from 'react'
import type { AppState, CalendarItem, Division, DivisionConfig, DayData, HistoryEntry, HistoryLocation, InboxData, ItemType, ItemState, DayTemplate } from './types'
import { cloneItemsWithNewIds, effectiveDivisions, newId, stripViewState, collectExpanded, applyExpanded, normalizeInboxes, appendHistory, todayISO, chainIds, prevSiblingId, resolveSiblings, isTerminalState, findItemById } from './utils'
import { sampleData } from './sampleData'
import type { useSettings } from './hooks/useSettings'
import { isBackendEnabled, fetchState, saveState, SaveConflictError, type SyncDocument } from './api/state'

type Settings = ReturnType<typeof useSettings>

const STORAGE_KEY = 'hissycal-state-v8'
const DEMO_KEY = 'hissycal-demo-v8'

// Normalizes a raw parsed AppState-like blob (which may still carry the legacy
// `holdingItems` shape — see `normalizeInboxes`) into the current inboxes/activeInboxId
// shape, defending against a stale/deleted activeInboxId along the way.
function withNormalizedInboxes(parsed: { holdingItems?: CalendarItem[]; inboxes?: InboxData[]; activeInboxId?: string }): { inboxes: InboxData[]; activeInboxId: string } {
  const inboxes = normalizeInboxes(parsed)
  const activeInboxId = inboxes.some(ib => ib.id === parsed.activeInboxId) ? parsed.activeInboxId! : inboxes[0].id
  return { inboxes, activeInboxId }
}

function loadDemo(): AppState {
  try {
    const raw = localStorage.getItem(DEMO_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      return { ...parsed, ...withNormalizedInboxes(parsed), selectedDate: TODAY }
    }
  } catch { /* ignore */ }
  return { ...sampleData, selectedDate: TODAY }
}

// Logical today (day-start-hour aware): past midnight but before the day-start hour,
// the app opens on yesterday's page.
const TODAY = todayISO()

function makeNewItem(id: string, overrides: Partial<CalendarItem> = {}): CalendarItem {
  return {
    id, type: 'task', text: '', children: [], state: 'todo', priority: 0, expanded: false,
    history: [{ type: 'created', at: nowISO() }],
    ...overrides,
  }
}

function reorderById(items: CalendarItem[], activeId: string, overId: string): CalendarItem[] {
  const oldIdx = items.findIndex(i => i.id === activeId)
  const newIdx = items.findIndex(i => i.id === overId)
  if (oldIdx === -1 || newIdx === -1 || oldIdx === newIdx) return items
  const next = [...items]
  const [moved] = next.splice(oldIdx, 1)
  next.splice(newIdx, 0, moved)
  return next
}

function emptyState(): AppState {
  const inboxes = [{ id: 'inbox-default', name: 'Inbox', items: [] }]
  return { days: {}, inboxes, activeInboxId: inboxes[0].id, selectedDate: TODAY }
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      return { ...parsed, ...withNormalizedInboxes(parsed), selectedDate: TODAY }
    }
  } catch { /* ignore */ }
  // Backend-backed: start empty (server is the source of truth; no sampleData seed).
  // Local-only dev: seed from sampleData for a populated demo.
  return isBackendEnabled() ? emptyState() : { ...sampleData, selectedDate: TODAY }
}

// ── Tree helpers ──────────────────────────────────────────────────────────────

function updateItemInTree(
  items: CalendarItem[],
  id: string,
  updater: (item: CalendarItem) => CalendarItem
): CalendarItem[] {
  let changed = false
  const next = items.map(item => {
    if (item.id === id) { changed = true; return updater(item) }
    const nextChildren = updateItemInTree(item.children, id, updater)
    if (nextChildren !== item.children) { changed = true; return { ...item, children: nextChildren } }
    return item
  })
  return changed ? next : items
}

function extractItemFromTree(
  items: CalendarItem[],
  id: string
): [CalendarItem[], CalendarItem | null] {
  let extracted: CalendarItem | null = null
  const next = items.flatMap(item => {
    if (item.id === id) { extracted = item; return [] }
    const [nextChildren, found] = extractItemFromTree(item.children, id)
    if (found) { extracted = found; return [{ ...item, children: nextChildren }] }
    return [item]
  })
  return [next, extracted]
}

// Recursively clear `division` on every item (and descendant) matching divisionId.
function clearDivisionInTree(items: CalendarItem[], divisionId: string): CalendarItem[] {
  let changed = false
  const next = items.map(item => {
    const nextChildren = clearDivisionInTree(item.children, divisionId)
    const childrenChanged = nextChildren !== item.children
    if (item.division === divisionId) {
      changed = true
      const cleared = { ...item, children: nextChildren }
      delete cleared.division
      return cleared
    }
    if (childrenChanged) { changed = true; return { ...item, children: nextChildren } }
    return item
  })
  return changed ? next : items
}

function isNestedIn(items: CalendarItem[], id: string): boolean {
  return items.some(item =>
    item.children.some(c => c.id === id) || isNestedIn(item.children, id)
  )
}

// Update an item wherever it lives across ALL inboxes. Returns the same `inboxes`
// reference when nothing changed, so callers can cheaply no-op.
function updateInboxes(
  inboxes: InboxData[],
  itemId: string,
  updater: (item: CalendarItem) => CalendarItem
): InboxData[] {
  for (let i = 0; i < inboxes.length; i++) {
    const updated = updateItemInTree(inboxes[i].items, itemId, updater)
    if (updated !== inboxes[i].items) {
      const next = [...inboxes]
      next[i] = { ...inboxes[i], items: updated }
      return next
    }
  }
  return inboxes
}

// Extract an item from wherever it lives across ALL inboxes. Returns
// [newInboxes, extractedItem] — extractedItem is null (and newInboxes === inboxes) if
// not found in any inbox.
function extractFromInboxes(
  inboxes: InboxData[],
  itemId: string
): [InboxData[], CalendarItem | null] {
  for (let i = 0; i < inboxes.length; i++) {
    const [items2, extracted] = extractItemFromTree(inboxes[i].items, itemId)
    if (extracted) {
      const next = [...inboxes]
      next[i] = { ...inboxes[i], items: items2 }
      return [next, extracted]
    }
  }
  return [inboxes, null]
}

// The active inbox — the only one ever rendered/interacted with by HoldingArea. Falls
// back to inboxes[0] defensively (should be unreachable given the loadState/
// applyServerData/CRUD invariants, but avoids a hard crash on an undefined lookup).
function activeInbox(s: AppState): InboxData {
  return s.inboxes.find(ib => ib.id === s.activeInboxId) ?? s.inboxes[0]
}

function replaceInbox(s: AppState, inboxId: string, items: CalendarItem[]): AppState {
  return { ...s, inboxes: s.inboxes.map(ib => ib.id === inboxId ? { ...ib, items } : ib) }
}

// Update an item wherever it lives (any day or any inbox)
function updateAnywhere(
  state: AppState,
  itemId: string,
  updater: (item: CalendarItem) => CalendarItem
): AppState {
  const updatedInboxes = updateInboxes(state.inboxes, itemId, updater)
  if (updatedInboxes !== state.inboxes) return { ...state, inboxes: updatedInboxes }
  for (const [date, dayData] of Object.entries(state.days)) {
    const updated = updateItemInTree(dayData.items, itemId, updater)
    if (updated !== dayData.items) {
      return { ...state, days: { ...state.days, [date]: { ...dayData, items: updated } } }
    }
  }
  return state
}

// Extract an item from wherever it lives, returning (newState, extractedItem)
function extractFromAnywhere(
  state: AppState,
  itemId: string
): [AppState, CalendarItem | null] {
  // Try every inbox
  const [i2, fromInbox] = extractFromInboxes(state.inboxes, itemId)
  if (fromInbox) return [{ ...state, inboxes: i2 }, fromInbox]
  // Try each day
  for (const [date, dayData] of Object.entries(state.days)) {
    const [d2, found] = extractItemFromTree(dayData.items, itemId)
    if (found) {
      return [
        { ...state, days: { ...state.days, [date]: { ...dayData, items: d2 } } },
        found,
      ]
    }
  }
  return [state, null]
}

// ── Provenance (Phase 21) ────────────────────────────────────────────────────

function nowISO(): string {
  return new Date().toISOString()
}

// Where `itemId` currently lives — a day (with its division) or an inbox (name snapshotted
// so a later rename doesn't retroactively rewrite past history entries). Called BEFORE a
// mutation extracts the item, since extraction removes it from the tree that would
// otherwise answer this question. Undefined only if the item can't be found anywhere.
function locateItem(state: AppState, itemId: string): HistoryLocation | undefined {
  for (const ib of state.inboxes) {
    if (findItemById(ib.items, itemId)) return { kind: 'inbox', inboxId: ib.id, inboxName: ib.name }
  }
  for (const [date, dayData] of Object.entries(state.days)) {
    const item = findItemById(dayData.items, itemId)
    if (item) return { kind: 'day', date, division: item.division }
  }
  return undefined
}

// Whether two locations are the same day or the same inbox — division/time differences
// within the same day don't count as "moved" (provenance tracks day/inbox identity
// changes, not every placement tweak).
function sameLocation(a: HistoryLocation | undefined, b: HistoryLocation): boolean {
  if (!a || a.kind !== b.kind) return false
  return a.kind === 'day' && b.kind === 'day' ? a.date === b.date : (a as { inboxId: string }).inboxId === (b as { inboxId: string }).inboxId
}

// Appends a 'moved' history entry to `item` — but only when `from` and `to` refer to a
// different day or a different inbox; a same-day division/time change is not "moved".
function withMoveHistory<T extends CalendarItem>(item: T, from: HistoryLocation | undefined, to: HistoryLocation): T {
  if (sameLocation(from, to)) return item
  const entry: HistoryEntry = { type: 'moved', at: nowISO(), from, to }
  return { ...item, history: appendHistory(item.history, entry) }
}

// Insert `toInsert` immediately after the item with `anchorId`, wherever it lives in the
// tree. Returns null when the anchor isn't found at this level or below.
function insertAfterInTree(
  items: CalendarItem[],
  anchorId: string,
  toInsert: CalendarItem,
): CalendarItem[] | null {
  const idx = items.findIndex(i => i.id === anchorId)
  if (idx !== -1) {
    const next = [...items]
    next.splice(idx + 1, 0, toInsert)
    return next
  }
  for (let k = 0; k < items.length; k++) {
    const nc = insertAfterInTree(items[k].children, anchorId, toInsert)
    if (nc) {
      const next = [...items]
      next[k] = { ...items[k], children: nc }
      return next
    }
  }
  return null
}

// R3 (keyboard move): shift a contiguous chain one slot within its flat sibling list by hopping
// the single outside neighbor across the whole block (keeps order + links). Returns null at the
// group edge (no neighbor on that side). `chain` must be contiguous in `items` and in order.
function moveChainInList(items: CalendarItem[], chain: string[], direction: 'up' | 'down'): CalendarItem[] | null {
  const startIdx = items.findIndex(i => i.id === chain[0])
  if (startIdx === -1) return null
  const endIdx = startIdx + chain.length - 1
  const next = [...items]
  if (direction === 'up') {
    if (startIdx === 0) return null
    const [neighbor] = next.splice(startIdx - 1, 1)  // lift the item above the head…
    next.splice(endIdx, 0, neighbor)                 // …and drop it just after the (shifted) tail
  } else {
    if (endIdx === items.length - 1) return null
    const [neighbor] = next.splice(endIdx + 1, 1)    // lift the item below the tail…
    next.splice(startIdx, 0, neighbor)               // …and drop it just before the head
  }
  return next
}

// R3 (bulk): of a moved selection, which ids should keep their `linked` flag — i.e. their elder
// (previous visual sibling) is also being moved, so the chain travels intact. Computed from the
// pre-move state. Members whose elder isn't moving become unlinked heads at the destination.
function chainKeptIds(state: AppState, settingsDivisions: DivisionConfig[], itemIds: string[]): Set<string> {
  const set = new Set(itemIds)
  const dayItems = state.days[state.selectedDate]?.items ?? []
  const divs = effectiveDivisions(state.days[state.selectedDate], settingsDivisions)
  // A bulk selection can span multiple inboxes plus day items, so flatten across ALL
  // inboxes (not just the active one) when checking whether an elder is also moving.
  const allInboxItems = state.inboxes.flatMap(ib => ib.items)
  const kept = new Set<string>()
  for (const id of itemIds) {
    const prev = prevSiblingId(dayItems, allInboxItems, divs, id)
    if (prev && set.has(prev)) kept.add(id)
  }
  return kept
}

// ── Store hook ────────────────────────────────────────────────────────────────

export function useCalendarStore(settings: Settings) {
  const [state, setState] = useState<AppState>(loadState)

  // Current state, readable from empty-dep callbacks (e.g. refresh) without re-creating them.
  const stateRef = useRef(state)
  stateRef.current = state

  const { divisions, categories, dayStartHour, setDivisions, setCategories, setDayStartHour } = settings
  // Active division list drives cross-band keyboard moves; the synced settings block is sent
  // on every PUT. Read both via a ref so the (empty-dep) useCallback actions and the flush
  // paths always see the current config without re-creating.
  const divisionsRef = useRef(divisions)
  divisionsRef.current = divisions
  const settingsRef = useRef({ divisions, categories, dayStartHour })
  settingsRef.current = { divisions, categories, dayStartHour }
  // useSettings setters aren't memoized (new identity each render); read them via a ref so
  // applyServerData can stay stable (empty deps) instead of re-firing the mount GET in a loop.
  const settersRef = useRef({ setDivisions, setCategories, setDayStartHour })
  settersRef.current = { setDivisions, setCategories, setDayStartHour }

  // Build the content-only sync document: item content (view-state stripped) + synced settings.
  const payloadOf = (s: AppState): SyncDocument => ({ ...stripViewState(s), settings: settingsRef.current })

  // Hydrated immediately when local-only; when backend-backed, only after the initial
  // GET resolves — guards the auto-save effect from PUTting the empty default over real
  // server data before it loads.
  const hydratedRef = useRef(!isBackendEnabled())
  // Serialized last-synced content payload; lets us skip PUTs for view-only changes.
  // Seed it from the initial state so a view-only change before any real edit is a no-op.
  const lastSyncedRef = useRef<string>('')
  if (!lastSyncedRef.current) lastSyncedRef.current = JSON.stringify(payloadOf(state))

  // The server `updated_at` this device last saw — sent as the optimistic-concurrency
  // base on every PUT. null until the first successful GET/PUT (treated as "no base").
  const serverUpdatedAtRef = useRef<string | null>(null)
  // True once any GET has resolved (even with empty data) — i.e. we've actually seen the
  // server. Distinguishes a legitimately-null base (clean server, safe to PUT) from a null
  // base caused by an offline boot (mount GET never landed), where a blind PUT would be
  // rejected as a phantom conflict. Drives the reconnect reconcile in `refresh`.
  const serverSeenRef = useRef(false)
  // Set when a PUT is rejected because another device wrote in between. Holds the server's
  // current state; while non-null, auto-save is paused until the user resolves (load/keep).
  const [conflict, setConflict] = useState<{ data: SyncDocument | null; updated_at: string | null } | null>(null)
  const conflictRef = useRef(false)
  conflictRef.current = conflict !== null
  // True while local content differs from what the server has acked — surfaced in the UI as
  // an "unsynced" hint. Cleared on a successful save, set on an edit or a failed save.
  const [unsynced, setUnsynced] = useState(false)
  // Guards against overlapping PUTs: multiple triggers (debounce timer, reconnect, foreground
  // refresh, pull-to-refresh) can all call flushSave at once, and two in-flight PUTs sharing a
  // base would make the second 409 as a phantom conflict.
  const savingRef = useRef(false)

  // Merge server content into local state. Server payloads are content-only (no expanded),
  // so we re-apply this device's expand state and keep the currently-viewed date. Shared by
  // the initial mount hydrate and the manual/auto refresh.
  const applyServerData = useCallback((data: SyncDocument, updatedAt: string | null) => {
    serverUpdatedAtRef.current = updatedAt
    // Adopt the server's synced settings (divisions/categories/day-start hour). Theme is not synced.
    if (data.settings) {
      settersRef.current.setDivisions(data.settings.divisions)
      settersRef.current.setCategories(data.settings.categories)
      settersRef.current.setDayStartHour(data.settings.dayStartHour)
    }
    setState(prev => {
      const expanded = collectExpanded(prev)
      const days: Record<string, DayData> = {}
      for (const [date, d] of Object.entries(data.days)) days[date] = { ...d, items: applyExpanded(d.items, expanded) }
      const inboxes = normalizeInboxes(data).map(ib => ({ ...ib, items: applyExpanded(ib.items, expanded) }))
      const activeInboxId = inboxes.some(ib => ib.id === prev.activeInboxId) ? prev.activeInboxId : inboxes[0].id
      const hydrated = { days, inboxes, activeInboxId, selectedDate: prev.selectedDate }
      // Suppress an echo PUT. When the server carried settings we adopted them, so the synced
      // doc now matches the server's. When it did NOT, leave settings out of lastSynced so the
      // next PUT pushes this device's local settings up (migrating a settings-less server blob).
      lastSyncedRef.current = JSON.stringify(
        data.settings ? { ...stripViewState(hydrated), settings: data.settings } : stripViewState(hydrated)
      )
      return hydrated
    })
  }, [])

  useEffect(() => {
    if (!isBackendEnabled()) return
    let cancelled = false
    fetchState()
      .then(({ data, updated_at }) => {
        if (cancelled) return
        serverSeenRef.current = true  // we've actually seen the server now
        serverUpdatedAtRef.current = updated_at
        if (!data) return  // null = clean server: keep current (empty) state; never seed sampleData.
        applyServerData(data, updated_at)
      })
      .catch(() => { /* offline: keep the localStorage cache (serverSeenRef stays false) */ })
      .finally(() => { hydratedRef.current = true })
    return () => { cancelled = true }
  }, [applyServerData])

  // Always cache the full state (incl. expanded) to localStorage. Settings cache themselves
  // separately (useSettings → prefs blob), so this only tracks item content.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  // Once hydrated, debounce a PUT of the content-only document (items + synced settings) — but
  // skip it when only view-state changed, so a collapse/navigation on one device never syncs (or
  // clobbers) another. Watches settings too, so editing a division/category/day-start syncs.
  const putTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Cancel a pending debounced PUT on unmount so it can't fire after teardown (the
  // localStorage cache still holds the edit; the next session re-syncs it).
  useEffect(() => () => { if (putTimer.current) clearTimeout(putTimer.current) }, [])

  // Push the current content document to the server. lastSyncedRef advances only on a
  // successful ack — so a swallowed network failure stays "dirty" (unsynced) and the next
  // edit / reconnect / foreground refresh retries it, rather than silently giving up. A 409
  // surfaces the conflict; a plain network error just leaves `unsynced` set. Stable identity
  // (empty deps) so every trigger shares one definition and reads live state via refs.
  const flushSave = useCallback(async () => {
    if (!isBackendEnabled() || conflictRef.current || savingRef.current) return
    const payload = payloadOf(stateRef.current)
    const serialized = JSON.stringify(payload)
    if (serialized === lastSyncedRef.current) { setUnsynced(false); return }
    if (putTimer.current) { clearTimeout(putTimer.current); putTimer.current = null }
    savingRef.current = true
    try {
      const { updated_at } = await saveState(payload, serverUpdatedAtRef.current)
      serverUpdatedAtRef.current = updated_at
      serverSeenRef.current = true
      lastSyncedRef.current = serialized
      setUnsynced(false)
    } catch (err) {
      if (err instanceof SaveConflictError) setConflict(err.server)
      else setUnsynced(true)  // offline / transient: keep it dirty so a later trigger retries
    } finally {
      savingRef.current = false
    }
    // An edit may have landed while the PUT was in flight (and its timer no-oped on the
    // savingRef guard); reschedule so the newer content isn't stranded.
    if (!conflictRef.current && JSON.stringify(payloadOf(stateRef.current)) !== lastSyncedRef.current) {
      if (putTimer.current) clearTimeout(putTimer.current)
      putTimer.current = setTimeout(() => { void flushSave() }, 800)
    }
  }, [])

  // Once hydrated, debounce a PUT of the content-only document (items + synced settings) — but
  // skip it when only view-state changed, so a collapse/navigation on one device never syncs (or
  // clobbers) another. Watches settings too, so editing a division/category/day-start syncs.
  useEffect(() => {
    if (!isBackendEnabled() || !hydratedRef.current || conflictRef.current) return
    const serialized = JSON.stringify(payloadOf(state))
    if (serialized === lastSyncedRef.current) return
    setUnsynced(true)
    if (putTimer.current) clearTimeout(putTimer.current)
    putTimer.current = setTimeout(() => { void flushSave() }, 800)
  }, [state, divisions, categories, dayStartHour, flushSave])

  // Re-fetch the latest server state. Used by pull-to-refresh and the foreground listener
  // below — iOS standalone PWAs have no browser chrome, so neither the native pull-to-refresh
  // nor an address-bar reload is available.
  const [refreshing, setRefreshing] = useState(false)
  const refresh = useCallback(async () => {
    if (!isBackendEnabled()) return
    setRefreshing(true)
    try {
      const hadServer = serverSeenRef.current
      // Push any unsaved local edits first so the fetch below can't pull stale server data
      // over them — but only when we already have a server base. With no base yet (booted
      // offline, the mount GET never landed) a PUT would 409 as a phantom conflict, so we
      // skip straight to the reconcile below. A conflict already open means "load latest".
      if (!conflictRef.current && hadServer) {
        await flushSave()
        if (conflictRef.current) return
      }
      const { data, updated_at } = await fetchState()
      serverSeenRef.current = true
      const dirty = JSON.stringify(payloadOf(stateRef.current)) !== lastSyncedRef.current
      if (!hadServer && data && dirty) {
        // Booted offline with unsaved edits, now reconnected and the server has its own data —
        // can't safely auto-merge, so surface a conflict for the user to resolve (load/keep).
        setConflict({ data, updated_at })
        return
      }
      serverUpdatedAtRef.current = updated_at
      if (data) applyServerData(data, updated_at)
      setConflict(null)
      // Offline edits made against an empty server (no data to adopt) still need pushing.
      if (dirty && !data) await flushSave()
    } catch { /* offline: keep current state */ }
    finally { setRefreshing(false) }
  }, [applyServerData, flushSave])

  // Resolve an open conflict. "Load latest" discards this device's unsaved edits and adopts
  // the server copy; "keep mine" force-overwrites the server with this device's state.
  const resolveConflictLoadLatest = useCallback(() => {
    serverSeenRef.current = true
    setUnsynced(false)
    setConflict(c => {
      if (c?.data) applyServerData(c.data, c.updated_at)
      else serverUpdatedAtRef.current = c?.updated_at ?? null
      return null
    })
  }, [applyServerData])

  const resolveConflictKeepMine = useCallback(async () => {
    const payload = payloadOf(stateRef.current)
    try {
      const { updated_at } = await saveState(payload, serverUpdatedAtRef.current, true)
      serverUpdatedAtRef.current = updated_at
      serverSeenRef.current = true
      lastSyncedRef.current = JSON.stringify(payload)
      setUnsynced(false)
      setConflict(null)
    } catch { /* keep the banner up so the user can retry */ }
  }, [])

  // Re-fetch (and flush unsynced edits) whenever the app returns to the foreground (PWA reopen,
  // tab switch) or the connection is restored. A re-opened standalone app then shows current
  // data without a manual gesture, and edits made during a network blip sync as soon as the
  // link is back instead of waiting for the next edit.
  useEffect(() => {
    if (!isBackendEnabled()) return
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    const onOnline = () => { void refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [refresh])

  const selectedDay: DayData = state.days[state.selectedDate] ?? { items: [] }
  const selectedDayItems = selectedDay.items

  // ── Scheduling ──────────────────────────────────────────────────────────────

  const moveItemToSlot = useCallback((itemId: string, startTime: string) => {
    setState(s => {
      // No-op guard: already at this time on this day (top-level)
      const existing = s.days[s.selectedDate]?.items
      const alreadyThere = existing?.find(i => i.id === itemId)
      if (alreadyThere?.startTime === startTime) return s

      const from = locateItem(s, itemId)
      const [s2, extracted] = extractFromAnywhere(s, itemId)
      if (!extracted) return s

      const to: HistoryLocation = { kind: 'day', date: s2.selectedDate }
      const updated = withMoveHistory({ ...extracted, startTime, division: undefined, linked: undefined }, from, to)
      const dayData = s2.days[s2.selectedDate] ?? { items: [] }
      return {
        ...s2,
        days: { ...s2.days, [s2.selectedDate]: { ...dayData, items: [...dayData.items, updated] } },
      }
    })
  }, [])

  const moveItemToDivision = useCallback((itemId: string, division: Division) => {
    setState(s => {
      const from = locateItem(s, itemId)
      const [s2, extracted] = extractFromAnywhere(s, itemId)
      if (!extracted) return s
      const to: HistoryLocation = { kind: 'day', date: s2.selectedDate, division }
      const updated = withMoveHistory({ ...extracted, division, linked: undefined }, from, to)
      const dayData = s2.days[s2.selectedDate] ?? { items: [] }
      return {
        ...s2,
        days: { ...s2.days, [s2.selectedDate]: { ...dayData, items: [...dayData.items, updated] } },
      }
    })
  }, [])

  // Re-schedule: move an item (from any day or holding) onto `date`, optionally into a
  // division band. A missing `division` lands it in the day's "Anytime" band. startTime is
  // preserved — division is display-only and coexists with it (same as moveItemToDivision).
  const rescheduleItem = useCallback((itemId: string, date: string, division?: Division) => {
    setState(s => {
      const from = locateItem(s, itemId)
      const [s2, extracted] = extractFromAnywhere(s, itemId)
      if (!extracted) return s
      const to: HistoryLocation = { kind: 'day', date, division }
      const updated = withMoveHistory({ ...extracted, division, linked: undefined }, from, to)
      const dayData = s2.days[date] ?? { items: [] }
      return {
        ...s2,
        days: { ...s2.days, [date]: { ...dayData, items: [...dayData.items, updated] } },
      }
    })
  }, [])

  // "Move to Inbox" always targets whichever inbox is currently active, regardless of
  // where the source item lives (day, or another inbox).
  const moveItemToHolding = useCallback((itemId: string) => {
    setState(s => {
      const from = locateItem(s, itemId)
      const [s2, extracted] = extractFromAnywhere(s, itemId)
      if (!extracted) return s
      const ib = activeInbox(s2)
      const to: HistoryLocation = { kind: 'inbox', inboxId: ib.id, inboxName: ib.name }
      const updated = withMoveHistory({ ...extracted, startTime: undefined, division: undefined, linked: undefined }, from, to)
      return replaceInbox(s2, ib.id, [...ib.items, updated])
    })
  }, [])

  // Bulk variants (multi-select). Ids are processed in the given order — pass them in
  // visual order so a selected parent is extracted before its selected children (the
  // children then travel with it and their own extraction is a no-op).
  const moveItemsToHolding = useCallback((itemIds: string[]) => {
    setState(s => {
      const kept = chainKeptIds(s, divisionsRef.current, itemIds)  // R3: links survive when the elder moves too
      let next = s
      const moved: CalendarItem[] = []
      for (const id of itemIds) {
        const from = locateItem(next, id)
        const [s2, extracted] = extractFromAnywhere(next, id)
        if (!extracted) continue
        next = s2
        const ib = activeInbox(next)
        const to: HistoryLocation = { kind: 'inbox', inboxId: ib.id, inboxName: ib.name }
        moved.push(withMoveHistory({ ...extracted, startTime: undefined, division: undefined, linked: kept.has(id) ? extracted.linked : undefined }, from, to))
      }
      if (moved.length === 0) return s
      const ib = activeInbox(next)
      return replaceInbox(next, ib.id, [...ib.items, ...moved])
    })
  }, [])

  const rescheduleItems = useCallback((itemIds: string[], date: string, division?: Division) => {
    setState(s => {
      const kept = chainKeptIds(s, divisionsRef.current, itemIds)  // R3: links survive when the elder moves too
      let next = s
      const moved: CalendarItem[] = []
      const to: HistoryLocation = { kind: 'day', date, division }
      for (const id of itemIds) {
        const from = locateItem(next, id)
        const [s2, extracted] = extractFromAnywhere(next, id)
        if (!extracted) continue
        next = s2
        moved.push(withMoveHistory({ ...extracted, division, linked: kept.has(id) ? extracted.linked : undefined }, from, to))
      }
      if (moved.length === 0) return s
      const dayData = next.days[date] ?? { items: [] }
      return {
        ...next,
        days: { ...next.days, [date]: { ...dayData, items: [...dayData.items, ...moved] } },
      }
    })
  }, [])

  // Bulk delete (multi-select) — one atomic pass; a selected parent extracted first makes
  // its selected children's own extraction a harmless no-op (they left with the parent).
  const deleteItems = useCallback((itemIds: string[]) => {
    setState(s => {
      let next = s
      for (const id of itemIds) next = extractFromAnywhere(next, id)[0]
      return next
    })
  }, [])

  // Bulk state change (multi-select) — mirrors setItemState per id, including the
  // link-severing that a terminal (done/cancelled) state triggers on the younger sibling.
  const setStateForItems = useCallback((itemIds: string[], state: ItemState) => {
    setState(s => {
      let next = s
      for (const id of itemIds) {
        next = updateAnywhere(next, id, item => ({ ...item, state }))
        if (isTerminalState(state)) next = severLinkToYounger(next, id)
      }
      return next
    })
  }, [])

  // Bulk type conversion (multi-select) — mirrors convertItemType per id.
  const convertTypeForItems = useCallback((itemIds: string[], type: CalendarItem['type']) => {
    setState(s => {
      let next = s
      for (const id of itemIds) next = updateAnywhere(next, id, item => (
        type === 'block' ? { ...item, type, expanded: true } : { ...item, type }
      ))
      return next
    })
  }, [])

  // Bulk priority (multi-select) — mirrors setPriority per id.
  const setPriorityForItems = useCallback((itemIds: string[], priority: CalendarItem['priority']) => {
    setState(s => {
      let next = s
      for (const id of itemIds) next = updateAnywhere(next, id, item => ({ ...item, priority }))
      return next
    })
  }, [])

  // ── Duration ────────────────────────────────────────────────────────────────

  const setItemTime = useCallback((itemId: string, opts: { start?: string; end?: string }) => {
    setState(s => updateAnywhere(s, itemId, item => {
      const next = { ...item }
      if (opts.start) next.startTime = opts.start
      if (opts.end) next.endTime = opts.end
      return next
    }))
  }, [])

  // ── State & display ─────────────────────────────────────────────────────────

  // Completing/cancelling an elder *severs* its link to the immediate younger (the dependency is
  // met — the younger is freed for good, not merely un-greyed). A no-op when the younger isn't linked.
  function severLinkToYounger(s: AppState, itemId: string): AppState {
    const day = s.days[s.selectedDate]
    const group = resolveSiblings(day?.items ?? [], activeInbox(s).items, effectiveDivisions(day, divisionsRef.current), itemId)
    const younger = group?.siblings[group.index + 1]
    if (!younger?.linked) return s
    return updateAnywhere(s, younger.id, it => ({ ...it, linked: undefined }))
  }

  const toggleDone = useCallback((itemId: string) => {
    setState(s => {
      const day = s.days[s.selectedDate]
      const group = resolveSiblings(day?.items ?? [], activeInbox(s).items, effectiveDivisions(day, divisionsRef.current), itemId)
      const becomingDone = !!group && group.siblings[group.index].state !== 'done'
      const s2 = updateAnywhere(s, itemId, item => ({ ...item, state: item.state === 'done' ? 'todo' : 'done' }))
      return becomingDone ? severLinkToYounger(s2, itemId) : s2
    })
  }, [])

  const setItemState = useCallback((itemId: string, state: ItemState) => {
    setState(s => {
      const s2 = updateAnywhere(s, itemId, item => ({ ...item, state }))
      return isTerminalState(state) ? severLinkToYounger(s2, itemId) : s2
    })
  }, [])

  // Phase 15: link an item to the sibling above it (`+ `) or unlink it (`0+ `). Lock state
  // is derived at render from the elder's state — this only flips the flag.
  const setLinked = useCallback((itemId: string, linked: boolean) => {
    setState(s => updateAnywhere(s, itemId, item => ({ ...item, linked })))
  }, [])

  // Move `movingId` to sit immediately after `anchorId`, inheriting the anchor's placement
  // (top-level day item → its division; Inbox → cleared time/division; nested → its parent).
  // Used by chain-drag to re-attach a chain's tail behind its head after the head's move.
  const placeAfter = useCallback((movingId: string, anchorId: string) => {
    if (movingId === anchorId) return
    setState(s => {
      const [s2, moving] = extractFromAnywhere(s, movingId)
      if (!moving) return s
      // Inbox top-level anchor → holding semantics (no startTime/division). Searches ALL
      // inboxes (not just active) — this is a generic "wherever it lives" operation.
      for (let i = 0; i < s2.inboxes.length; i++) {
        const hIdx = s2.inboxes[i].items.findIndex(it => it.id === anchorId)
        if (hIdx !== -1) {
          const nextItems = [...s2.inboxes[i].items]
          nextItems.splice(hIdx + 1, 0, { ...moving, startTime: undefined, division: undefined })
          return replaceInbox(s2, s2.inboxes[i].id, nextItems)
        }
      }
      // Day trees: a top-level anchor lends its division; deeper anchors keep the moving item as-is.
      for (const [date, dayData] of Object.entries(s2.days)) {
        const topIdx = dayData.items.findIndex(i => i.id === anchorId)
        if (topIdx !== -1) {
          const next = [...dayData.items]
          next.splice(topIdx + 1, 0, { ...moving, division: dayData.items[topIdx].division })
          return { ...s2, days: { ...s2.days, [date]: { ...dayData, items: next } } }
        }
        const nested = insertAfterInTree(dayData.items, anchorId, moving)
        if (nested) return { ...s2, days: { ...s2.days, [date]: { ...dayData, items: nested } } }
      }
      // Nested Inbox anchor.
      for (let i = 0; i < s2.inboxes.length; i++) {
        const nested = insertAfterInTree(s2.inboxes[i].items, anchorId, moving)
        if (nested) return replaceInbox(s2, s2.inboxes[i].id, nested)
      }
      return s   // anchor vanished — abort (keeps the moving item where it was)
    })
  }, [])

  const toggleExpanded = useCallback((itemId: string) => {
    setState(s => updateAnywhere(s, itemId, item => ({
      ...item,
      expanded: !item.expanded,
    })))
  }, [])

  // ── Nesting ─────────────────────────────────────────────────────────────────

  const nestItem = useCallback((draggedId: string, parentId: string) => {
    if (draggedId === parentId) return
    setState(s => {
      const ib = activeInbox(s)
      const [nextItems, found] = extractItemFromTree(ib.items, draggedId)
      if (!found) return s
      const withNested = updateItemInTree(nextItems, parentId, parent => ({
        ...parent,
        children: [...parent.children, found],
        expanded: true,
      }))
      return replaceInbox(s, ib.id, withNested)
    })
  }, [])

  // Nest an item into another item, regardless of where either lives
  const nestItemInto = useCallback((draggedId: string, parentId: string) => {
    if (draggedId === parentId) return
    setState(s => {
      const [s2, extracted] = extractFromAnywhere(s, draggedId)
      if (!extracted) return s
      // R2: nesting pulls the item out of its sibling group — clear its link. (Chain-drag's head
      // is already unlinked; the tail rides placeAfter, which preserves links.)
      return updateAnywhere(s2, parentId, parent => ({
        ...parent,
        children: [...parent.children, { ...extracted, linked: undefined }],
        expanded: true,
      }))
    })
  }, [])

  const unnestItem = useCallback((itemId: string) => {
    setState(s => {
      const ib = activeInbox(s)
      let extracted: CalendarItem | null = null
      const nextItems = ib.items.map(item => {
        const [nextChildren, found] = extractItemFromTree(item.children, itemId)
        if (found) { extracted = found; return { ...item, children: nextChildren } }
        return item
      })
      if (!extracted) return s
      return replaceInbox(s, ib.id, [...nextItems, extracted])
    })
  }, [])

  const reorderChildren = useCallback((parentId: string, activeId: string, overId: string) => {
    setState(s => updateAnywhere(s, parentId, parent => {
      const next = reorderById(parent.children, activeId, overId)
      return next === parent.children ? parent : { ...parent, children: next }
    }))
  }, [])

  const reorderHolding = useCallback((activeId: string, overId: string) => {
    setState(s => {
      const ib = activeInbox(s)
      const next = reorderById(ib.items, activeId, overId)
      return next === ib.items ? s : replaceInbox(s, ib.id, next)
    })
  }, [])

  // `date` targets a specific day (Flow view passes the band's day); default is the selected day.
  const reorderDivisionItems = useCallback((activeId: string, overId: string, date?: string) => {
    setState(s => {
      const day = date ?? s.selectedDate
      const dayData = s.days[day] ?? { items: [] }
      const next = reorderById(dayData.items, activeId, overId)
      return next === dayData.items ? s : { ...s, days: { ...s.days, [day]: { ...dayData, items: next } } }
    })
  }, [])

  // ── Keyboard editing actions ─────────────────────────────────────────────────

  // Insert a new item after `afterId` (inside `parentId`'s children if given, else at top-level).
  // Returns the new item's ID so the caller can focus it. When `inheritChildren` is set (the
  // split case: Enter with text on the right), the new item below adopts `afterId`'s children
  // — the text after the cursor and the children move down together — leaving `afterId` childless.
  const createItem = useCallback((afterId: string, parentId: string | null, text = '', type?: ItemType, inheritChildren = false): string => {
    const id = newId('item')
    function insertAfterInList(items: CalendarItem[], division?: string): CalendarItem[] | null {
      const idx = items.findIndex(i => i.id === afterId)
      if (idx === -1) return null
      const source = items[idx]
      const adopt = inheritChildren && source.children.length > 0
      // R1: splice into a chain — the new item inherits `linked` from the sibling it displaces
      // downward, so inserting between two chained items keeps the chain connected. Gated to the
      // same division at the day's top level (the array can interleave bands).
      const below = items[idx + 1]
      const linked = !!(below?.linked && (division === undefined || below.division === division))
      const newItem = makeNewItem(id, {
        text,
        ...(type ? { type } : {}),
        ...(division ? { division } : {}),
        ...(linked ? { linked: true } : {}),
        ...(adopt ? { children: source.children, expanded: source.expanded } : {}),
      })
      const next = [...items]
      if (adopt) next[idx] = { ...source, children: [], expanded: false }
      next.splice(idx + 1, 0, newItem)
      return next
    }
    setState(s => {
      if (parentId) {
        return updateAnywhere(s, parentId, parent => {
          // Special case: afterId === parentId means "prepend to parent's children"
          if (afterId === parentId) return { ...parent, children: [makeNewItem(id, { text, ...(type ? { type } : {}) }), ...parent.children], expanded: true }
          const updated = insertAfterInList(parent.children)
          return updated ? { ...parent, children: updated } : parent
        })
      }
      const ib = activeInbox(s)
      const newItems = insertAfterInList(ib.items)
      if (newItems) return replaceInbox(s, ib.id, newItems)
      const dayData = s.days[s.selectedDate] ?? { items: [] }
      const idx = dayData.items.findIndex(i => i.id === afterId)
      if (idx !== -1) {
        // Inherit division so the new item renders in the same band as its sibling
        const next = insertAfterInList(dayData.items, dayData.items[idx].division)!
        return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: next } } }
      }
      return s
    })
    return id
  }, [])

  // Insert a new item immediately before `beforeId` (inside `parentId`'s children if given,
  // else at top-level). Mirrors createItem but inserts before instead of after; used by
  // Enter-at-start to push the current item (with its children) down. Returns the new ID.
  const createBefore = useCallback((beforeId: string, parentId: string | null, text = '', type?: ItemType): string => {
    const id = newId('item')
    const newItem = makeNewItem(id, { text, ...(type ? { type } : {}) })
    function insertBeforeInList(items: CalendarItem[]): CalendarItem[] | null {
      const idx = items.findIndex(i => i.id === beforeId)
      if (idx === -1) return null
      // R1: the displaced item below the new one is `beforeId` itself — link to preserve a chain.
      const linked = !!items[idx].linked
      const next = [...items]
      next.splice(idx, 0, { ...newItem, ...(linked ? { linked: true } : {}) })
      return next
    }
    setState(s => {
      if (parentId) {
        return updateAnywhere(s, parentId, parent => {
          const updated = insertBeforeInList(parent.children)
          return updated ? { ...parent, children: updated } : parent
        })
      }
      const ib = activeInbox(s)
      const newItems = insertBeforeInList(ib.items)
      if (newItems) return replaceInbox(s, ib.id, newItems)
      const dayData = s.days[s.selectedDate] ?? { items: [] }
      const idx = dayData.items.findIndex(i => i.id === beforeId)
      if (idx !== -1) {
        // Inherit division so the new item renders in the same band as the item it precedes;
        // link to it if it's linked (R1 — same group, so no extra division gate needed).
        const before = dayData.items[idx]
        const next = [...dayData.items]
        next.splice(idx, 0, { ...newItem, division: before.division, ...(before.linked ? { linked: true } : {}) })
        return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: next } } }
      }
      return s
    })
    return id
  }, [])

  const addItemToDivision = useCallback((divisionId: string | null): string => {
    const id = newId('item')
    const newItem = makeNewItem(id, divisionId ? { division: divisionId } : {})
    setState(s => {
      const dayData = s.days[s.selectedDate] ?? { items: [] }
      return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: [...dayData.items, newItem] } } }
    })
    return id
  }, [])

  const deleteItem = useCallback((itemId: string) => {
    setState(s => {
      const [s2] = extractFromAnywhere(s, itemId)
      return s2
    })
  }, [])

  // Make `itemId` a child of the item immediately before it in its sibling list.
  const indentItem = useCallback((itemId: string) => {
    // checkBand: true only at the top level of dayData.items — prevents cross-division indents.
    // Children of a block/task are already scoped to one context, so no check needed there.
    function tryIndent(items: CalendarItem[], checkBand: boolean): CalendarItem[] | null {
      const idx = items.findIndex(i => i.id === itemId)
      if (idx > 0) {
        if (checkBand && items[idx].division !== items[idx - 1].division) return null
        const item = items[idx]
        const prev = items[idx - 1]
        const next = [...items]
        // R2: the item leaves its sibling group to become a child — its `linked` no longer applies.
        next.splice(idx - 1, 2, { ...prev, children: [...prev.children, { ...item, linked: undefined }], expanded: true })
        return next
      }
      for (let i = 0; i < items.length; i++) {
        const newChildren = tryIndent(items[i].children, false)
        if (newChildren) {
          const next = [...items]
          next[i] = { ...items[i], children: newChildren }
          return next
        }
      }
      return null
    }
    setState(s => {
      const ib = activeInbox(s)
      const newItems = tryIndent(ib.items, false)
      if (newItems) return replaceInbox(s, ib.id, newItems)
      const dayData = s.days[s.selectedDate] ?? { items: [] }
      const newDayItems = tryIndent(dayData.items, true)
      if (newDayItems) return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: newDayItems } } }
      return s
    })
  }, [])

  // Promote `itemId` out of its parent — becomes the next sibling of its parent.
  const dedentItem = useCallback((itemId: string) => {
    // inheritDivision: when true, infer a division from the former parent so the item stays visible
    function tryDedent(items: CalendarItem[], inheritDivision: boolean): CalendarItem[] | null {
      for (let i = 0; i < items.length; i++) {
        const childIdx = items[i].children.findIndex(c => c.id === itemId)
        if (childIdx !== -1) {
          const item = items[i].children[childIdx]
          const parent = items[i]
          let movedItem = item
          if (inheritDivision && !item.division && parent.division) {
            movedItem = { ...item, division: parent.division }
          }
          // R1: the dedented item lands right after `parent`, displacing parent's old next sibling
          // (items[i+1]) downward — link to it if it's linked (so dedenting into a chain joins it);
          // otherwise drop any stale child-chain link. Gated to the same division at top level.
          const below = items[i + 1]
          const linked = !!(below?.linked && (movedItem.division === undefined || below.division === movedItem.division))
          movedItem = { ...movedItem, linked: linked ? true : undefined }
          const newParent = { ...parent, children: parent.children.filter((_, j) => j !== childIdx) }
          const next = [...items]
          next.splice(i, 1, newParent, movedItem)
          return next
        }
        const newChildren = tryDedent(items[i].children, inheritDivision)
        if (newChildren) {
          const next = [...items]
          next[i] = { ...items[i], children: newChildren }
          return next
        }
      }
      return null
    }
    setState(s => {
      const ib = activeInbox(s)
      const newItems = tryDedent(ib.items, false)
      if (newItems) return replaceInbox(s, ib.id, newItems)
      const dayData = s.days[s.selectedDate] ?? { items: [] }
      const newDayItems = tryDedent(dayData.items, true)
      if (newDayItems) return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: newDayItems } } }
      return s
    })
  }, [])

  const moveItemSibling = useCallback((itemId: string, direction: 'up' | 'down') => {
    setState(s => {
      // Returns [newItems, found] — found=true if itemId was located anywhere in the subtree.
      // If found but at boundary (no-op), returns original items (same ref).
      // R3: a chain moves as a unit. In a flat list the whole contiguous chain block hops one
      // neighbor (moveChainInList); a length-1 chain is the plain single-item move.
      function trySwapInChildren(items: CalendarItem[]): [CalendarItem[], boolean] {
        for (let i = 0; i < items.length; i++) {
          if (items[i].children.some(c => c.id === itemId)) {
            const moved = moveChainInList(items[i].children, chainIds(items[i].children, itemId), direction)
            if (!moved) return [items, true]   // at a boundary — found, no-op
            const next = [...items]
            next[i] = { ...items[i], children: moved }
            return [next, true]
          }
          const [newChildren, found] = trySwapInChildren(items[i].children)
          if (found) {
            if (newChildren === items[i].children) return [items, true]
            const next = [...items]
            next[i] = { ...items[i], children: newChildren }
            return [next, true]
          }
        }
        return [items, false]
      }

      const ib = activeInbox(s)
      const hIdx = ib.items.findIndex(i => i.id === itemId)
      if (hIdx !== -1) {
        const moved = moveChainInList(ib.items, chainIds(ib.items, itemId), direction)
        return moved ? replaceInbox(s, ib.id, moved) : s
      }

      const [newItems, foundInInbox] = trySwapInChildren(ib.items)
      if (foundInInbox) return newItems === ib.items ? s : replaceInbox(s, ib.id, newItems)

      const dayData = s.days[s.selectedDate] ?? { items: [] }

      const [newDayNested, foundNested] = trySwapInChildren(dayData.items)
      if (foundNested) {
        if (newDayNested === dayData.items) return s
        return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: newDayNested } } }
      }

      const item = dayData.items.find(i => i.id === itemId)
      if (!item) return s

      // The chain is contiguous within its band view (top-level groups by division). Within the
      // band, move the single outside neighbor across the whole block — applied to the full
      // (possibly interleaved) array by relocating that one item, so it's interleave-safe.
      const itemBand = item.division
      const bandItems = dayData.items.filter(i => i.division === itemBand)
      const chain = chainIds(bandItems, itemId)
      const bandHeadIdx = bandItems.findIndex(i => i.id === chain[0])
      const bandTailIdx = bandHeadIdx + chain.length - 1
      const neighborBandIdx = direction === 'up' ? bandHeadIdx - 1 : bandTailIdx + 1
      if (neighborBandIdx >= 0 && neighborBandIdx < bandItems.length) {
        const neighborId = bandItems[neighborBandIdx].id
        const next = [...dayData.items]
        const [neighbor] = next.splice(next.findIndex(i => i.id === neighborId), 1)
        const anchorIdx = next.findIndex(i => i.id === (direction === 'up' ? chain[chain.length - 1] : chain[0]))
        next.splice(direction === 'up' ? anchorIdx + 1 : anchorIdx, 0, neighbor)
        return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: next } } }
      }

      // At a band edge — move the whole chain to the adjacent band (this day's effective order),
      // re-homing every member's division and keeping their order + internal links.
      const BAND_ORDER: (Division | undefined)[] = [...effectiveDivisions(dayData, divisionsRef.current).map(d => d.id), undefined]
      const bandOrderIdx = BAND_ORDER.indexOf(itemBand)
      const targetBandIdx = direction === 'up' ? bandOrderIdx - 1 : bandOrderIdx + 1
      if (targetBandIdx < 0 || targetBandIdx >= BAND_ORDER.length) return s
      const targetBand = BAND_ORDER[targetBandIdx]

      const chainSet = new Set(chain)
      const movedChain = chain.map(cid => ({ ...dayData.items.find(i => i.id === cid)!, division: targetBand }))
      const remaining = dayData.items.filter(i => !chainSet.has(i.id))
      const next = [...remaining]
      if (direction === 'down') {
        const firstIdx = remaining.findIndex(i => i.division === targetBand)
        next.splice(firstIdx === -1 ? next.length : firstIdx, 0, ...movedChain)
      } else {
        let lastIdx = -1
        for (let i = 0; i < remaining.length; i++) if (remaining[i].division === targetBand) lastIdx = i
        next.splice(lastIdx + 1, 0, ...movedChain)
      }
      return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: next } } }
    })
  }, [])

  // ── Create ──────────────────────────────────────────────────────────────────

  const addHoldingItem = useCallback((text: string) => {
    const newItem: CalendarItem = {
      id: newId('hold'),
      type: 'task',
      text,
      children: [],
      state: 'todo',
      priority: 0,
      expanded: false,
      history: [{ type: 'created', at: nowISO() }],
    }
    setState(s => {
      const ib = activeInbox(s)
      return replaceInbox(s, ib.id, [...ib.items, newItem])
    })
  }, [])

  // ── Edit text ───────────────────────────────────────────────────────────────

  const editItem = useCallback((itemId: string, text: string) => {
    setState(s => updateAnywhere(s, itemId, item => ({ ...item, text })))
  }, [])

  // Merge `itemId` into the previous item (`prevId`): `prevId` takes `mergedText` and adopts
  // `itemId`'s children (appended after any it already has), then `itemId` is removed. Atomic
  // so the children never momentarily live under two parents. Inverse of an Enter-split — a
  // split moves children down to the new item, so this carries them back up on Backspace.
  // NOTE: when *both* items already have children this just concatenates the two lists; the
  // richer "merge two items both with children" semantics are deferred (see PLAN.md Future).
  const mergeIntoPrev = useCallback((prevId: string, itemId: string, mergedText: string) => {
    setState(s => {
      const [s2, removed] = extractFromAnywhere(s, itemId)
      if (!removed) return s
      return updateAnywhere(s2, prevId, prev => ({
        ...prev,
        text: mergedText,
        children: [...prev.children, ...removed.children],
        expanded: prev.children.length + removed.children.length > 0 ? true : prev.expanded,
      }))
    })
  }, [])

  const convertItemType = useCallback((itemId: string, type: CalendarItem['type']) => {
    // Blocks are containers shown expanded by default; converting to a block ensures its
    // children are visible (a task carries expanded:false, which would hide them).
    setState(s => updateAnywhere(s, itemId, item => (
      type === 'block' ? { ...item, type, expanded: true } : { ...item, type }
    )))
  }, [])

  const setPriority = useCallback((itemId: string, priority: CalendarItem['priority']) => {
    setState(s => updateAnywhere(s, itemId, item => ({ ...item, priority })))
  }, [])

  // Strip a deleted division's id from every inbox's items and from days that *track* the
  // settings template, so their orphaned items fall back into the "Anytime" band.
  // Days carrying their own division snapshot are skipped — they still render the
  // division (deletion in settings is prospective; see snapshotDivisionsThroughToday).
  const clearDivisionEverywhere = useCallback((divisionId: string) => {
    setState(s => {
      let inboxesChanged = false
      const inboxes = s.inboxes.map(ib => {
        const items = clearDivisionInTree(ib.items, divisionId)
        if (items !== ib.items) inboxesChanged = true
        return items === ib.items ? ib : { ...ib, items }
      })
      const days: Record<string, DayData> = {}
      let daysChanged = false
      for (const [date, dayData] of Object.entries(s.days)) {
        const items = dayData.divisions ? dayData.items : clearDivisionInTree(dayData.items, divisionId)
        if (items !== dayData.items) { daysChanged = true; days[date] = { ...dayData, items } }
        else days[date] = dayData
      }
      if (!inboxesChanged && !daysChanged) return s
      return { ...s, inboxes, days }
    })
  }, [])

  // ── Per-day division config (Phase 14) ──────────────────────────────────────

  // Freeze the outgoing division config into today + every materialized past day that
  // doesn't already carry its own snapshot. App calls this right before applying a
  // settings divisions change, so the change only affects future / untouched days.
  const snapshotDivisionsThroughToday = useCallback((config: DivisionConfig[]) => {
    setState(s => {
      const today = todayISO()
      const days = { ...s.days }
      let changed = false
      for (const [date, dayData] of Object.entries(days)) {
        if (date < today && !dayData.divisions) { days[date] = { ...dayData, divisions: config }; changed = true }
      }
      if (!days[today]?.divisions) {
        days[today] = { ...(days[today] ?? { items: [] }), divisions: config }
        changed = true
      }
      return changed ? { ...s, days } : s
    })
  }, [])

  // Edit one division's time window on the selected day. Copy-on-write: the first edit
  // snapshots the day's effective list into DayData.divisions, freezing the day against
  // later settings changes.
  const setDayDivisionWindow = useCallback((divisionId: string, startMinutes: number, endMinutes: number) => {
    setState(s => {
      const dayData = s.days[s.selectedDate] ?? { items: [] }
      const divisions = effectiveDivisions(dayData, divisionsRef.current)
        .map(d => d.id === divisionId ? { ...d, startMinutes, endMinutes } : d)
      return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, divisions } } }
    })
  }, [])

  const clearItemTime = useCallback((itemId: string) => {
    setState(s => updateAnywhere(s, itemId, item => {
      const next = { ...item }
      delete next.startTime
      delete next.endTime
      return next
    }))
  }, [])

  // ── Navigation ──────────────────────────────────────────────────────────────

  const navigatePrev = useCallback(() => {
    setState(s => {
      const [y, mo, d] = s.selectedDate.split('-').map(Number)
      const date = new Date(Date.UTC(y, mo - 1, d - 1))
      return { ...s, selectedDate: date.toISOString().slice(0, 10) }
    })
  }, [])

  const navigateNext = useCallback(() => {
    setState(s => {
      const [y, mo, d] = s.selectedDate.split('-').map(Number)
      const date = new Date(Date.UTC(y, mo - 1, d + 1))
      return { ...s, selectedDate: date.toISOString().slice(0, 10) }
    })
  }, [])

  const navigateToToday = useCallback(() => {
    setState(s => ({ ...s, selectedDate: todayISO() }))
  }, [])

  // Same-date guard: Flow view retargets the selection on every interaction (pointer/focus),
  // so this must be a no-op re-render when the date hasn't changed.
  const navigateToDate = useCallback((date: string) => {
    setState(s => s.selectedDate === date ? s : { ...s, selectedDate: date })
  }, [])

  // ── Persistence ─────────────────────────────────────────────────────────────

  const exportToFile = useCallback(() => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hissycal-${state.selectedDate}.json`
    a.click()
    URL.revokeObjectURL(url)
  }, [state])

  // Export the selected day's items as a date-decoupled DayTemplate file (holding excluded).
  const exportDay = useCallback(() => {
    const items = state.days[state.selectedDate]?.items ?? []
    const template: DayTemplate = { hissycalDayTemplate: 1, items }
    const blob = new Blob([JSON.stringify(template, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `hissycal-day-${state.selectedDate}.json`
    a.click()
    URL.revokeObjectURL(url)
  }, [state])

  // Append imported items (with fresh ids) into the currently-selected day.
  const importDayItems = useCallback((items: CalendarItem[]) => {
    setState(s => {
      const cloned = cloneItemsWithNewIds(items)
      const dayData = s.days[s.selectedDate] ?? { items: [] }
      return { ...s, days: { ...s.days, [s.selectedDate]: { ...dayData, items: [...dayData.items, ...cloned] } } }
    })
  }, [])

  const resetToSample = useCallback(() => setState(loadDemo()), [])

  const saveAsDemo = useCallback(() => {
    localStorage.setItem(DEMO_KEY, JSON.stringify(state))
  }, [state])

  const isNestedInHolding = useCallback((id: string) =>
    isNestedIn(activeInbox(state).items, id)
  , [state.inboxes, state.activeInboxId])

  // ── Inboxes (Phase 19) ──────────────────────────────────────────────────────

  const addInbox = useCallback(() => {
    setState(s => {
      const id = newId('inbox')
      return { ...s, inboxes: [...s.inboxes, { id, name: 'New Inbox', items: [] }], activeInboxId: id }
    })
  }, [])

  const renameInbox = useCallback((id: string, name: string) => {
    setState(s => ({ ...s, inboxes: s.inboxes.map(ib => ib.id === id ? { ...ib, name } : ib) }))
  }, [])

  // Blocked (no-op) if the inbox is non-empty or it's the last remaining inbox. If the
  // deleted inbox was active, switches activeInboxId to the first remaining inbox.
  const deleteInbox = useCallback((id: string) => {
    setState(s => {
      const target = s.inboxes.find(ib => ib.id === id)
      if (!target || target.items.length > 0 || s.inboxes.length <= 1) return s
      const inboxes = s.inboxes.filter(ib => ib.id !== id)
      const activeInboxId = s.activeInboxId === id ? inboxes[0].id : s.activeInboxId
      return { ...s, inboxes, activeInboxId }
    })
  }, [])

  const setActiveInbox = useCallback((id: string) => {
    setState(s => (s.activeInboxId === id || !s.inboxes.some(ib => ib.id === id)) ? s : { ...s, activeInboxId: id })
  }, [])

  // Recurse into one day's item tree: an unfinished (todo/doing) item is pulled out whole
  // (its subtree untouched); a finished (done/cancelled) item stays but is recursed into,
  // so a finished block can shed individual unfinished children while keeping finished ones.
  // `date`/`to` stamp a 'vacuumed' provenance entry on each extracted top-level item.
  function splitUnfinished(items: CalendarItem[], date: string, to: HistoryLocation): { kept: CalendarItem[]; vacuumed: CalendarItem[] } {
    const kept: CalendarItem[] = []
    const vacuumed: CalendarItem[] = []
    for (const item of items) {
      if (!isTerminalState(item.state)) {
        const entry: HistoryEntry = { type: 'vacuumed', at: nowISO(), from: { kind: 'day', date, division: item.division }, to }
        vacuumed.push({ ...item, startTime: undefined, division: undefined, linked: undefined, history: appendHistory(item.history, entry) })
        continue
      }
      const { kept: keptChildren, vacuumed: vacuumedChildren } = splitUnfinished(item.children, date, to)
      kept.push(keptChildren === item.children ? item : { ...item, children: keptChildren })
      vacuumed.push(...vacuumedChildren)
    }
    return { kept, vacuumed }
  }

  // Sweeps every unfinished (todo/doing) item out of every past day into a freshly
  // created inbox named "Vacuumed <today>", then switches to it. No-op (no empty inbox
  // created) when nothing is unfinished. Naturally idempotent — a second run finds
  // nothing left in past days.
  const vacuumUnfinishedItems = useCallback(() => {
    setState(s => {
      const today = todayISO()
      const pastDates = Object.keys(s.days).filter(d => d < today).sort()
      const id = newId('inbox')
      const name = `Vacuumed ${today}`
      const to: HistoryLocation = { kind: 'inbox', inboxId: id, inboxName: name }
      const vacuumedItems: CalendarItem[] = []
      const days = { ...s.days }
      for (const date of pastDates) {
        const { kept, vacuumed } = splitUnfinished(days[date].items, date, to)
        if (vacuumed.length > 0) days[date] = { ...days[date], items: kept }
        vacuumedItems.push(...vacuumed)
      }
      if (vacuumedItems.length === 0) return s
      const inboxes = [...s.inboxes, { id, name, items: vacuumedItems }]
      return { ...s, days, inboxes, activeInboxId: id }
    })
  }, [])

  return {
    state,
    selectedDayItems,
    moveItemToSlot,
    moveItemToDivision,
    rescheduleItem,
    moveItemToHolding,
    moveItemsToHolding,
    rescheduleItems,
    deleteItems,
    setStateForItems,
    convertTypeForItems,
    setPriorityForItems,
    setItemTime,
    toggleDone,
    setItemState,
    setLinked,
    placeAfter,
    toggleExpanded,
    nestItem,
    nestItemInto,
    unnestItem,
    reorderChildren,
    reorderHolding,
    reorderDivisionItems,
    editItem,
    mergeIntoPrev,
    createItem,
    createBefore,
    addItemToDivision,
    deleteItem,
    indentItem,
    dedentItem,
    moveItemSibling,
    convertItemType,
    setPriority,
    clearItemTime,
    clearDivisionEverywhere,
    snapshotDivisionsThroughToday,
    setDayDivisionWindow,
    navigatePrev,
    navigateNext,
    navigateToToday,
    navigateToDate,
    addHoldingItem,
    exportToFile,
    exportDay,
    importDayItems,
    resetToSample,
    saveAsDemo,
    isNestedInHolding,
    addInbox,
    renameInbox,
    deleteInbox,
    setActiveInbox,
    vacuumUnfinishedItems,
    refresh,
    refreshing,
    unsynced,
    conflict,
    resolveConflictLoadLatest,
    resolveConflictKeepMine,
  }
}
