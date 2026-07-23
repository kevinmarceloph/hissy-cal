import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { effectiveDivisions, findItemById, rangeBetween } from './utils'
import {
  DndContext,
  pointerWithin,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { CalendarItem, Division, ItemState, Priority } from './types'
import { useCalendarStore } from './store'
import { ItemCallbacksContext } from './context/ItemCallbacks'
import { findChain, flatDayOrder, flatHoldingOrder, splitDateSuffix, stepCursor, todayISO } from './utils'
import DayView from './components/DayView'
import FlowView from './components/FlowView'
import HoldingArea from './components/HoldingArea'
import ThemePicker from './components/ThemePicker'
import SettingsPanel from './components/SettingsPanel'
import { useTheme } from './hooks/useTheme'
import { useSettings } from './hooks/useSettings'
import { isBackendEnabled, getApiToken, setApiToken } from './api/state'

function formatDate(iso: string) {
  const d = new Date(iso + 'T00:00:00')
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

export default function App() {
  // Single useSettings instance — passed into the store so settings sync over the backend,
  // and threaded through the UI (SettingsPanel, ItemCallbacks) so edits apply live everywhere.
  const settings = useSettings()
  const { divisions, categories, dayStartHour, setDivisions, setCategories, setDayStartHour } = settings
  const {
    state,
    selectedDayItems,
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
    editItem,
    mergeIntoPrev,
    createItem,
    createBefore,
    deleteItem,
    indentItem,
    dedentItem,
    moveItemSibling,
    convertItemType,
    setPriority,
    clearItemTime,
    snapshotDivisionsThroughToday,
    setDayDivisionWindow,
    nestItemInto,
    unnestItem,
    reorderChildren,
    reorderHolding,
    reorderDivisionItems,
    navigatePrev,
    navigateNext,
    navigateToToday,
    navigateToDate,
    addHoldingItem,
    addItemToDivision,
    isNestedInHolding,
    clearDivisionEverywhere,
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
  } = useCalendarStore(settings)


  const { theme, setTheme } = useTheme()
  // The selected day's effective division list: its own snapshot when customized,
  // else the settings template. Everything rendering/ordering the day uses this.
  const dayDivisions = useMemo(
    () => effectiveDivisions(state.days[state.selectedDate], divisions),
    [state.days, state.selectedDate, divisions],
  )
  const divisionsForDate = useCallback(
    (date: string) => effectiveDivisions(state.days[date], divisions),
    [state.days, divisions],
  )
  const DIVISION_IDS = useMemo(() => new Set([...dayDivisions.map(d => d.id), 'anytime']), [dayDivisions])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false)

  // Phase 18: view mode — the classic single-day view, or Flow (continuous scroll of days
  // from today onwards). Remembered per device.
  const [viewMode, setViewMode] = useState<'day' | 'flow'>(
    () => localStorage.getItem('hissycal-viewmode') === 'flow' ? 'flow' : 'day',
  )
  useEffect(() => { localStorage.setItem('hissycal-viewmode', viewMode) }, [viewMode])
  // Bumped by the Today button in Flow mode; tells the FlowView to scroll back to the top.
  const [flowTopSignal, setFlowTopSignal] = useState(0)

  // Settings division edits apply prospectively: freeze the outgoing config into
  // today + materialized past days first, so the change only reaches future /
  // untouched days. (Server-adopted settings bypass this — they go through the
  // store's setters directly.)
  const handleChangeDivisions = useCallback((next: typeof divisions) => {
    snapshotDivisionsThroughToday(divisions)
    setDivisions(next)
  }, [divisions, setDivisions, snapshotDivisionsThroughToday])

  const handleDeleteDivision = useCallback((id: string) => {
    snapshotDivisionsThroughToday(divisions)
    setDivisions(divisions.filter(d => d.id !== id))
    clearDivisionEverywhere(id)
  }, [divisions, setDivisions, clearDivisionEverywhere, snapshotDivisionsThroughToday])

  const [focusedItemId, setFocusedItemId] = useState<string | null>(null)
  const focusedItemIdRef = useRef<string | null>(null)
  const focusCursorAtRef = useRef<number | null>(null)
  // Phase 17 (modal editing): the Normal-mode cursor — the always-visible current item.
  // While editing it tracks focusedItemId; it persists after Esc/blur drop to Normal mode.
  const [cursorItemId, setCursorItemId] = useState<string | null>(null)
  const cursorItemIdRef = useRef<string | null>(null)
  const setCursor = useCallback((id: string | null) => {
    cursorItemIdRef.current = id
    setCursorItemId(id)
  }, [])
  // Enter Edit mode on `id` (and set the cursor there). onFocusItem(null) exits to nothing.
  const onFocusItem = useCallback((id: string | null, cursorPos?: number) => {
    focusCursorAtRef.current = cursorPos ?? null
    focusedItemIdRef.current = id  // sync update so blur handlers can guard against stomping navigation
    setFocusedItemId(id)
    setCursor(id)
  }, [setCursor])
  // Exit Edit→Normal mode, keeping the cursor (indicator) on the item.
  const onExitEdit = useCallback((id: string) => {
    focusedItemIdRef.current = null
    setFocusedItemId(null)
    setCursor(id)
  }, [setCursor])
  // Move the cursor in Normal mode without entering Edit (also used to land on a neighbor
  // after an empty item is removed). Clears any edit focus.
  const onSetCursor = useCallback((id: string | null) => {
    focusedItemIdRef.current = null
    setFocusedItemId(null)
    setCursor(id)
  }, [setCursor])

  // The active inbox's items — the only inbox ever rendered/interactive (a switcher, not
  // simultaneous panels). Replaces every former `state.holdingItems` read.
  const activeInboxItems = useMemo(
    () => state.inboxes.find(ib => ib.id === state.activeInboxId)?.items ?? [],
    [state.inboxes, state.activeInboxId],
  )

  const dayFlatOrder = useMemo(() => flatDayOrder(selectedDayItems, dayDivisions), [selectedDayItems, dayDivisions])
  const holdingFlatOrder = useMemo(() => flatHoldingOrder(activeInboxItems), [activeInboxItems])

  // Phase 17: Normal-mode keyboard. Active only when a cursor exists but no item is being
  // edited (focusedItemId === null). Esc/Enter re-enter Edit on the cursor item; ↑/↓ (and
  // k/j) walk it through the combined day+inbox visual order. Bails when focus is in any
  // other text field (e.g. a TimeField) or while a modal is open, so it never hijacks typing.
  useEffect(() => {
    if (focusedItemId !== null || cursorItemId === null) return
    function onKeyDown(e: KeyboardEvent) {
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      if (settingsOpen || conflict) return
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        onFocusItem(cursorItemId)
        return
      }
      const order = [...dayFlatOrder, ...holdingFlatOrder]
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault()
        const next = stepCursor(order, cursorItemId, 'down')
        if (next) onSetCursor(next)
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault()
        const prev = stepCursor(order, cursorItemId, 'up')
        if (prev) onSetCursor(prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [focusedItemId, cursorItemId, dayFlatOrder, holdingFlatOrder, settingsOpen, conflict, onFocusItem, onSetCursor])

  // Up-arrow from the day's first item reveals the (otherwise hidden) Anytime band by
  // adding an item there and focusing it. No-op when Anytime already holds items — the
  // first item is then itself an Anytime item, so there's nowhere further up to go.
  const onRevealAnytime = useCallback(() => {
    const known = new Set(dayDivisions.map(d => d.id))
    const hasAnytime = selectedDayItems.some(i => !i.division || !known.has(i.division))
    if (hasAnytime) return
    onFocusItem(addItemToDivision(null))
  }, [dayDivisions, selectedDayItems, addItemToDivision, onFocusItem])

  // Multi-select (Phase 10) — mode is active iff the set is non-empty; it exits on its
  // own when the last item is unselected or a bulk action consumes the selection.
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set())
  const findAnywhere = useCallback(
    (id: string) => findItemById(selectedDayItems, id) ?? state.inboxes.reduce<CalendarItem | null>((found, ib) => found ?? findItemById(ib.items, id), null),
    [selectedDayItems, state.inboxes],
  )

  const onToggleSelected = useCallback((id: string) => {
    setSelectedItemIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  // Shift-click ('range') selects everything between the edited item and the clicked one;
  // Ctrl/Cmd-click ('pair') selects just the two. Blocks participate — their accent line is
  // the selection bullet, so a range may include them.
  const onModifierSelect = useCallback((anchorId: string, targetId: string, kind: 'range' | 'pair') => {
    const ids = kind === 'pair'
      ? [anchorId, targetId]
      : rangeBetween([...dayFlatOrder, ...holdingFlatOrder], anchorId, targetId)
    setSelectedItemIds(prev => new Set([...prev, ...ids]))
  }, [dayFlatOrder, holdingFlatOrder])

  // Drop selected ids that no longer exist in the visible trees (deleted, or the user
  // navigated to another day) so the mode can't get stuck on invisible items.
  useEffect(() => {
    setSelectedItemIds(prev => {
      if (prev.size === 0) return prev
      const next = new Set([...prev].filter(id => findAnywhere(id)))
      return next.size === prev.size ? prev : next
    })
  }, [findAnywhere])

  // Bulk actions consume the whole selection, in visual order (parents before children).
  const orderedSelectedIds = useCallback(() => {
    const order = [...dayFlatOrder, ...holdingFlatOrder]
    const ordered = order.filter(id => selectedItemIds.has(id))
    const hidden = [...selectedItemIds].filter(id => !order.includes(id)) // collapsed children
    return [...ordered, ...hidden]
  }, [dayFlatOrder, holdingFlatOrder, selectedItemIds])

  const onMoveSelectedToHolding = useCallback(() => {
    moveItemsToHolding(orderedSelectedIds())
    setSelectedItemIds(new Set())
  }, [moveItemsToHolding, orderedSelectedIds])

  const onMoveSelectedToToday = useCallback(() => {
    rescheduleItems(orderedSelectedIds(), todayISO(dayStartHour))
    setSelectedItemIds(new Set())
  }, [rescheduleItems, orderedSelectedIds, dayStartHour])

  const onDeleteSelected = useCallback(() => {
    deleteItems(orderedSelectedIds())
    setSelectedItemIds(new Set())
  }, [deleteItems, orderedSelectedIds])

  const onSetStateForSelected = useCallback((state: ItemState) => {
    setStateForItems(orderedSelectedIds(), state)
    setSelectedItemIds(new Set())
  }, [setStateForItems, orderedSelectedIds])

  const onConvertTypeForSelected = useCallback((type: CalendarItem['type']) => {
    convertTypeForItems(orderedSelectedIds(), type)
    setSelectedItemIds(new Set())
  }, [convertTypeForItems, orderedSelectedIds])

  const onSetPriorityForSelected = useCallback((priority: Priority) => {
    setPriorityForItems(orderedSelectedIds(), priority)
    setSelectedItemIds(new Set())
  }, [setPriorityForItems, orderedSelectedIds])

  const onRescheduleSelected = useCallback((date: string, division?: Division) => {
    rescheduleItems(orderedSelectedIds(), date, division)
    setSelectedItemIds(new Set())
  }, [rescheduleItems, orderedSelectedIds])

  const onMergeWithPrev = useCallback((itemId: string, currentText: string): { prevId: string; cursorPos: number } | null => {
    const dayIdx = dayFlatOrder.indexOf(itemId)
    if (dayIdx > 0) {
      const prevId = dayFlatOrder[dayIdx - 1]
      const prevItem = findItemById(selectedDayItems, prevId)
      if (!prevItem) return null
      const joinPos = prevItem.text.length
      mergeIntoPrev(prevId, itemId, prevItem.text + currentText)
      return { prevId, cursorPos: joinPos }
    }
    const holdingIdx = holdingFlatOrder.indexOf(itemId)
    if (holdingIdx > 0) {
      const prevId = holdingFlatOrder[holdingIdx - 1]
      const prevItem = findItemById(activeInboxItems, prevId)
      if (!prevItem) return null
      const joinPos = prevItem.text.length
      mergeIntoPrev(prevId, itemId, prevItem.text + currentText)
      return { prevId, cursorPos: joinPos }
    }
    return null
  }, [dayFlatOrder, holdingFlatOrder, selectedDayItems, activeInboxItems, mergeIntoPrev])

  const [activeDragId, setActiveDragId] = useState<string | null>(null)
  const [overContainerId, setOverContainerId] = useState<string | null>(null)
  const [overItemId, setOverItemId] = useState<string | null>(null)
  const [nestTargetId, setNestTargetId] = useState<string | null>(null)
  const [debugOverId, setDebugOverId] = useState<string | null>(null)

  // Sidebar width state (resizable) + collapsed
  const [sidebarWidth, setSidebarWidth] = useState(500)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
  const sidebarResizeRef = useRef<{ startX: number; startWidth: number } | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  )

  function handleDragStart(event: DragStartEvent) {
    setActiveDragId(String(event.active.id))
  }

  function handleDragOver(event: DragOverEvent) {
    const { over } = event
    if (!over) {
      setOverContainerId(null)
      setOverItemId(null)
      setNestTargetId(null)
      setDebugOverId(null)
      return
    }
    const targetId = String(over.id)
    setDebugOverId(targetId)

    // Nest zone — keep overItemId so the SplitDropZone stays visible
    if (targetId.startsWith('nest-')) {
      setNestTargetId(targetId.replace('nest-', ''))
      return
    }
    setNestTargetId(null)

    // Reorder-in-block slot — keep overItemId so SplitDropZone stays visible
    if (targetId.startsWith('reorder-')) {
      const blockId = over.data.current?.blockId as string | undefined
      if (blockId) setOverContainerId(blockId)
      return
    }

    // Named containers — reset overItemId
    if (targetId === 'holding') { setOverContainerId('holding'); setOverItemId(null); return }
    if (targetId.startsWith('block-')) { setOverContainerId(targetId.replace('block-', '')); setOverItemId(null); return }
    if (targetId.startsWith('division-')) { setOverItemId(null); return }

    // Regular sortable item — read container from its drag data
    const blockId = over.data.current?.blockId as string | undefined
    const parentId = over.data.current?.parentId as string | undefined
    setOverContainerId(blockId ?? parentId ?? null)
    setOverItemId(targetId)
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragId(null)
    setOverContainerId(null)
    setOverItemId(null)
    setNestTargetId(null)
    setDebugOverId(null)
    const { active, over } = event
    if (!over) return

    const draggedId = String(active.id)
    const targetId = String(over.id)
    const activeParentId = active.data.current?.parentId as string | undefined
    const overParentId = over.data.current?.parentId as string | undefined

    // Phase 15: a linked chain drags as a unit. Move the head through the normal rules, then
    // re-attach the tail behind it (placeAfter). Dropping a chain onto one of its own members
    // is a no-op. Unlinked items have a length-1 chain → identical to the old single-item path.
    const chain = findChain(selectedDayItems, activeInboxItems, dayDivisions, draggedId)
    if (chain.length > 1 && chain.includes(targetId)) return

    // The single-item move, parameterized by subject id so the chain head can stand in for
    // the grabbed member (head and grabbed member are siblings → same active/over context).
    function moveOne(id: string) {
      // Nest into any item
      if (targetId.startsWith('nest-')) {
        nestItemInto(id, targetId.replace('nest-', ''))
        return
      }
      // Reorder within the same container (division or block children). Flow view namespaces
      // division containers as "<divId>@<date>" — a date suffix always means a division band.
      if (activeParentId && activeParentId === overParentId) {
        const { base, date } = splitDateSuffix(activeParentId)
        if (date || DIVISION_IDS.has(base)) reorderDivisionItems(id, targetId, date)
        else if (activeParentId === 'holding') reorderHolding(id, targetId)
        else reorderChildren(activeParentId, id, targetId)
        return
      }
      // Dropped onto an item in a different container. A dated division container on another
      // day is a cross-day move (re-schedule); "anytime" clears the band.
      if (overParentId && overParentId !== activeParentId) {
        const { base, date } = splitDateSuffix(overParentId)
        if (date) rescheduleItem(id, date, base === 'anytime' ? undefined : base)
        else if (DIVISION_IDS.has(base)) moveItemToDivision(id, base)
        else if (overParentId === 'holding') moveItemToHolding(id)
        else nestItemInto(id, overParentId)
        return
      }
      // Drop to holding
      if (targetId === 'holding') {
        if (isNestedInHolding(id)) unnestItem(id)
        else moveItemToHolding(id)
        return
      }
      // Drop onto a block container
      if (targetId.startsWith('block-')) {
        nestItemInto(id, targetId.replace('block-', ''))
        return
      }
      // Reorder-in-block drop zone (SplitDropZone "beside" inside a block)
      if (targetId.startsWith('reorder-')) {
        const afterId = over!.data.current?.afterId as string | undefined
        const blockId = over!.data.current?.blockId as string | undefined
        if (!blockId) return
        if (activeParentId === blockId) { if (afterId) reorderChildren(blockId, id, afterId) }
        else nestItemInto(id, blockId)
        return
      }
      // Drop into a division band (dated ⇒ Flow view band on a specific day)
      if (targetId.startsWith('division-')) {
        const { base, date } = splitDateSuffix(targetId.replace('division-', ''))
        if (date) rescheduleItem(id, date, base === 'anytime' ? undefined : base)
        else moveItemToDivision(id, base as Division)
        return
      }
    }

    moveOne(chain[0])
    // Functional setState composes: each placeAfter sees the prior move's result, so the tail
    // lands contiguous and in order right behind the head.
    for (let i = 1; i < chain.length; i++) placeAfter(chain[i], chain[i - 1])
  }

  // Sidebar horizontal resize
  const handleSidebarResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    sidebarResizeRef.current = { startX: e.clientX, startWidth: sidebarWidth }

    function onMouseMove(ev: MouseEvent) {
      if (!sidebarResizeRef.current) return
      const delta = sidebarResizeRef.current.startX - ev.clientX
      setSidebarWidth(Math.max(180, Math.min(500, sidebarResizeRef.current.startWidth + delta)))
    }
    function onMouseUp() {
      sidebarResizeRef.current = null
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
  }, [sidebarWidth])

  const localToday = todayISO(dayStartHour)
  const isToday = state.selectedDate === localToday
  const isPastDay = !isToday && state.selectedDate < localToday
  const label = formatDate(state.selectedDate)

  const dayActions = [
    {
      label: 'Vacuum',
      onClick: () => { vacuumUnfinishedItems(); setSidebarCollapsed(false) },
      title: 'Collect unfinished items from previous days into a new inbox',
    },
  ]

  return (
    <div className="flex flex-col h-screen bg-slate-100">
      {/* Top bar */}
      <header className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-white border-b border-slate-200 shadow-sm flex-shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <span className="flex items-center gap-1.5">
            <img src={`${import.meta.env.BASE_URL}favicon.png`} alt="" className="w-6 h-6 flex-shrink-0" />
            <span className="hidden sm:inline text-base font-semibold text-slate-800 tracking-tight">HissyCal</span>
          </span>
          <div className="flex items-center gap-1">
            {viewMode === 'day' && (
              <>
                <button
                  onClick={navigatePrev}
                  className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-400 text-lg leading-none"
                >
                  ‹
                </button>
                <span className="text-sm font-medium text-slate-600 min-w-[100px] text-center whitespace-nowrap">{label}</span>
                <button
                  onClick={navigateNext}
                  className="w-6 h-6 flex items-center justify-center rounded hover:bg-slate-100 text-slate-400 text-lg leading-none"
                >
                  ›
                </button>
              </>
            )}
            <button
              onClick={() => { navigateToToday(); if (viewMode === 'flow') setFlowTopSignal(s => s + 1) }}
              disabled={viewMode === 'day' && isToday}
              className="ml-1 text-xs px-2 py-0.5 rounded border border-slate-200 text-slate-400 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-default"
            >
              Today
            </button>
            {/* Phase 18: view toggle — single day vs the continuous Flow scroll */}
            <div className="ml-1 flex rounded border border-slate-200 overflow-hidden text-xs">
              {(['day', 'flow'] as const).map(mode => (
                <button
                  key={mode}
                  // Entering Flow resets the (now-invisible) selected date to today so
                  // selected-date actions can't target a stale day before any interaction.
                  onClick={() => { setViewMode(mode); if (mode === 'flow') navigateToToday() }}
                  className={`px-2 py-0.5 ${viewMode === mode ? 'bg-indigo-50 text-indigo-600 font-medium' : 'text-slate-400 hover:bg-slate-50'}`}
                >
                  {mode === 'day' ? 'Day' : 'Flow'}
                </button>
              ))}
            </div>
          </div>
        </div>
        {/* Desktop controls */}
        <div className="hidden xl:flex items-center gap-2">
          {unsynced && !conflict && (
            <span
              title="Unsynced changes — they'll sync automatically when the connection returns"
              className="flex items-center gap-1.5 text-xs text-amber-600 whitespace-nowrap"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Unsynced
            </span>
          )}
          <ThemePicker theme={theme} onChange={setTheme} />
          <button
            onClick={() => setSettingsOpen(true)}
            aria-label="Settings"
            title="Day divisions & settings"
            className="w-7 h-7 flex items-center justify-center rounded border border-slate-200 text-slate-400 hover:bg-slate-50 hover:text-slate-600 text-sm leading-none"
          >
            ⚙
          </button>
          {dayActions.map(a => (
            <button
              key={a.label}
              onClick={a.onClick}
              title={a.title}
              className="text-xs px-3 py-1.5 rounded border border-slate-200 text-slate-500 hover:bg-slate-50 whitespace-nowrap"
            >
              {a.label}
            </button>
          ))}
        </div>

        {/* Mobile / tablet overflow menu */}
        <div className="relative xl:hidden">
          <button
            onClick={() => setHeaderMenuOpen(o => !o)}
            aria-label="Menu"
            aria-expanded={headerMenuOpen}
            className="w-8 h-8 flex items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 text-lg leading-none"
          >
            ⋯
          </button>
          {unsynced && !conflict && (
            <span
              title="Unsynced changes — they'll sync automatically when the connection returns"
              className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white"
            />
          )}
          {headerMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setHeaderMenuOpen(false)} />
              <div className="absolute right-0 top-full mt-1 z-50 w-44 rounded-lg border border-slate-200 bg-white shadow-lg py-1 flex flex-col">
                <div className="px-3 py-2 border-b border-slate-100 flex justify-center">
                  <ThemePicker theme={theme} onChange={setTheme} />
                </div>
                <button
                  onClick={() => { setSettingsOpen(true); setHeaderMenuOpen(false) }}
                  className="text-left text-sm px-3 py-2 text-slate-600 hover:bg-slate-50"
                >
                  Settings
                </button>
                {dayActions.map(a => (
                  <button
                    key={a.label}
                    onClick={() => { a.onClick(); setHeaderMenuOpen(false) }}
                    title={a.title}
                    className="text-left text-sm px-3 py-2 text-slate-600 hover:bg-slate-50"
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </header>

      {/* Conflict banner: another device wrote in between, so auto-save is paused. */}
      {conflict && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 sm:px-4 py-2 bg-amber-50 border-b border-amber-300 text-sm text-amber-900 flex-shrink-0">
          <span className="font-medium">This calendar was changed on another device.</span>
          <span className="text-amber-800">Saving is paused so your two versions don't overwrite each other.</span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={resolveConflictLoadLatest}
              className="px-2.5 py-1 rounded-md border border-amber-400 bg-white text-amber-900 hover:bg-amber-100 font-medium"
              title="Discard this device's unsaved edits and load the latest from the server"
            >
              Load latest
            </button>
            <button
              onClick={resolveConflictKeepMine}
              className="px-2.5 py-1 rounded-md bg-amber-600 text-white hover:bg-amber-700 font-medium"
              title="Overwrite the server with this device's version"
            >
              Keep mine
            </button>
          </div>
        </div>
      )}

      {/* Main layout */}
      <div className="flex flex-1 overflow-hidden">
        <ItemCallbacksContext.Provider value={{
          onToggleDone: toggleDone,
          onSetItemState: setItemState,
          onSetLinked: setLinked,
          onToggleExpanded: toggleExpanded,
          onEdit: editItem,
          activeDragId,
          overContainerId,
          overItemId,
          nestTargetId,
          focusedItemId,
          focusedItemIdRef,
          focusCursorAtRef,
          onFocusItem,
          cursorItemId,
          onExitEdit,
          onSetCursor,
          onMergeWithPrev,
          onCreateAfter: createItem,
          onCreateBefore: createBefore,
          onAddItemToDivision: addItemToDivision,
          onRevealAnytime,
          onSetItemTime: setItemTime,
          onDeleteItem: deleteItem,
          onIndentItem: indentItem,
          onDedentItem: dedentItem,
          onMoveItemSibling: moveItemSibling,
          onConvertType: convertItemType,
          onSetPriority: setPriority,
          onClearItemTime: clearItemTime,
          onReschedule: rescheduleItem,
          onMoveToHolding: moveItemToHolding,
          flatDayOrder: dayFlatOrder,
          flatHoldingOrder: holdingFlatOrder,
          categories,
          divisionsForDate,
          onSetDivisionWindow: setDayDivisionWindow,
          selectedItemIds,
          onToggleSelected,
          onModifierSelect,
          onMoveSelectedToHolding,
          onMoveSelectedToToday,
          onDeleteSelected,
          onSetStateForSelected,
          onConvertTypeForSelected,
          onSetPriorityForSelected,
          onRescheduleSelected,
        }}>
          <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={handleDragStart} onDragOver={handleDragOver} onDragEnd={handleDragEnd}>
            {/* Timeline */}
            <main className="flex-1 overflow-hidden flex flex-col min-w-0">
              {viewMode === 'day' ? (
                <DayView
                  dayItems={selectedDayItems}
                  divisions={dayDivisions}
                  dayStartHour={dayStartHour}
                  isToday={isToday}
                  isPastDay={isPastDay}
                  onRefresh={refresh}
                  refreshing={refreshing}
                />
              ) : (
                <FlowView
                  days={state.days}
                  dayStartHour={dayStartHour}
                  onNavigateToDate={navigateToDate}
                  onRefresh={refresh}
                  refreshing={refreshing}
                  scrollTopSignal={flowTopSignal}
                />
              )}
            </main>

            {/* Resizable Holding Area sidebar */}
            <aside
              className="flex-shrink-0 max-w-full border-l border-slate-200 bg-white flex flex-col overflow-hidden relative transition-[width] duration-150"
              style={{ width: sidebarCollapsed ? 28 : sidebarWidth }}
            >
              {sidebarCollapsed ? (
                <button
                  onClick={() => setSidebarCollapsed(false)}
                  className="flex-1 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-colors"
                  title="Show Inbox"
                >
                  <span className="text-xs font-semibold tracking-wider uppercase" style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}>Inbox</span>
                </button>
              ) : (
                <>
                  {/* Drag handle on left edge */}
                  <div
                    className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-indigo-300 transition-colors z-10"
                    onMouseDown={handleSidebarResizeStart}
                  />
                  <HoldingArea
                    items={activeInboxItems}
                    onAddItem={addHoldingItem}
                    onCollapse={() => setSidebarCollapsed(true)}
                    inboxes={state.inboxes}
                    activeInboxId={state.activeInboxId}
                    onSelectInbox={setActiveInbox}
                    onRenameInbox={renameInbox}
                    onAddInbox={addInbox}
                    onDeleteInbox={deleteInbox}
                  />
                </>
              )}
            </aside>

          </DndContext>
        </ItemCallbacksContext.Provider>

        {/* Debug overlay — shown during drag */}
        {activeDragId && (
          <div className="fixed bottom-2 left-2 bg-black/80 text-white font-mono z-50 rounded px-2 py-1.5 pointer-events-none" style={{ fontSize: 10, lineHeight: '1.6' }}>
            <div>drag: <span style={{ color: '#fde68a' }}>{activeDragId}</span></div>
            <div>over: <span style={{ color: '#86efac' }}>{debugOverId ?? '—'}</span></div>
            <div>container: <span style={{ color: '#93c5fd' }}>{overContainerId ?? '—'}</span></div>
            <div>item: <span style={{ color: '#fca5a5' }}>{overItemId ?? '—'}</span></div>
            <div>nest: <span style={{ color: '#c4b5fd' }}>{nestTargetId ?? '—'}</span></div>
          </div>
        )}
      </div>

      {settingsOpen && (
        <SettingsPanel
          divisions={divisions}
          categories={categories}
          dayStartHour={dayStartHour}
          onChangeDivisions={handleChangeDivisions}
          onChangeCategories={setCategories}
          onChangeDayStartHour={setDayStartHour}
          onDeleteDivision={handleDeleteDivision}
          onClose={() => setSettingsOpen(false)}
          backendEnabled={isBackendEnabled()}
          apiToken={getApiToken()}
          onSaveApiToken={(t) => { setApiToken(t); window.location.reload() }}
        />
      )}
    </div>
  )
}
