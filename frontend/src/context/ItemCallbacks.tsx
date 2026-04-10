import { createContext, useContext } from 'react'

export interface ItemCallbacksContextValue {
  onToggleDone: (id: string) => void
  onToggleExpanded: (id: string) => void
  onEdit: (id: string, text: string) => void
  onResizeStart: (id: string, startY: number, startDuration: number) => void
  ghostExtensions: Record<string, number>
  activeDragId: string | null
  overContainerId: string | null   // which container the pointer is currently over
  overItemId: string | null        // which item the pointer is currently over (for scoping split zones)
  nestTargetId: string | null      // which item would receive a nest-drop at current pointer pos
}

export const ItemCallbacksContext = createContext<ItemCallbacksContextValue | null>(null)

export function useItemCallbacks(): ItemCallbacksContextValue {
  const ctx = useContext(ItemCallbacksContext)
  if (!ctx) throw new Error('useItemCallbacks used outside ItemCallbacksContext.Provider')
  return ctx
}
