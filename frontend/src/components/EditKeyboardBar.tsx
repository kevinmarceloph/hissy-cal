import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

interface Actions {
  moveUp: () => void
  moveDown: () => void
  indent: () => void
  dedent: () => void
  done: () => void
}

// On-screen accessory toolbar shown while an item is being edited (Option A): a bar pinned
// just above the software keyboard via the visualViewport API. It surfaces the reorder /
// nest / dismiss actions that are otherwise only reachable via keyboard shortcuts — the row's
// own quick actions are hover-only and thus invisible on touch. Rendered "always" (mobile +
// desktop): on desktop there's no keyboard, so visualViewport height == innerHeight and the
// bar floats at the bottom of the window.
export default function EditKeyboardBar({ moveUp, moveDown, indent, dedent, done }: Actions) {
  // Distance from the bottom of the layout viewport up to the top of the software keyboard.
  // 0 when no keyboard is showing (desktop, or mobile before focus settles).
  const [inset, setInset] = useState(0)

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop))
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])

  // preventDefault on pointerdown keeps focus on the text input (so the keyboard stays open
  // and the App-level Normal-mode key handler stays dormant); the click still fires.
  const btn = (title: string, onClick: () => void, icon: React.ReactNode) => (
    <button
      onPointerDown={e => e.preventDefault()}
      onClick={e => { e.stopPropagation(); onClick() }}
      title={title}
      aria-label={title}
      className="flex items-center justify-center w-9 h-9 rounded-full text-slate-600 hover:bg-slate-100 active:bg-slate-200 transition-colors"
    >
      {icon}
    </button>
  )

  const divider = <span className="w-px h-5 bg-slate-200 mx-0.5" aria-hidden />

  return createPortal(
    <div
      className="fixed left-0 right-0 z-50 flex justify-center px-3 pointer-events-none"
      style={{ bottom: inset }}
    >
      <div className="pointer-events-auto mb-2 flex items-center gap-0.5 rounded-full border border-slate-200 bg-white/95 px-1.5 py-1 shadow-lg backdrop-blur">
        {btn('Move up', moveUp, (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 13V3M4 7l4-4 4 4" />
          </svg>
        ))}
        {btn('Move down', moveDown, (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 3v10M4 9l4 4 4-4" />
          </svg>
        ))}
        {divider}
        {btn('Outdent', dedent, (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 4H7M14 8H9M14 12H7M5 6L2 8l3 2" />
          </svg>
        ))}
        {btn('Indent', indent, (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 4h7M2 8h5M2 12h7M11 6l3 2-3 2" />
          </svg>
        ))}
        {divider}
        {btn('Done', done, (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 8.5L6.5 12 13 4" />
          </svg>
        ))}
      </div>
    </div>,
    document.body,
  )
}
