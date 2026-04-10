import { useState, useEffect, useCallback } from 'react'
import type { AppState, CalendarItem, Division, DayData } from './types'
import { sampleData } from './sampleData'

const STORAGE_KEY = 'hissycal-state-v4'
const DEMO_KEY = 'hissycal-demo-v4'

function loadDemo(): AppState {
  try {
    const raw = localStorage.getItem(DEMO_KEY)
    if (raw) return { ...(JSON.parse(raw) as AppState), selectedDate: TODAY }
  } catch { /* ignore */ }
  return { ...sampleData, selectedDate: TODAY }
}

function localDateString(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

const TODAY = localDateString()

function reorderById(items: CalendarItem[], activeId: string, overId: string): CalendarItem[] {
  const oldIdx = items.findIndex(i => i.id === activeId)
  const newIdx = items.findIndex(i => i.id === overId)
  if (oldIdx === -1 || newIdx === -1 || oldIdx === newIdx) return items
  const next = [...items]
  const [moved] = next.splice(oldIdx, 1)
  next.splice(newIdx, 0, moved)
  return next
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...(JSON.parse(raw) as AppState), selectedDate: TODAY }
  } catch { /* ignore */ }
  return { ...sampleData, selectedDate: TODAY }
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

function hasItem(items: CalendarItem[], id: string): boolean {
  return items.some(i => i.id === id || hasItem(i.children, id))
}

function isNestedIn(items: CalendarItem[], id: string): boolean {
  return items.some(item =>
    item.children.some(c => c.id === id) || isNestedIn(item.children, id)
  )
}

// Update an item wherever it lives (any day or holding)
function updateAnywhere(
  state: AppState,
  itemId: string,
  updater: (item: CalendarItem) => CalendarItem
): AppState {
  const updatedHolding = updateItemInTree(state.holdingItems, itemId, updater)
  if (updatedHolding !== state.holdingItems) return { ...state, holdingItems: updatedHolding }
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
  // Try holding
  const [h2, fromHolding] = extractItemFromTree(state.holdingItems, itemId)
  if (fromHolding) return [{ ...state, holdingItems: h2 }, fromHolding]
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

// ── Store hook ────────────────────────────────────────────────────────────────

export function useCalendarStore() {
  const [state, setState] = useState<AppState>(loadState)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const selectedDay: DayData = state.days[state.selectedDate] ?? { items: [] }
  const selectedDayItems = selectedDay.items

  // ── Scheduling ──────────────────────────────────────────────────────────────

  const moveItemToSlot = useCallback((itemId: string, scheduledTime: string) => {
    setState(s => {
      // No-op guard: already at this time on this day (top-level)
      const existing = s.days[s.selectedDate]?.items
      const alreadyThere = existing?.find(i => i.id === itemId)
      if (alreadyThere?.scheduledTime === scheduledTime) return s

      const [s2, extracted] = extractFromAnywhere(s, itemId)
      if (!extracted) return s

      const updated: CalendarItem = { ...extracted, scheduledTime, division: undefined }
      const dayData = s2.days[s2.selectedDate] ?? { items: [] }
      return {
        ...s2,
        days: { ...s2.days, [s2.selectedDate]: { ...dayData, items: [...dayData.items, updated] } },
      }
    })
  }, [])

  const moveItemToDivision = useCallback((itemId: string, division: Division) => {
    setState(s => {
      const [s2, extracted] = extractFromAnywhere(s, itemId)
      if (!extracted) return s
      const updated: CalendarItem = { ...extracted, division }
      const dayData = s2.days[s2.selectedDate] ?? { items: [] }
      return {
        ...s2,
        days: { ...s2.days, [s2.selectedDate]: { ...dayData, items: [...dayData.items, updated] } },
      }
    })
  }, [])

  const moveItemToHolding = useCallback((itemId: string) => {
    setState(s => {
      const [s2, extracted] = extractFromAnywhere(s, itemId)
      if (!extracted) return s
      const updated = { ...extracted, scheduledTime: undefined, division: undefined }
      return { ...s2, holdingItems: [...s2.holdingItems, updated] }
    })
  }, [])

  // ── Duration ────────────────────────────────────────────────────────────────

  const setItemDuration = useCallback((itemId: string, durationMinutes: number) => {
    setState(s => updateAnywhere(s, itemId, item => ({
      ...item,
      durationMinutes: Math.max(15, Math.round(durationMinutes / 15) * 15),
    })))
  }, [])

  // ── State & display ─────────────────────────────────────────────────────────

  const toggleDone = useCallback((itemId: string) => {
    setState(s => updateAnywhere(s, itemId, item => ({
      ...item,
      state: item.state === 'done' ? 'todo' : 'done',
    })))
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
      const [nextHolding, found] = extractItemFromTree(s.holdingItems, draggedId)
      if (!found) return s
      const withNested = updateItemInTree(nextHolding, parentId, parent => ({
        ...parent,
        children: [...parent.children, found],
        expanded: true,
      }))
      return { ...s, holdingItems: withNested }
    })
  }, [])

  // Nest an item into another item, regardless of where either lives
  const nestItemInto = useCallback((draggedId: string, parentId: string) => {
    if (draggedId === parentId) return
    setState(s => {
      const [s2, extracted] = extractFromAnywhere(s, draggedId)
      if (!extracted) return s
      return updateAnywhere(s2, parentId, parent => ({
        ...parent,
        children: [...parent.children, extracted],
        expanded: true,
      }))
    })
  }, [])

  const unnestItem = useCallback((itemId: string) => {
    setState(s => {
      let extracted: CalendarItem | null = null
      const nextHolding = s.holdingItems.map(item => {
        const [nextChildren, found] = extractItemFromTree(item.children, itemId)
        if (found) { extracted = found; return { ...item, children: nextChildren } }
        return item
      })
      if (!extracted) return s
      return { ...s, holdingItems: [...nextHolding, extracted] }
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
      const next = reorderById(s.holdingItems, activeId, overId)
      return next === s.holdingItems ? s : { ...s, holdingItems: next }
    })
  }, [])

  // ── Create ──────────────────────────────────────────────────────────────────

  const addHoldingItem = useCallback((text: string) => {
    const newItem: CalendarItem = {
      id: `hold-${Date.now()}`,
      type: 'task',
      text,
      children: [],
      durationMinutes: 30,
      state: 'todo',
      priority: 0,
      expanded: false,
    }
    setState(s => ({ ...s, holdingItems: [...s.holdingItems, newItem] }))
  }, [])

  // ── Edit text ───────────────────────────────────────────────────────────────

  const editItem = useCallback((itemId: string, text: string) => {
    setState(s => updateAnywhere(s, itemId, item => ({ ...item, text })))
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
    setState(s => ({ ...s, selectedDate: localDateString() }))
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

  const resetToSample = useCallback(() => setState(loadDemo()), [])

  const saveAsDemo = useCallback(() => {
    localStorage.setItem(DEMO_KEY, JSON.stringify(state))
  }, [state])

  const isNestedInHolding = useCallback((id: string) =>
    isNestedIn(state.holdingItems, id)
  , [state.holdingItems])

  return {
    state,
    selectedDayItems,
    moveItemToSlot,
    moveItemToDivision,
    moveItemToHolding,
    setItemDuration,
    toggleDone,
    toggleExpanded,
    nestItem,
    nestItemInto,
    unnestItem,
    reorderChildren,
    reorderHolding,
    editItem,
    navigatePrev,
    navigateNext,
    navigateToToday,
    addHoldingItem,
    exportToFile,
    resetToSample,
    saveAsDemo,
    isNestedInHolding,
  }
}
