// Pure drag/drop logic for the M1a spike. No React/RN imports: unit-tested with
// vitest and called from Reanimated worklets (hence the 'worklet' directives).
//
// Model (spike-only, deliberately smaller than the real CalendarItem):
// two-level tree — divisions contain top-level items; only blocks have children.

export type SpikeItem = {
  id: string
  text: string
  type: 'task' | 'block'
  children?: SpikeItem[]
}

export type Division = {
  id: string
  name: string
  color: string
  items: SpikeItem[]
}

// One uniform row shape (simpler to pass into worklets than a discriminated union).
export type Row = {
  kind: 'division' | 'item'
  id: string
  text: string
  color: string
  type: 'task' | 'block' | 'division'
  depth: 0 | 1
  divId: string
  parentId: string | null
  childCount: number
}

export type DropTarget = {
  slot: number // insertion index in the compact row list (where the gap opens)
  depth: 0 | 1
  parentId: string | null
  divId: string
  index: number // insertion index among the destination siblings
}

export function flatten(divs: Division[]): Row[] {
  const rows: Row[] = []
  for (const d of divs) {
    rows.push({
      kind: 'division', id: d.id, text: d.name, color: d.color,
      type: 'division', depth: 0, divId: d.id, parentId: null, childCount: d.items.length,
    })
    for (const it of d.items) {
      rows.push({
        kind: 'item', id: it.id, text: it.text, color: d.color,
        type: it.type, depth: 0, divId: d.id, parentId: null, childCount: it.children?.length ?? 0,
      })
      for (const c of it.children ?? []) {
        rows.push({
          kind: 'item', id: c.id, text: c.text, color: d.color,
          type: c.type, depth: 1, divId: d.id, parentId: it.id, childCount: 0,
        })
      }
    }
  }
  return rows
}

// The dragged span is the row itself plus its (contiguous) child rows.
export function spanLenAt(rows: Row[], index: number): number {
  const id = rows[index].id
  let n = 1
  for (let i = index + 1; i < rows.length && rows[i].parentId === id; i++) n++
  return n
}

// The row list with the dragged span removed — all slot math runs against this.
export function buildCompact(rows: Row[], spanStart: number, spanLen: number): Row[] {
  return rows.slice(0, spanStart).concat(rows.slice(spanStart + spanLen))
}

// Which depths are valid for an insertion at `slot`, given live structure (not
// stale childCount — the dragged span is already removed from `compact`).
function slotOptions(compact: Row[], slot: number): { d0: boolean; d1: boolean; parentId: string | null } {
  'worklet'
  const prev = compact[slot - 1]
  const next = compact[slot]
  if (!prev) return { d0: false, d1: false, parentId: null }
  if (prev.kind === 'division') return { d0: true, d1: false, parentId: null }
  if (prev.depth === 0) {
    if (prev.type === 'block') {
      const hasChildrenFollowing =
        !!next && next.kind === 'item' && next.depth === 1 && next.parentId === prev.id
      // Between a block header and its children only "first child" is coherent.
      if (hasChildrenFollowing) return { d0: false, d1: true, parentId: prev.id }
      return { d0: true, d1: true, parentId: prev.id }
    }
    return { d0: true, d1: false, parentId: null }
  }
  // prev is a child: mid-run stays a child; at the end of the run outdent is allowed.
  const midRun = !!next && next.kind === 'item' && next.depth === 1 && next.parentId === prev.parentId
  if (midRun) return { d0: false, d1: true, parentId: prev.parentId }
  return { d0: true, d1: true, parentId: prev.parentId }
}

function finish(compact: Row[], slot: number, depth: 0 | 1, parentId: string | null): DropTarget {
  'worklet'
  let divId = compact[0].divId
  for (let i = slot - 1; i >= 0; i--) {
    if (compact[i].kind === 'division') { divId = compact[i].id; break }
  }
  let index = 0
  for (let i = 0; i < slot; i++) {
    const r = compact[i]
    if (r.kind !== 'item') continue
    if (depth === 1 ? r.parentId === parentId : r.depth === 0 && r.divId === divId) index++
  }
  return { slot, depth, parentId: depth === 1 ? parentId : null, divId, index }
}

// rawSlot comes from the drag y; wantDepth from the drag x. Items carrying
// children (blocks) are pinned to depth 0 and snap to the nearest valid slot.
export function resolveDrop(
  compact: Row[], rawSlot: number, wantDepth: number, draggedIsParent: boolean,
): DropTarget {
  'worklet'
  const maxSlot = compact.length
  let slot = Math.min(Math.max(rawSlot, 1), maxSlot)
  if (draggedIsParent) {
    let best = -1
    for (let d = 0; d <= maxSlot && best < 0; d++) {
      const below = slot - d
      const above = slot + d
      if (below >= 1 && slotOptions(compact, below).d0) best = below
      else if (above <= maxSlot && slotOptions(compact, above).d0) best = above
    }
    return finish(compact, best, 0, null)
  }
  const o = slotOptions(compact, slot)
  let depth: 0 | 1
  if (o.d0 && o.d1) depth = wantDepth >= 1 ? 1 : 0
  else if (o.d1) depth = 1
  else depth = 0
  return finish(compact, slot, depth, depth === 1 ? o.parentId : null)
}

// Commit a resolved drop to the tree. `index` was computed against the compact
// list (dragged item already excluded), so remove-then-insert lands correctly.
export function applyDrop(
  divs: Division[], dragId: string, t: { divId: string; parentId: string | null; index: number },
): Division[] {
  const next: Division[] = JSON.parse(JSON.stringify(divs))
  let dragged: SpikeItem | null = null
  outer: for (const d of next) {
    const i = d.items.findIndex(it => it.id === dragId)
    if (i >= 0) { dragged = d.items.splice(i, 1)[0]; break }
    for (const it of d.items) {
      const c = it.children?.findIndex(ch => ch.id === dragId) ?? -1
      if (c >= 0) { dragged = it.children!.splice(c, 1)[0]; break outer }
    }
  }
  if (!dragged) return next
  const dest = next.find(d => d.id === t.divId)!
  if (t.parentId) {
    const parent = dest.items.find(it => it.id === t.parentId)!
    ;(parent.children ??= []).splice(t.index, 0, dragged)
  } else {
    dest.items.splice(t.index, 0, dragged)
  }
  return next
}
