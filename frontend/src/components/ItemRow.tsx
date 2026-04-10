import { useState, useRef, useEffect } from 'react'
import { useDraggable } from '@dnd-kit/core'
import type { CalendarItem } from '../types'
import { BULLET_SIZE } from './DurationLine'
import { useItemCallbacks } from '../context/ItemCallbacks'

const priorityLabel: Record<number, string> = { 0: '', 1: '!', 2: '!!' }

type DragHandle = ReturnType<typeof useDraggable>

interface Props {
  item: CalendarItem
  timeLabel?: string
  lineColor: string
  isDone: boolean
  listeners: DragHandle['listeners']
  attributes: DragHandle['attributes']
  isEditing: boolean
  onEditingChange: (editing: boolean) => void
  depth?: number
  showTimeGutter?: boolean
  hasConflict?: boolean
}

export default function ItemRow({
  item,
  timeLabel,
  lineColor,
  isDone,
  listeners,
  attributes,
  isEditing,
  onEditingChange,
  depth = 0,
  showTimeGutter = true,
  hasConflict = false,
}: Props) {
  const { onToggleDone, onToggleExpanded, onEdit } = useItemCallbacks()
  const [editText, setEditText] = useState(item.text)
  const inputRef = useRef<HTMLInputElement>(null)

  function startEditing() {
    setEditText(item.text)
    onEditingChange(true)
  }

  function commitEdit() {
    const trimmed = editText.trim()
    if (trimmed && trimmed !== item.text) onEdit(item.id, trimmed)
    onEditingChange(false)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') { e.preventDefault(); commitEdit() }
    if (e.key === 'Escape') { onEditingChange(false); setEditText(item.text) }
  }

  useEffect(() => {
    if (isEditing) inputRef.current?.select()
  }, [isEditing])

  useEffect(() => {
    if (!isEditing) setEditText(item.text)
  }, [item.text, isEditing])

  return (
    <div className="flex min-w-0">
      {/* Time label */}
      {showTimeGutter && (
        <div
          className="flex-shrink-0 w-14 pt-1.5 pr-2 text-right text-xs tabular-nums leading-5 select-none"
          style={{ color: hasConflict ? '#ef4444' : (isDone ? '#cbd5e1' : '#94a3b8') }}
          title={hasConflict ? 'Scheduled time is outside block range' : undefined}
        >
          {hasConflict && '⚠ '}{timeLabel ?? ''}
        </div>
      )}

      {/* Bullet + draggable content — indented by depth */}
      <div
        {...listeners}
        {...attributes}
        className="flex flex-1 items-start gap-2 min-w-0 pr-3 py-1.5 cursor-grab active:cursor-grabbing"
        style={{ paddingLeft: depth * 20 }}
      >
        {/* Bullet — 6×6, vertically centered with first line of text */}
        <div className="flex-shrink-0 flex items-center" style={{ height: 20 }}>
          <button
            onClick={e => { e.stopPropagation(); onToggleDone(item.id) }}
            className="rounded-full transition-all hover:scale-125"
            style={{
              width: BULLET_SIZE,
              height: BULLET_SIZE,
              backgroundColor: isDone ? lineColor : 'transparent',
              border: `1.5px solid ${isDone ? lineColor : '#94a3b8'}`,
              opacity: isDone ? 0.6 : 1,
              display: 'block',
            }}
            title="Toggle done"
          />
        </div>

        {/* Text block */}
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline gap-1 min-w-0 flex-wrap">
            {item.priority > 0 && (
              <span
                className="flex-shrink-0 text-xs font-bold leading-none"
                style={{ color: item.priority === 2 ? '#ef4444' : '#f97316' }}
              >
                {priorityLabel[item.priority]}
              </span>
            )}
            {isEditing ? (
              <input
                ref={inputRef}
                value={editText}
                onChange={e => setEditText(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={handleKeyDown}
                onPointerDown={e => e.stopPropagation()}
                className="flex-1 min-w-0 text-sm leading-5 bg-transparent border-b border-indigo-400 outline-none text-slate-800"
              />
            ) : (
              <span
                className={`text-sm leading-5 break-words cursor-text ${isDone ? 'line-through text-slate-400' : 'text-slate-800'}`}
                onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); startEditing() }}
              >
                {item.text}
              </span>
            )}
            {item.children.length > 0 && (
              <button
                onClick={e => { e.stopPropagation(); onToggleExpanded(item.id) }}
                className="flex-shrink-0 text-xs text-slate-400 hover:text-slate-600 ml-1 cursor-pointer"
              >
                {item.expanded ? '▾' : `▸ ${item.children.length}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
