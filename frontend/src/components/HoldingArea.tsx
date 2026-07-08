import { useDroppable } from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { useState, useRef, useEffect } from 'react'
import type { CalendarItem, InboxData } from '../types'
import { BULLET_SIZE } from './DurationLine'
import { useItemCallbacks } from '../context/ItemCallbacks'
import CalendarItemComponent from './CalendarItem'
import InboxSwitcher from './InboxSwitcher'

interface Props {
  items: CalendarItem[]
  onAddItem: (text: string) => void
  onCollapse?: () => void
  // Phase 19 — multiple inboxes: the full list + which is active, and the switcher's CRUD.
  inboxes: InboxData[]
  activeInboxId: string
  onSelectInbox: (id: string) => void
  onRenameInbox: (id: string, name: string) => void
  onAddInbox: () => void
  onDeleteInbox: (id: string) => void
}

export default function HoldingArea({
  items, onAddItem, onCollapse,
  inboxes, activeInboxId, onSelectInbox, onRenameInbox, onAddInbox, onDeleteInbox,
}: Props) {
  const { activeDragId } = useItemCallbacks()
  const { isOver, setNodeRef } = useDroppable({
    id: 'holding',
    data: { type: 'holding' },
  })

  const [isAdding, setIsAdding] = useState(false)
  const [newText, setNewText] = useState('')
  const newInputRef = useRef<HTMLInputElement>(null)
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const switcherAnchorRef = useRef<HTMLButtonElement>(null)
  const activeInboxName = inboxes.find(ib => ib.id === activeInboxId)?.name ?? 'Inbox'

  useEffect(() => {
    if (isAdding) newInputRef.current?.focus()
  }, [isAdding])

  function commitAdd() {
    const trimmed = newText.trim()
    if (trimmed) onAddItem(trimmed)
    setNewText('')
    setIsAdding(false)
  }

  function handleNewKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') { e.preventDefault(); commitAdd() }
    if (e.key === 'Escape') { setNewText(''); setIsAdding(false) }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex-shrink-0 flex items-center justify-between">
        <button
          ref={switcherAnchorRef}
          onClick={() => setSwitcherOpen(o => !o)}
          className="flex items-center gap-1 min-w-0 text-xs font-semibold text-slate-500 uppercase tracking-wider hover:text-slate-700"
          title="Switch inbox"
        >
          <span className="truncate">{activeInboxName}</span>
          <span className="text-slate-400 flex-shrink-0">▾</span>
        </button>
        {switcherOpen && (
          <InboxSwitcher
            inboxes={inboxes}
            activeInboxId={activeInboxId}
            anchorRef={switcherAnchorRef}
            onSelect={onSelectInbox}
            onRename={onRenameInbox}
            onAdd={onAddInbox}
            onDelete={onDeleteInbox}
            onClose={() => setSwitcherOpen(false)}
          />
        )}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsAdding(true)}
            className="text-slate-400 hover:text-slate-600 text-lg leading-none"
            title="New item"
          >
            +
          </button>
          {onCollapse && (
            <button
              onClick={onCollapse}
              className="text-slate-400 hover:text-slate-600"
              title="Hide Inbox"
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M10 3l5 5-5 5M1 8h14" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div
        ref={setNodeRef}
        className={`flex-1 overflow-y-auto py-1 transition-colors ${isOver ? 'bg-blue-50/50' : ''}`}
      >
        {items.length === 0 && !activeDragId && (
          <p className="text-xs text-slate-400 text-center mt-6">Nothing here</p>
        )}

        <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          {items.map((item, i) => (
            <CalendarItemComponent
              key={item.id}
              item={item}
              containerId="holding"
              showTimeGutter={false}
              elderState={i > 0 ? items[i - 1].state : null}
            />
          ))}
        </SortableContext>

        {isOver && (
          <div className="mx-3 h-6 rounded border-2 border-dashed border-blue-300" />
        )}

        {isAdding && (
          <div className="flex items-center gap-2 px-3 py-1">
            <div className="flex-shrink-0 rounded-full border border-slate-300"
              style={{ width: BULLET_SIZE, height: BULLET_SIZE }} />
            <input
              ref={newInputRef}
              autoCapitalize="sentences"
              value={newText}
              onChange={e => setNewText(e.target.value)}
              onBlur={commitAdd}
              onKeyDown={handleNewKeyDown}
              placeholder="New item…"
              className="flex-1 text-sm bg-transparent border-b border-indigo-400 outline-none text-slate-800 placeholder:text-slate-300"
            />
          </div>
        )}
      </div>
    </div>
  )
}
