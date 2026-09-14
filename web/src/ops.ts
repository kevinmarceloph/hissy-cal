// Pure structural operations for the web reboot — the keyboard suite's engine.
// Each op deep-clones the state, mutates the copy, and returns it (plus focus hints
// where the caller moves the caret). Ops act on the editing surfaces: the given day
// and the active inbox. Sibling semantics follow the visual grouping (top-level day
// items grouped by division band, matching the old web's resolveSiblings contract).
import {
  appendHistory, applyBandsDrop, bandsToDayItems, cloneItemsWithNewIds, dayToBands,
  findItemById, inboxToBands, newId, parseItemInput, pruneNestedIds,
  type AppState, type CalendarItem, type DivisionConfig, type DropTarget,
  type HistoryLocation,
} from 'hissycal-shared'

export interface OpCtx {
  date: string
  divisions: DivisionConfig[]
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

function activeInbox(s: AppState) {
  return s.inboxes.find(i => i.id === s.activeInboxId) ?? s.inboxes[0]
}

function knownDivision(divisions: DivisionConfig[], d?: string): boolean {
  return !!d && divisions.some(div => div.id === d)
}

// Locates `id` on the editing surfaces of the CLONED state. `list` is always the real,
// mutable array containing the item. For top-level day items, `bandIds` lists the ids
// of the item's visual band-mates in day-items order (for band-scoped sibling ops).
interface Loc {
  item: CalendarItem
  list: CalendarItem[]
  index: number
  parent: CalendarItem | null
  where: 'day' | 'inbox'
  bandIds: string[] | null
}

function locate(s: AppState, ctx: OpCtx, id: string): Loc | null {
  const day = s.days[ctx.date]
  const findNested = (items: CalendarItem[], where: 'day' | 'inbox'): Loc | null => {
    for (const p of items) {
      const i = p.children.findIndex(c => c.id === id)
      if (i >= 0) return { item: p.children[i], list: p.children, index: i, parent: p, where, bandIds: null }
      const deep = findNested(p.children, where)
      if (deep) return deep
    }
    return null
  }
  if (day) {
    const i = day.items.findIndex(it => it.id === id)
    if (i >= 0) {
      const item = day.items[i]
      const inBand = (it: CalendarItem) =>
        knownDivision(ctx.divisions, item.division)
          ? it.division === item.division
          : !knownDivision(ctx.divisions, it.division)
      return {
        item, list: day.items, index: i, parent: null, where: 'day',
        bandIds: day.items.filter(inBand).map(it => it.id),
      }
    }
    const nested = findNested(day.items, 'day')
    if (nested) return nested
  }
  const ib = activeInbox(s)
  const j = ib.items.findIndex(it => it.id === id)
  if (j >= 0) return { item: ib.items[j], list: ib.items, index: j, parent: null, where: 'inbox', bandIds: ib.items.map(it => it.id) }
  return findNested(ib.items, 'inbox')
}

function blankItem(): CalendarItem {
  return {
    id: newId(), type: 'task', text: '', children: [], state: 'todo', priority: 0, expanded: true,
    history: appendHistory(undefined, { type: 'created', at: new Date().toISOString() }),
  }
}

// Enter: a new empty sibling right after `id` (inherits the parent, or the band's
// division at top level, and the anchor's type — a note's sibling is a note; blocks
// spawn plain tasks). Returns the new item's id for focus.
export function createItemAfter(state: AppState, ctx: OpCtx, id: string): { state: AppState; newId: string } {
  const s = clone(state)
  const loc = locate(s, ctx, id)
  if (!loc) return { state, newId: id }
  const item = blankItem()
  item.type = loc.item.type === 'block' ? 'task' : loc.item.type
  if (loc.parent === null && loc.where === 'day' && loc.item.division) item.division = loc.item.division
  loc.list.splice(loc.index + 1, 0, item)
  return { state: s, newId: item.id }
}

// Enter at the very start of a non-empty item: a new empty sibling above, leaving the
// current item (text + children) intact and pushed down. Blocks get a task above.
export function createItemBefore(state: AppState, ctx: OpCtx, id: string): { state: AppState; newId: string } {
  const s = clone(state)
  const loc = locate(s, ctx, id)
  if (!loc) return { state, newId: id }
  const item = blankItem()
  item.type = loc.item.type === 'block' ? 'task' : loc.item.type
  if (loc.parent === null && loc.where === 'day' && loc.item.division) item.division = loc.item.division
  loc.list.splice(loc.index, 0, item)
  return { state: s, newId: item.id }
}

// Enter mid-text: the current item keeps `before` (run through the prefix pipeline);
// the suffix becomes a new sibling right after, adopting the current item's children —
// the text that moved down keeps its subtree. Returns the new item's id for focus.
export function splitItem(
  state: AppState, ctx: OpCtx, id: string, before: string, after: string,
): { state: AppState; newId: string } {
  const s = updateItemText(state, id, before)
  if (s === state) return { state, newId: id }
  const loc = locate(s, ctx, id)
  if (!loc) return { state, newId: id }
  const item = blankItem()
  item.type = loc.item.type
  item.text = after
  item.children = loc.item.children
  loc.item.children = []
  if (loc.parent === null && loc.where === 'day' && loc.item.division) item.division = loc.item.division
  loc.list.splice(loc.index + 1, 0, item)
  return { state: s, newId: item.id }
}

// Indent width of a pasted line's leading whitespace (tab = 4 spaces).
export function indentWidth(line: string): number {
  const ws = line.match(/^[\t ]*/)![0]
  return [...ws].reduce((n, ch) => n + (ch === '\t' ? 4 : 1), 0)
}

function itemFromLine(raw: string): CalendarItem {
  const item = blankItem()
  const p = parseItemInput(raw)
  item.text = p.text
  if (p.type) item.type = p.type
  if (p.state) item.state = p.state
  if (p.priority !== null) item.priority = p.priority
  if (p.startTime !== undefined) item.startTime = p.startTime
  if (p.endTime !== undefined) item.endTime = p.endTime
  return item
}

// Multi-line paste: each line becomes an item after `id`, run through the prefix
// pipeline. Leading whitespace nests deeper lines under the previous shallower one;
// lines deeper than `anchorWidth` (the pasted first line's indent, whose text was
// merged into the anchor) become children of the anchor itself. Returns the last
// created item's id for focus.
export function createItemsAfter(
  state: AppState, ctx: OpCtx, id: string, lines: string[], anchorWidth = 0,
): { state: AppState; lastId: string } {
  const s = clone(state)
  const loc = locate(s, ctx, id)
  if (!loc || lines.length === 0) return { state, lastId: id }
  const division = loc.parent === null && loc.where === 'day' ? loc.item.division : undefined
  const roots: CalendarItem[] = []
  const stack: { width: number; item: CalendarItem }[] = [{ width: anchorWidth, item: loc.item }]
  let lastId = id
  for (const line of lines) {
    const width = indentWidth(line)
    const item = itemFromLine(line)
    while (stack.length > 1 && stack[stack.length - 1].width >= width) stack.pop()
    const top = stack[stack.length - 1]
    if (stack.length === 1 && width <= top.width) {
      if (division) item.division = division
      roots.push(item)
    } else {
      top.item.children.push(item)
      top.item.expanded = true
    }
    stack.push({ width, item })
    lastId = item.id
  }
  loc.list.splice(loc.index + 1, 0, ...roots)
  return { state: s, lastId }
}

// The ghost "+" row: a new empty item at the end of a band (day) or the inbox.
export function createItemInBand(
  state: AppState, ctx: OpCtx, band: string | 'anytime' | 'inbox',
): { state: AppState; newId: string } {
  const s = clone(state)
  const item = blankItem()
  if (band === 'inbox') {
    activeInbox(s).items.push(item)
  } else {
    if (band !== 'anytime') item.division = band
    ;(s.days[ctx.date] ??= { items: [] }).items.push(item)
  }
  return { state: s, newId: item.id }
}

// Tab: the previous visual sibling becomes the parent.
export function indentItem(state: AppState, ctx: OpCtx, id: string): AppState {
  const s = clone(state)
  const loc = locate(s, ctx, id)
  if (!loc) return state
  let prev: CalendarItem | undefined
  if (loc.bandIds) {
    const bi = loc.bandIds.indexOf(id)
    if (bi <= 0) return state
    prev = loc.list.find(it => it.id === loc.bandIds![bi - 1])
  } else {
    if (loc.index <= 0) return state
    prev = loc.list[loc.index - 1]
  }
  if (!prev) return state
  loc.list.splice(loc.list.indexOf(loc.item), 1)
  prev.children.push(loc.item)
  prev.expanded = true
  return s
}

// Shift+Tab: out one level, landing right after the old parent (inheriting its band).
export function dedentItem(state: AppState, ctx: OpCtx, id: string): AppState {
  const s = clone(state)
  const loc = locate(s, ctx, id)
  if (!loc || loc.parent === null) return state
  const parent = loc.parent
  loc.list.splice(loc.index, 1)
  const parentLoc = locate(s, ctx, parent.id)
  if (!parentLoc) return state
  if (parentLoc.parent === null && parentLoc.where === 'day') {
    if (parent.division) loc.item.division = parent.division
    else delete loc.item.division
  }
  parentLoc.list.splice(parentLoc.index + 1, 0, loc.item)
  return s
}

// Cmd+Shift+↑/↓: swap with the neighboring visual sibling (band-scoped at top level).
export function moveItemSibling(state: AppState, ctx: OpCtx, id: string, dir: 'up' | 'down'): AppState {
  const s = clone(state)
  const loc = locate(s, ctx, id)
  if (!loc) return state
  if (loc.bandIds) {
    const bi = loc.bandIds.indexOf(id)
    const ni = dir === 'up' ? bi - 1 : bi + 1
    if (ni < 0 || ni >= loc.bandIds.length) return state
    const a = loc.list.findIndex(it => it.id === id)
    const b = loc.list.findIndex(it => it.id === loc.bandIds![ni])
    ;[loc.list[a], loc.list[b]] = [loc.list[b], loc.list[a]]
  } else {
    const ni = dir === 'up' ? loc.index - 1 : loc.index + 1
    if (ni < 0 || ni >= loc.list.length) return state
    ;[loc.list[loc.index], loc.list[ni]] = [loc.list[ni], loc.list[loc.index]]
  }
  return s
}

// Backspace at the caret's start: merge into the previous visual sibling — its text
// gains ours, children concatenate (the common undo-a-split case). Returns the merge
// target and the caret position (the old text boundary).
export function mergeIntoPrev(
  state: AppState, ctx: OpCtx, id: string,
): { state: AppState; focusId: string; caret: number } | null {
  const s = clone(state)
  const loc = locate(s, ctx, id)
  if (!loc) return null
  let prev: CalendarItem | undefined
  if (loc.bandIds) {
    const bi = loc.bandIds.indexOf(id)
    if (bi <= 0) return null
    prev = loc.list.find(it => it.id === loc.bandIds![bi - 1])
  } else {
    if (loc.index <= 0) return null
    prev = loc.list[loc.index - 1]
  }
  if (!prev) return null
  const caret = prev.text.length
  prev.text = prev.text + loc.item.text
  prev.children = prev.children.concat(loc.item.children)
  loc.list.splice(loc.list.indexOf(loc.item), 1)
  return { state: s, focusId: prev.id, caret }
}

export function deleteItem(state: AppState, ctx: OpCtx, id: string): AppState {
  const s = clone(state)
  const loc = locate(s, ctx, id)
  if (!loc) return state
  loc.list.splice(loc.index, 1)
  return s
}

// Mutates `s` in place; true when the item was found.
function mutateIn(s: AppState, id: string, fn: (item: CalendarItem) => void): boolean {
  const visit = (items: CalendarItem[]): boolean => {
    for (const it of items) {
      if (it.id === id) { fn(it); return true }
      if (visit(it.children)) return true
    }
    return false
  }
  for (const day of Object.values(s.days)) if (visit(day.items)) return true
  for (const ib of s.inboxes) if (visit(ib.items)) return true
  return false
}

function mutate(state: AppState, id: string, fn: (item: CalendarItem) => void): AppState {
  const s = clone(state)
  return mutateIn(s, id, fn) ? s : state
}

export function toggleItemState(state: AppState, id: string): AppState {
  return mutate(state, id, it => {
    it.state = it.state === 'done' || it.state === 'cancelled' ? 'todo' : 'done'
  })
}

export function setItemField(state: AppState, id: string, fn: (item: CalendarItem) => void): AppState {
  return mutate(state, id, fn)
}

export function toggleExpanded(state: AppState, id: string): AppState {
  return mutate(state, id, it => { it.expanded = !(it.expanded !== false) })
}

// Text commit runs the shared prefix pipeline; absent prefixes leave fields untouched.
export function updateItemText(state: AppState, id: string, raw: string): AppState {
  const p = parseItemInput(raw)
  return mutate(state, id, it => {
    it.text = p.text
    if (p.type) it.type = p.type
    if (p.state) it.state = p.state
    if (p.priority !== null) it.priority = p.priority
    if (p.startTime !== undefined) it.startTime = p.startTime
    if (p.endTime !== undefined) it.endTime = p.endTime
  })
}

function removeEverywhere(s: AppState, id: string): { item: CalendarItem; from: HistoryLocation } | null {
  const removeIn = (items: CalendarItem[]): CalendarItem | null => {
    const i = items.findIndex(it => it.id === id)
    if (i >= 0) return items.splice(i, 1)[0]
    for (const it of items) {
      const found = removeIn(it.children)
      if (found) return found
    }
    return null
  }
  for (const [date, day] of Object.entries(s.days)) {
    const item = removeIn(day.items)
    if (item) return { item, from: { kind: 'day', date, division: item.division } }
  }
  for (const ib of s.inboxes) {
    const item = removeIn(ib.items)
    if (item) return { item, from: { kind: 'inbox', inboxId: ib.id, inboxName: ib.name } }
  }
  return null
}

// Clears startTime + division on entry (inbox items carry neither). Mutates `s`.
function moveOneToInbox(s: AppState, id: string): boolean {
  const removed = removeEverywhere(s, id)
  if (!removed) return false
  const ib = activeInbox(s)
  delete removed.item.startTime
  delete removed.item.division
  removed.item.history = appendHistory(removed.item.history, {
    type: 'moved', at: new Date().toISOString(),
    from: removed.from, to: { kind: 'inbox', inboxId: ib.id, inboxName: ib.name },
  })
  ib.items.push(removed.item)
  return true
}

export function moveToInbox(state: AppState, id: string): AppState {
  const s = clone(state)
  return moveOneToInbox(s, id) ? s : state
}

// Re-schedule: times are preserved (division only when explicitly given). Mutates `s`.
function moveOneToDate(s: AppState, id: string, date: string, division?: string): boolean {
  const removed = removeEverywhere(s, id)
  if (!removed) return false
  if (division !== undefined) {
    if (division === 'anytime') delete removed.item.division
    else removed.item.division = division
  }
  removed.item.history = appendHistory(removed.item.history, {
    type: 'moved', at: new Date().toISOString(),
    from: removed.from, to: { kind: 'day', date, division: removed.item.division },
  })
  ;(s.days[date] ??= { items: [] }).items.push(removed.item)
  return true
}

export function moveToDate(state: AppState, id: string, date: string, division?: string): AppState {
  const s = clone(state)
  return moveOneToDate(s, id, date, division) ? s : state
}

// ── W7: multi-select bulk ops ────────────────────────────────────────────────
// Callers pass ids in visual order; structural ops prune nested selections first
// (moving/deleting/duplicating a parent already covers its children).

export function bulkMarkDone(state: AppState, ids: string[]): AppState {
  const s = clone(state)
  for (const id of ids) mutateIn(s, id, it => { it.state = 'done' })
  return s
}

export function bulkMoveToDate(state: AppState, ids: string[], date: string, division?: string): AppState {
  const s = clone(state)
  for (const id of pruneNestedIds(state, ids)) moveOneToDate(s, id, date, division)
  return s
}

export function bulkMoveToInbox(state: AppState, ids: string[]): AppState {
  const s = clone(state)
  for (const id of pruneNestedIds(state, ids)) moveOneToInbox(s, id)
  return s
}

export function bulkDelete(state: AppState, ids: string[]): AppState {
  const s = clone(state)
  for (const id of pruneNestedIds(state, ids)) removeEverywhere(s, id)
  return s
}

// Each duplicate lands right after its original (children cloned, every id fresh);
// the copies carry a fresh 'created' history instead of the original's provenance.
export function bulkDuplicate(state: AppState, ids: string[]): AppState {
  const s = clone(state)
  const findList = (id: string): { list: CalendarItem[]; index: number } | null => {
    const search = (items: CalendarItem[]): { list: CalendarItem[]; index: number } | null => {
      const i = items.findIndex(it => it.id === id)
      if (i >= 0) return { list: items, index: i }
      for (const it of items) {
        const deep = search(it.children)
        if (deep) return deep
      }
      return null
    }
    for (const day of Object.values(s.days)) {
      const found = search(day.items)
      if (found) return found
    }
    for (const ib of s.inboxes) {
      const found = search(ib.items)
      if (found) return found
    }
    return null
  }
  const stripHistory = (it: CalendarItem) => {
    delete it.history
    it.children.forEach(stripHistory)
  }
  for (const id of pruneNestedIds(state, ids)) {
    const loc = findList(id)
    if (!loc) continue
    const copy = cloneItemsWithNewIds([loc.list[loc.index]])[0]
    stripHistory(copy)
    copy.history = appendHistory(undefined, { type: 'created', at: new Date().toISOString() })
    loc.list.splice(loc.index + 1, 0, copy)
  }
  return s
}

// W2: commit a resolved band-engine drop (same semantics as mobile's store).
export function applyDayDrop(state: AppState, ctx: OpCtx, dragId: string, t: DropTarget): AppState {
  const s = clone(state)
  const day = s.days[ctx.date]
  if (!day) return state
  const bands = dayToBands(day.items, ctx.divisions)
  day.items = bandsToDayItems(applyBandsDrop(bands, dragId, t), t.parentId ? null : dragId)
  return s
}

export function applyInboxDrop(state: AppState, dragId: string, t: DropTarget): AppState {
  const s = clone(state)
  const ib = activeInbox(s)
  ib.items = applyBandsDrop(inboxToBands(ib), dragId, t)[0].items
  return s
}

// W3 (#13): unfinished items on days strictly before `beforeDate`, oldest first, with
// their day + ancestry text path — feed for the Vacuum review modal. Notes and
// done/cancelled items are not up for review; blocks review only when unfinished
// children exist beneath them (the children themselves are listed, not the block).
export interface VacuumCandidate {
  id: string
  date: string
  text: string
  path: string[] // ancestor texts, outermost first
}

export function collectVacuumCandidates(state: AppState, beforeDate: string): VacuumCandidate[] {
  const out: VacuumCandidate[] = []
  const dates = Object.keys(state.days).filter(d => d < beforeDate).sort()
  for (const date of dates) {
    const walk = (items: CalendarItem[], path: string[]) => {
      for (const it of items) {
        if (it.type === 'task' && it.state !== 'done' && it.state !== 'cancelled') {
          out.push({ id: it.id, date, text: it.text, path })
        }
        walk(it.children, [...path, it.text])
      }
    }
    walk(state.days[date].items, [])
  }
  return out
}

// W3: division deletion support — how many items (across all days) reference it.
export function countDivisionUses(state: AppState, divisionId: string): number {
  let n = 0
  for (const day of Object.values(state.days)) {
    for (const it of day.items) if (it.division === divisionId) n++
  }
  return n
}

export { findItemById }
