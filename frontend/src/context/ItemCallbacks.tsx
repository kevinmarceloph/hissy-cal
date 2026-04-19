import type React from 'react'
import { createContext, useContext } from 'react'
import type { ItemType } from '../types'

export interface ItemCallbacksContextValue {
  onToggleDone: (id: string) => void
  onToggleExpanded: (id: string) => void
  onEdit: (id: string, text: string) => void
  onResizeStart: (id: string, startY: number, startDuration: number) => void
  ghostExtensions: Record<string, number>
  activeDragId: string | null
  overContainerId: string | null
  overItemId: string | null
  nestTargetId: string | null
  // Phase 4: focus + keyboard
  focusedItemId: string | null
  focusedItemIdRef: React.MutableRefObject<string | null>  // sync ref — safe to read in blur handlers
  onFocusItem: (id: string | null) => void
  onCreateAfter: (afterId: string, parentId: string | null, text?: string) => string
  onAddItemToDivision: (divisionId: string | null) => string
  onSetItemTime: (itemId: string, opts: { start?: string; end?: string }) => void
  onDeleteItem: (id: string) => void
  onIndentItem: (id: string) => void
  onDedentItem: (id: string) => void
  onMoveItemSibling: (id: string, direction: 'up' | 'down') => void
  onConvertType: (id: string, type: ItemType) => void
  flatDayOrder: string[]
  flatHoldingOrder: string[]
}

export const ItemCallbacksContext = createContext<ItemCallbacksContextValue | null>(null)

export function useItemCallbacks(): ItemCallbacksContextValue {
  const ctx = useContext(ItemCallbacksContext)
  if (!ctx) throw new Error('useItemCallbacks used outside ItemCallbacksContext.Provider')
  return ctx
}
