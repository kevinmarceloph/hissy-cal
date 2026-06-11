import { useState, useRef, useEffect } from 'react'
import { formatDivisionMinutes, minutesToTime, parseDivisionTime } from '../utils'

interface Props {
  startMinutes: number
  endMinutes: number
  onCommit: (startMinutes: number, endMinutes: number) => void
}

// In-place editor for a division's start–end window in the day header. Mirrors the
// TimeField interaction (click → input, Enter/blur commit, Escape cancel) but parses
// with the strict parseDivisionTime (24-hour + extended 24:00–30:00, no am/pm), and
// always edits both ends as one `HH:MM-HH:MM` value. Invalid input reverts silently.
export default function DivisionTimeField({ startMinutes, endMinutes, onCommit }: Props) {
  const [isEditing, setIsEditing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const displayText = `${formatDivisionMinutes(startMinutes)}–${formatDivisionMinutes(endMinutes)}`
  const editText = `${minutesToTime(startMinutes)}-${minutesToTime(endMinutes)}`

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [isEditing])

  function commit() {
    const parts = (inputRef.current?.value ?? '').split(/\s*[-–]\s*/)
    const start = parseDivisionTime(parts[0] ?? '')
    const end = parseDivisionTime(parts[1] ?? '')
    if (start !== null && end !== null) onCommit(start, end)
    setIsEditing(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') { e.preventDefault(); commit(); return }
    if (e.key === 'Escape') { e.preventDefault(); setIsEditing(false) }
  }

  const baseClass = 'flex-shrink-0 whitespace-nowrap text-right text-xs tabular-nums select-none'
  const color = '#94a3b8'

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        defaultValue={editText}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        onPointerDown={e => e.stopPropagation()}
        aria-label="Division time window"
        className={`${baseClass} bg-transparent border-b outline-none min-w-0`}
        style={{ color, borderBottomColor: `${color}80`, width: Math.max(80, editText.length * 7 + 8) }}
      />
    )
  }

  return (
    <span
      className={`${baseClass} cursor-text opacity-70`}
      style={{ color }}
      onClick={e => { e.stopPropagation(); setIsEditing(true) }}
      onPointerDown={e => e.stopPropagation()}
      title="Click to edit this division's time window for this day"
    >
      {displayText}
    </span>
  )
}
