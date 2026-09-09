// W2: pointer-events drag over the shared band engine — the M1a design ported to DOM.
// Flow layout stays intact: rows get measured at pickup, non-active rows shift with
// CSS-transitioned transforms to open the gap, the dragged span follows the pointer,
// and the drop animates into the gap before a single commit. Slot hysteresis and the
// bands-identity guard (a mid-drag sync cancels cleanly) carry over from mobile.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildCompact, flattenBands, resolveDrop, spanLenAt,
  type Band, type DropTarget, type Row,
} from 'hissycal-shared'

const DRAG_THRESHOLD = 6
const INDENT = 22
const HYSTERESIS = 8 // px a candidate boundary must win by before the slot flips
const DROP_MS = 160
const EDGE = 70
const SCROLL_SPEED = 14

interface ActiveDrag {
  row: Row
  index: number
  span: number
  spanIds: string[]
  spanHeight: number
  compact: Row[]
  // page-coordinate tops of the compacted layout (span removed)
  boundaries: number[]
  origTop: number
  startPageX: number
  startPageY: number
  startDepth: number
  pinTop: boolean
  lastClientY: number
  raw: number
  target: DropTarget
  dropping: boolean
}

export function useBandDrag({ bands, onCommit }: {
  bands: Band[]
  onCommit: (dragId: string, t: DropTarget) => void
}) {
  const rows = useMemo(() => flattenBands(bands), [bands])
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const bandsAtDragRef = useRef<Band[] | null>(null)

  const els = useRef(new Map<string, HTMLElement>())
  const [activeId, setActiveId] = useState<string | null>(null)
  const pendingRef = useRef<{ row: Row; index: number; x: number; y: number } | null>(null)
  const dragRef = useRef<ActiveDrag | null>(null)
  const rafRef = useRef<number | null>(null)

  const registerRow = useCallback((id: string) => (el: HTMLElement | null) => {
    if (el) els.current.set(id, el)
    else els.current.delete(id)
  }, [])

  const clearTransforms = useCallback(() => {
    for (const el of els.current.values()) {
      el.style.transform = ''
      el.classList.remove('drag-shift', 'drag-card', 'drag-card-child')
    }
  }, [])

  const cleanup = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    clearTransforms()
    document.body.classList.remove('dragging')
    pendingRef.current = null
    dragRef.current = null
    bandsAtDragRef.current = null
    setActiveId(null)
  }, [clearTransforms])

  // A sync/edit that replaces the bands mid-drag invalidates every measurement: cancel.
  useEffect(() => {
    if (dragRef.current && bandsAtDragRef.current !== bands) cleanup()
  }, [bands, cleanup])

  const applyShifts = useCallback((d: ActiveDrag) => {
    const slot = d.target.slot
    let compactIndex = 0
    rowsRef.current.forEach((row, i) => {
      if (i >= d.index && i < d.index + d.span) return // the dragged span
      const el = els.current.get(row.id)
      if (el) {
        const before = i < d.index
        const shift = before
          ? (compactIndex >= slot ? d.spanHeight : 0)
          : (compactIndex >= slot ? 0 : -d.spanHeight)
        el.classList.add('drag-shift')
        el.style.transform = shift === 0 ? '' : `translateY(${shift}px)`
      }
      compactIndex++
    })
  }, [])

  const frame = useCallback(() => {
    const d = dragRef.current
    if (!d || d.dropping) return
    // Edge auto-scroll (positions are page-based, so scrolling composes correctly).
    if (d.lastClientY < EDGE) window.scrollBy(0, -SCROLL_SPEED)
    else if (d.lastClientY > window.innerHeight - EDGE) window.scrollBy(0, SCROLL_SPEED)
    rafRef.current = requestAnimationFrame(frame)
  }, [])

  const activate = useCallback((row: Row, index: number, pageX: number, pageY: number) => {
    const allRows = rowsRef.current
    const span = spanLenAt(allRows, index)
    const spanIds = allRows.slice(index, index + span).map(r => r.id)
    const compact = buildCompact(allRows, index, span)

    // Measure everything once, in page coordinates.
    const rects = allRows.map(r => {
      const el = els.current.get(r.id)
      const rect = el?.getBoundingClientRect()
      return rect ? { top: rect.top + window.scrollY, height: rect.height } : { top: 0, height: 0 }
    })
    const spanHeight = rects.slice(index, index + span).reduce((sum, r) => sum + r.height, 0)
    // Compacted tops: rows after the span move up by the span's height; slot j's
    // boundary is where an inserted card's top edge would land in the final layout.
    const boundaries: number[] = []
    let compactBottom = 0
    allRows.forEach((_, i) => {
      if (i >= index && i < index + span) return
      const top = i < index ? rects[i].top : rects[i].top - spanHeight
      boundaries.push(top)
      compactBottom = Math.max(compactBottom, top + rects[i].height)
    })
    boundaries.push(compactBottom) // slot == compact.length appends at the very end

    const pinTop = row.type === 'block'
    const startDepth = Math.min(row.depth, 1)
    const t0 = resolveDrop(compact, index, startDepth, pinTop)

    const d: ActiveDrag = {
      row, index, span, spanIds, spanHeight, compact, boundaries,
      origTop: rects[index].top,
      startPageX: pageX, startPageY: pageY, startDepth, pinTop,
      lastClientY: pageY - window.scrollY,
      raw: index, target: t0, dropping: false,
    }
    dragRef.current = d
    bandsAtDragRef.current = bands
    setActiveId(row.id)
    document.body.classList.add('dragging')
    spanIds.forEach((id, k) => {
      const el = els.current.get(id)
      if (el) el.classList.add(k === 0 ? 'drag-card' : 'drag-card-child')
    })
    applyShifts(d)
    rafRef.current = requestAnimationFrame(frame)
  }, [applyShifts, bands, frame])

  const move = useCallback((pageX: number, pageY: number, clientY: number) => {
    const d = dragRef.current
    if (!d || d.dropping) return
    d.lastClientY = clientY
    const dy = pageY - d.startPageY
    const dx = pageX - d.startPageX
    const cardTop = d.origTop + dy

    d.spanIds.forEach(id => {
      const el = els.current.get(id)
      if (el) el.style.transform = `translate(${(d.target.depth - Math.min(d.row.depth, 4)) * INDENT}px, ${dy}px)`
    })

    // Slot from measured boundaries, with hysteresis: a candidate must beat the
    // current slot's distance by a margin before the target flips.
    let best = d.raw
    let bestDist = Math.abs(d.boundaries[d.raw] - cardTop)
    d.boundaries.forEach((b, j) => {
      const dist = Math.abs(b - cardTop)
      if (dist + HYSTERESIS < bestDist) { best = j; bestDist = dist }
    })
    d.raw = best

    const wantDepth = Math.max(0, Math.min(1, d.startDepth + Math.round(dx / INDENT)))
    const t = resolveDrop(d.compact, d.raw, wantDepth, d.pinTop)
    if (t.slot !== d.target.slot || t.depth !== d.target.depth) {
      d.target = t
      applyShifts(d)
    } else {
      d.target = t
    }
  }, [applyShifts])

  const drop = useCallback(() => {
    const d = dragRef.current
    if (!d) return
    d.dropping = true
    // Swallow the click the browser fires right after this pointerup, so a drag
    // never doubles as a click on whatever it ends over (e.g. text → edit).
    document.addEventListener('click', e => { e.stopPropagation(); e.preventDefault() }, { capture: true, once: true })
    const landing = d.boundaries[d.target.slot] - d.origTop
    d.spanIds.forEach(id => {
      const el = els.current.get(id)
      if (el) {
        el.classList.add('drag-shift') // gains the transition for the landing glide
        el.style.transform = `translate(${(d.target.depth - Math.min(d.row.depth, 4)) * INDENT}px, ${landing}px)`
      }
    })
    const dragId = d.row.id
    const target = d.target
    window.setTimeout(() => {
      cleanup()
      onCommit(dragId, target)
    }, DROP_MS)
  }, [cleanup, onCommit])

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const pending = pendingRef.current
      if (pending && !dragRef.current) {
        const dist = Math.hypot(e.pageX - pending.x, e.pageY - pending.y)
        if (dist >= DRAG_THRESHOLD) {
          activate(pending.row, pending.index, pending.x, pending.y)
          pendingRef.current = null
        }
        return
      }
      if (dragRef.current) {
        e.preventDefault()
        move(e.pageX, e.pageY, e.clientY)
      }
    }
    const onUp = () => {
      if (dragRef.current && !dragRef.current.dropping) drop()
      else if (!dragRef.current) pendingRef.current = null
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    document.addEventListener('pointercancel', onUp)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointercancel', onUp)
    }
  }, [activate, move, drop])

  const onRowPointerDown = useCallback((row: Row, index: number) => (e: React.PointerEvent) => {
    if (e.button !== 0 || row.kind !== 'item' || dragRef.current) return
    const target = e.target as HTMLElement
    if (target.closest('input, button, a')) return // interactive elements keep their clicks
    pendingRef.current = { row, index, x: e.pageX, y: e.pageY }
  }, [])

  return { rows, activeId, registerRow, onRowPointerDown }
}
