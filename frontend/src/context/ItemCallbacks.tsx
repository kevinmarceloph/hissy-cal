import type React from 'react'
import { createContext, useContext } from 'react'
import type { Division, DivisionConfig, ItemState, ItemType, Priority } from '../types'
import type { CategoryConfig } from '../utils'

export interface ItemCallbacksContextValue {
  onToggleDone: (id: string) => void
  onSetItemState: (id: string, state: ItemState) => void
  onSetLinked: (id: string, linked: boolean) => void
  onToggleExpanded: (id: string) => void
  onEdit: (id: string, text: string) => void
  activeDragId: string | null
  overContainerId: string | null
  overItemId: string | null
  nestTargetId: string | null
  // Phase 4: focus + keyboard
  focusedItemId: string | null
  focusedItemIdRef: React.MutableRefObject<string | null>  // sync ref — safe to read in blur handlers
  focusCursorAtRef: React.MutableRefObject<number | null>  // cursor pos to apply on next focus; null = end
  onFocusItem: (id: string | null, cursorPos?: number) => void
  // Phase 17 (modal editing): cursorItemId is the always-visible current item; it persists
  // into Normal mode (no input focused). onExitEdit drops Edit→Normal keeping the cursor on
  // the item; onSetCursor moves the cursor without editing.
  cursorItemId: string | null
  onExitEdit: (id: string) => void
  onSetCursor: (id: string | null) => void
  onMergeWithPrev: (itemId: string, currentText: string) => { prevId: string; cursorPos: number } | null
  onCreateAfter: (afterId: string, parentId: string | null, text?: string, type?: ItemType, inheritChildren?: boolean) => string
  onCreateBefore: (beforeId: string, parentId: string | null, text?: string, type?: ItemType) => string
  onAddItemToDivision: (divisionId: string | null) => string
  // Up-arrow from the day's first item: surface the Anytime band by adding (and focusing)
  // an Anytime item when none exists yet. No-op once the band already has items.
  onRevealAnytime: () => void
  onSetItemTime: (itemId: string, opts: { start?: string; end?: string }) => void
  onDeleteItem: (id: string) => void
  onIndentItem: (id: string) => void
  onDedentItem: (id: string) => void
  onMoveItemSibling: (id: string, direction: 'up' | 'down') => void
  onConvertType: (id: string, type: ItemType) => void
  onSetPriority: (id: string, priority: Priority) => void
  onClearItemTime: (id: string) => void
  onReschedule: (id: string, date: string, division?: Division) => void
  onMoveToHolding: (id: string) => void
  flatDayOrder: string[]
  flatHoldingOrder: string[]
  categories: CategoryConfig[]
  // Phase 14: per-day division config — resolves a date's effective list (its own
  // snapshot when customized, else the settings template).
  divisionsForDate: (date: string) => DivisionConfig[]
  // Edit one division's window on the selected day (copy-on-write snapshot).
  onSetDivisionWindow: (divisionId: string, startMinutes: number, endMinutes: number) => void
  // Phase 10: multi-select. Mode is active iff selectedItemIds is non-empty.
  selectedItemIds: Set<string>
  onToggleSelected: (id: string) => void
  onModifierSelect: (anchorId: string, targetId: string, kind: 'range' | 'pair') => void
  onMoveSelectedToHolding: () => void
  onMoveSelectedToToday: () => void
  onDeleteSelected: () => void
  onSetStateForSelected: (state: ItemState) => void
  onConvertTypeForSelected: (type: ItemType) => void
  onSetPriorityForSelected: (priority: Priority) => void
  onRescheduleSelected: (date: string, division?: Division) => void
}

export const ItemCallbacksContext = createContext<ItemCallbacksContextValue | null>(null)

export function useItemCallbacks(): ItemCallbacksContextValue {
  const ctx = useContext(ItemCallbacksContext)
  if (!ctx) throw new Error('useItemCallbacks used outside ItemCallbacksContext.Provider')
  return ctx
}
