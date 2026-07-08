import { useRef, useEffect, useState, useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { InboxData } from '../types'

interface Props {
  inboxes: InboxData[]
  activeInboxId: string
  // The trigger element the popover hangs off — portaled to <body> and positioned
  // against this rect, mirroring ItemMenu's anchor/portal plumbing.
  anchorRef: RefObject<HTMLElement | null>
  onSelect: (id: string) => void
  onRename: (id: string, name: string) => void
  onAdd: () => void
  onDelete: (id: string) => void
  onClose: () => void
}

// Switcher + CRUD popover for the Inbox panel header (Phase 19). Each row switches the
// active inbox on click (RescheduleModal's "click a live option, commit immediately"
// pattern); the name is inline-editable (SettingsPanel's divisions-array pattern), and
// delete is blocked (disabled + tooltip) while the inbox holds items or is the last one.
export default function InboxSwitcher({ inboxes, activeInboxId, anchorRef, onSelect, onRename, onAdd, onDelete, onClose }: Props) {
  const menuRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const anchor = anchorRef.current
    const menu = menuRef.current
    if (!anchor || !menu) return
    const a = anchor.getBoundingClientRect()
    const gap = 4
    const h = menu.offsetHeight
    const roomBelow = window.innerHeight - a.bottom
    const flipUp = roomBelow < h + gap && a.top > h + gap
    setPos({ left: a.left, top: flipUp ? a.top - gap - h : a.bottom + gap })
  }, [anchorRef, inboxes.length])

  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      const t = e.target as Node
      if (menuRef.current?.contains(t)) return
      if (anchorRef.current?.contains(t)) return
      onCloseRef.current()
    }
    function handleScroll() { onCloseRef.current() }
    document.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', handleScroll)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', handleScroll)
    }
  }, [anchorRef])

  return createPortal(
    <div
      ref={menuRef}
      className="fixed z-50 bg-white rounded-lg shadow-lg border border-slate-200 py-1"
      style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, minWidth: 220, visibility: pos ? 'visible' : 'hidden' }}
      onPointerDown={e => e.stopPropagation()}
    >
      {inboxes.map(ib => {
        const canDelete = ib.items.length === 0 && inboxes.length > 1
        const deleteTitle = ib.items.length > 0 ? 'Empty this inbox first' : 'Can’t delete the last inbox'
        return (
          <div
            key={ib.id}
            onClick={() => { onSelect(ib.id); onClose() }}
            className={`flex items-center gap-1.5 px-2 py-1 cursor-pointer transition-colors
              ${ib.id === activeInboxId ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
          >
            <span className={`w-3 text-xs text-indigo-500 flex-shrink-0 ${ib.id === activeInboxId ? '' : 'invisible'}`}>✓</span>
            <input
              aria-label="Inbox name"
              value={ib.name}
              onChange={e => onRename(ib.id, e.target.value)}
              onClick={e => e.stopPropagation()}
              className="flex-1 min-w-0 text-sm text-slate-700 bg-transparent outline-none rounded px-1 -mx-1 hover:bg-slate-100 focus:bg-slate-100"
            />
            <span className="text-[11px] tabular-nums text-slate-400 flex-shrink-0">{ib.items.length}</span>
            <button
              aria-label={`Delete ${ib.name}`}
              onClick={e => { e.stopPropagation(); onDelete(ib.id) }}
              disabled={!canDelete}
              title={canDelete ? 'Delete inbox' : deleteTitle}
              className="w-5 h-5 flex-shrink-0 flex items-center justify-center rounded text-slate-300 hover:text-red-500 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-300 disabled:cursor-default"
            >
              ×
            </button>
          </div>
        )
      })}
      <div className="h-px bg-slate-100 mx-2 my-1" />
      <button
        onClick={() => { onAdd(); onClose() }}
        className="w-full flex items-center px-3 py-1.5 text-sm text-indigo-600 hover:bg-indigo-50 transition-colors"
      >
        + New inbox
      </button>
    </div>,
    document.body,
  )
}
