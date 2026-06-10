import { useState, useRef, useEffect, forwardRef, useImperativeHandle } from 'react'
import { parseTimeString, formatTimeCompact, minutesToTime } from '../utils'

export interface TimeFieldHandle {
  enterEditMode: () => void
}

interface Props {
  startTime?: string
  endTime?: string
  showEndTime: boolean
  onCommit: (opts: { start?: string; end?: string }) => void
  onClear?: () => void
  onNavigateBack: () => void
  onEditingChange?: (editing: boolean) => void
  initiallyEditing?: boolean
  dimmed?: boolean
}

const TimeField = forwardRef<TimeFieldHandle, Props>(function TimeField(
  { startTime, endTime, showEndTime, onCommit, onClear, onNavigateBack, onEditingChange, initiallyEditing, dimmed },
  ref
) {
  const [isEditing, setIsEditing] = useState(initiallyEditing ?? false)
  const inputRef = useRef<HTMLInputElement>(null)

  const displayText = startTime
    ? (showEndTime && endTime
        ? `${formatTimeCompact(startTime)}-${formatTimeCompact(endTime)}`
        : formatTimeCompact(startTime))
    : ''

  useImperativeHandle(ref, () => ({
    enterEditMode() { setIsEditing(true) },
  }))

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [isEditing])

  function exitEditing() {
    setIsEditing(false)
    onEditingChange?.(false)
  }

  function commit() {
    const val = inputRef.current?.value.trim() ?? ''
    if (val === '') {
      onClear?.()
      exitEditing()
      return
    }
    const dashIdx = val.search(/\s*[-–]\s*/)
    if (dashIdx > 0) {
      const parts = val.split(/\s*[-–]\s*/)
      const start = parseTimeString(parts[0])
      const end   = parseTimeString(parts[1] ?? '')
      if (start !== null) onCommit({ start: minutesToTime(start), end: end !== null ? minutesToTime(end) : undefined })
    } else {
      const start = parseTimeString(val)
      if (start !== null) onCommit({ start: minutesToTime(start) })
    }
    exitEditing()
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') { e.preventDefault(); commit(); return }
    if (e.key === 'Escape') { e.preventDefault(); exitEditing(); return }
    // Left at the start (caret collapsed, not a full select-all) — back to the text on the left
    if (e.key === 'ArrowLeft') {
      const input = inputRef.current
      if (input && input.selectionStart === 0 && input.selectionEnd === 0) {
        e.preventDefault()
        commit()
        onNavigateBack()
      }
    }
  }

  const baseClass = 'flex-shrink-0 whitespace-nowrap text-right text-xs tabular-nums leading-5 select-none'
  const color = dimmed ? '#cbd5e1' : '#94a3b8'

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        defaultValue={displayText}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        onPointerDown={e => e.stopPropagation()}
        className={`${baseClass} bg-transparent border-b outline-none min-w-0`}
        style={{ color, borderBottomColor: `${color}80`, width: Math.max(48, displayText.length * 7 + 16) }}
      />
    )
  }

  return (
    <div
      className={`${baseClass} cursor-text`}
      style={{ color, minWidth: 48 }}
      onClick={e => { e.stopPropagation(); setIsEditing(true) }}
      onPointerDown={e => e.stopPropagation()}
    >
      {displayText}
    </div>
  )
})

export default TimeField
