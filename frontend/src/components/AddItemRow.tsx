import { MENU_COL_WIDTH, ICON_AREA_W, ITEM_GAP } from './DurationLine'

interface Props {
  onAdd: () => void
  color?: string
  showTimeGutter?: boolean
  depth?: number
}

export default function AddItemRow({ onAdd, color, showTimeGutter = true, depth = 0 }: Props) {
  const leftOffset = (showTimeGutter ? MENU_COL_WIDTH : 0)
    + depth * 28
    + ICON_AREA_W + ITEM_GAP
  return (
    <div
      onClick={onAdd}
      className="flex mb-1 text-xs opacity-0 hover:opacity-40 cursor-text transition-opacity select-none text-slate-400"
      style={color ? { color } : undefined}
    >
      <div style={{ width: leftOffset, flexShrink: 0 }} />
      <div className="py-0.5">+ add item</div>
    </div>
  )
}
