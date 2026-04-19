interface Props {
  onAdd: () => void
  color?: string
}

export default function AddItemRow({ onAdd, color }: Props) {
  return (
    <div
      onClick={onAdd}
      className="px-4 py-0.5 mb-1 text-xs opacity-0 hover:opacity-40 cursor-text transition-opacity select-none text-slate-400"
      style={color ? { color } : undefined}
    >
      + add item
    </div>
  )
}
