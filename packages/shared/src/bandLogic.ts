// Pure drag/drop logic over CalendarItem trees, generalized from the M1a spike.
// Operates on "bands" — ordered groups of top-level items (day view: Anytime + each
// division; inbox view: a single band) — so every client shares one engine: the mobile
// app calls it from Reanimated worklets (hence the 'worklet' directives, inert
// elsewhere) and the web reboot from its pointer-events drag layer.
import type { CalendarItem, ItemState, ItemType, Priority } from './types'

export interface Band {
  id: string
  name: string
  color: string
  items: CalendarItem[]
}

// One uniform row shape (simple to pass into worklets).
export type Row = {
  kind: 'division' | 'item'
  id: string
  text: string
  color: string // band accent
  type: ItemType | 'division'
  depth: number
  bandId: string
  parentId: string | null
  path: string[] // ancestor item ids, outermost first ([] at depth 0)
  childCount: number
  collapsed: boolean // has children but expanded === false (children not emitted)
  state?: ItemState
  priority?: Priority
  startTime?: string
  endTime?: string
}

export type DropTarget = {
  slot: number // insertion index in the compact row list (where the gap opens)
  depth: number // 0 or 1 (v1 cap — deeper subtrees ride along but drops land at ≤1)
  parentId: string | null
  bandId: string
  index: number // insertion index among the destination siblings
}

export function flattenBands(bands: Band[]): Row[] {
  const rows: Row[] = []
  const walk = (item: CalendarItem, depth: number, path: string[], bandId: string, color: string) => {
    const collapsed = item.children.length > 0 && item.expanded === false
    rows.push({
      kind: 'item', id: item.id, text: item.text, color, type: item.type,
      depth, bandId, parentId: path[path.length - 1] ?? null, path,
      childCount: item.children.length, collapsed,
      state: item.state, priority: item.priority, startTime: item.startTime, endTime: item.endTime,
    })
    if (!collapsed) for (const c of item.children) walk(c, depth + 1, [...path, item.id], bandId, color)
  }
  for (const b of bands) {
    rows.push({
      kind: 'division', id: b.id, text: b.name, color: b.color, type: 'division',
      depth: 0, bandId: b.id, parentId: null, path: [], childCount: b.items.length, collapsed: false,
    })
    for (const item of b.items) walk(item, 0, [], b.id, b.color)
  }
  return rows
}

// The dragged span: the row plus its (contiguous) visible descendant rows.
export function spanLenAt(rows: Row[], index: number): number {
  const depth = rows[index].depth
  let n = 1
  for (let i = index + 1; i < rows.length; i++) {
    if (rows[i].kind !== 'item' || rows[i].depth <= depth) break
    n++
  }
  return n
}

export function buildCompact(rows: Row[], spanStart: number, spanLen: number): Row[] {
  return rows.slice(0, spanStart).concat(rows.slice(spanStart + spanLen))
}

// Allowed insertion depths at `slot`, from outline rules: never separate a parent from
// its (visible) children, never split the next row from its ancestors. Depths are then
// capped to {0, 1} for v1 drops. Returns null for an unusable slot.
function slotOptions(
  compact: Row[], slot: number,
): { min: number; max: number; prev: Row } | null {
  'worklet'
  const p = compact[slot - 1]
  const n = compact[slot]
  if (!p) return null
  if (p.kind === 'division') return { min: 0, max: 0, prev: p }
  const nIsItem = !!n && n.kind === 'item'
  if (nIsItem && n.depth > p.depth) {
    // p's children follow — only "first child of p" keeps the run intact.
    return { min: p.depth + 1, max: p.depth + 1, prev: p }
  }
  // A collapsed parent hides its children: inserting right after it at depth+1 would
  // land invisibly inside; treat its "into" option as valid anyway (append as last
  // child is well-defined) — but simplest v1: don't offer "into" a collapsed parent.
  const intoMax = p.collapsed ? p.depth : p.depth + 1
  return { min: nIsItem ? n.depth : 0, max: intoMax, prev: p }
}

function parentForDepth(prev: Row, depth: number): string | null {
  'worklet'
  if (depth === 0) return null
  return depth === prev.depth + 1 ? prev.id : prev.path[depth - 1]
}

function finish(compact: Row[], slot: number, depth: number, parentId: string | null): DropTarget {
  'worklet'
  let bandId = compact[0]?.bandId ?? ''
  for (let i = slot - 1; i >= 0; i--) {
    if (compact[i].kind === 'division') { bandId = compact[i].id; break }
  }
  let index = 0
  for (let i = 0; i < slot; i++) {
    const r = compact[i]
    if (r.kind !== 'item') continue
    if (depth >= 1 ? r.parentId === parentId : r.depth === 0 && r.bandId === bandId) index++
  }
  return { slot, depth, parentId, bandId, index }
}

function allowedAt(compact: Row[], slot: number, pinTop: boolean): { min: number; max: number; prev: Row } | null {
  'worklet'
  const o = slotOptions(compact, slot)
  if (!o) return null
  const min = o.min
  const max = Math.min(o.max, 1) // v1 cap: drops land at depth 0 or 1
  if (min > max) return null
  if (pinTop && min > 0) return null
  return { min, max, prev: o.prev }
}

// rawSlot comes from the drag y; wantDepth from the drag x. Blocks are pinned to
// depth 0 (top-level structures) and snap to the nearest valid slot.
export function resolveDrop(
  compact: Row[], rawSlot: number, wantDepth: number, pinTop: boolean,
): DropTarget {
  'worklet'
  const maxSlot = compact.length
  const clamped = Math.min(Math.max(rawSlot, 1), maxSlot)
  let found: { slot: number; o: { min: number; max: number; prev: Row } } | null = null
  for (let d = 0; d <= maxSlot && !found; d++) {
    const below = clamped - d
    const above = clamped + d
    if (below >= 1) {
      const o = allowedAt(compact, below, pinTop)
      if (o) { found = { slot: below, o }; break }
    }
    if (above <= maxSlot) {
      const o = allowedAt(compact, above, pinTop)
      if (o) { found = { slot: above, o }; break }
    }
  }
  if (!found) return { slot: 1, depth: 0, parentId: null, bandId: compact[0]?.bandId ?? '', index: 0 }
  const depth = pinTop ? 0 : Math.min(Math.max(wantDepth, found.o.min), found.o.max)
  return finish(compact, found.slot, depth, parentForDepth(found.o.prev, depth))
}

function removeById(items: CalendarItem[], id: string): CalendarItem | null {
  const i = items.findIndex(it => it.id === id)
  if (i >= 0) return items.splice(i, 1)[0]
  for (const it of items) {
    const found = removeById(it.children, id)
    if (found) return found
  }
  return null
}

export function findInBands(bands: Band[], id: string): CalendarItem | null {
  for (const b of bands) {
    const walk = (items: CalendarItem[]): CalendarItem | null => {
      for (const it of items) {
        if (it.id === id) return it
        const deep = walk(it.children)
        if (deep) return deep
      }
      return null
    }
    const found = walk(b.items)
    if (found) return found
  }
  return null
}

// Commit a resolved drop. `index` was computed against the compact list (dragged item
// already excluded), so remove-then-insert lands correctly. Division stamping is the
// caller's concern (bands are semantics-free).
export function applyBandsDrop(bands: Band[], dragId: string, t: DropTarget): Band[] {
  const next: Band[] = JSON.parse(JSON.stringify(bands))
  let dragged: CalendarItem | null = null
  for (const b of next) {
    dragged = removeById(b.items, dragId)
    if (dragged) break
  }
  if (!dragged) return next
  if (t.parentId) {
    const parent = findInBands(next, t.parentId)
    if (!parent) return next
    parent.children.splice(t.index, 0, dragged)
  } else {
    const band = next.find(b => b.id === t.bandId)
    if (!band) return next
    band.items.splice(t.index, 0, dragged)
  }
  return next
}
