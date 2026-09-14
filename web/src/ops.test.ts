import { describe, expect, it } from 'vitest'
import type { AppState, CalendarItem } from 'hissycal-shared'
import {
  applyDayDrop, bulkDelete, bulkDuplicate, bulkMarkDone, bulkMoveToDate, bulkMoveToInbox,
  collectVacuumCandidates, countDivisionUses, createItemAfter, createItemBefore,
  createItemInBand, createItemsAfter, dedentItem, deleteItem, indentItem, mergeIntoPrev,
  moveItemSibling, moveToDate, moveToInbox, splitItem, toggleItemState,
  updateItemText, type OpCtx,
} from './ops'
import { buildCompact, dayToBands, flattenBands, pruneNestedIds, resolveDrop, spanLenAt } from 'hissycal-shared'

const item = (id: string, over: Partial<CalendarItem> = {}): CalendarItem => ({
  id, type: 'task', text: id, children: [], state: 'todo', priority: 0, expanded: true, ...over,
})

const DIVISIONS = [
  { id: 'morning', name: 'Morning', color: '#059669', startMinutes: 360, endMinutes: 720 },
  { id: 'evening', name: 'Evening', color: '#7c3aed', startMinutes: 1080, endMinutes: 1440 },
]
const DATE = '2026-09-09'
const ctx: OpCtx = { date: DATE, divisions: DIVISIONS }

function base(): AppState {
  return {
    days: {
      [DATE]: { items: [
        item('b1', { type: 'block', division: 'morning', children: [item('c1'), item('c2')] }),
        item('m1', { division: 'morning' }),
        item('e1', { division: 'evening' }),
        item('m2', { division: 'morning' }),
        item('loose'),
      ] },
    },
    inboxes: [{ id: 'inbox-default', name: 'Inbox', items: [item('i1'), item('i2')] }],
    activeInboxId: 'inbox-default',
    selectedDate: DATE,
  }
}

const dayIds = (s: AppState) => s.days[DATE].items.map(i => i.id)

describe('createItemAfter / createItemInBand', () => {
  it('creates an empty sibling after a top-level item, inheriting its division', () => {
    const { state, newId } = createItemAfter(base(), ctx, 'm1')
    expect(dayIds(state)[2]).toBe(newId)
    const created = state.days[DATE].items[2]
    expect(created.division).toBe('morning')
    expect(created.text).toBe('')
  })

  it('creates inside the same parent for nested items', () => {
    const { state, newId } = createItemAfter(base(), ctx, 'c1')
    const b1 = state.days[DATE].items[0]
    expect(b1.children.map(c => c.id)).toEqual(['c1', newId, 'c2'])
  })

  it('creates in the inbox after an inbox item', () => {
    const { state, newId } = createItemAfter(base(), ctx, 'i1')
    expect(state.inboxes[0].items.map(i => i.id)).toEqual(['i1', newId, 'i2'])
  })

  it('ghost row appends to a band / the inbox', () => {
    let { state, newId } = createItemInBand(base(), ctx, 'evening')
    expect(state.days[DATE].items.at(-1)!.id).toBe(newId)
    expect(state.days[DATE].items.at(-1)!.division).toBe('evening')
    ;({ state, newId } = createItemInBand(base(), ctx, 'anytime'))
    expect(state.days[DATE].items.at(-1)!.division).toBeUndefined()
    ;({ state, newId } = createItemInBand(base(), ctx, 'inbox'))
    expect(state.inboxes[0].items.at(-1)!.id).toBe(newId)
  })
})

describe('createItemBefore', () => {
  it('inserts an empty sibling above, inheriting division and type', () => {
    const state = base()
    state.days[DATE].items[1].type = 'note'
    const { state: s, newId } = createItemBefore(state, ctx, 'm1')
    expect(dayIds(s)[1]).toBe(newId)
    const created = s.days[DATE].items[1]
    expect(created.text).toBe('')
    expect(created.type).toBe('note')
    expect(created.division).toBe('morning')
    expect(dayIds(s)[2]).toBe('m1')
  })

  it('a block gets a plain task above, and the block keeps its children', () => {
    const { state: s, newId } = createItemBefore(base(), ctx, 'b1')
    expect(dayIds(s)[0]).toBe(newId)
    expect(s.days[DATE].items[0].type).toBe('task')
    expect(s.days[DATE].items[1].children.map(c => c.id)).toEqual(['c1', 'c2'])
  })

  it('inserts inside the same parent for nested items', () => {
    const { state: s, newId } = createItemBefore(base(), ctx, 'c2')
    expect(s.days[DATE].items[0].children.map(c => c.id)).toEqual(['c1', newId, 'c2'])
  })
})

describe('splitItem', () => {
  it('keeps the prefix on the original and moves suffix + children to the new sibling', () => {
    const state = base()
    const m1 = state.days[DATE].items[1]
    m1.text = 'buy milk'
    m1.children = [item('k1')]
    const { state: s, newId } = splitItem(state, ctx, 'm1', 'buy', 'milk')
    const orig = s.days[DATE].items[1]
    const created = s.days[DATE].items[2]
    expect(orig.text).toBe('buy')
    expect(orig.children).toEqual([])
    expect(created.id).toBe(newId)
    expect(created.text).toBe('milk')
    expect(created.type).toBe('task')
    expect(created.division).toBe('morning')
    expect(created.children.map(c => c.id)).toEqual(['k1'])
  })

  it('runs the prefix pipeline on the kept text', () => {
    const { state: s } = splitItem(base(), ctx, 'm1', '3pm gym', 'session')
    const orig = s.days[DATE].items[1]
    expect(orig.text).toBe('gym')
    expect(orig.startTime).toBe('15:00')
    expect(s.days[DATE].items[2].startTime).toBeUndefined()
  })

  it('splits nested items within the same parent', () => {
    const { state: s, newId } = splitItem(base(), ctx, 'c1', 'c', '1')
    const b1 = s.days[DATE].items[0]
    expect(b1.children.map(c => c.text)).toEqual(['c', '1', 'c2'])
    expect(b1.children[1].id).toBe(newId)
  })
})

describe('indent / dedent', () => {
  it('indents under the previous band sibling (skipping other bands)', () => {
    // m2's previous *visual* sibling in Morning is m1, not e1.
    const s = indentItem(base(), ctx, 'm2')
    const m1 = s.days[DATE].items.find(i => i.id === 'm1')!
    expect(m1.children.map(c => c.id)).toEqual(['m2'])
    expect(dayIds(s)).toEqual(['b1', 'm1', 'e1', 'loose'])
  })

  it('first in band cannot indent', () => {
    const s = base()
    expect(indentItem(s, ctx, 'b1')).toBe(s)
  })

  it('dedents a child to after its parent, inheriting the parent band', () => {
    const s = dedentItem(base(), ctx, 'c1')
    expect(dayIds(s)).toEqual(['b1', 'c1', 'm1', 'e1', 'm2', 'loose'])
    expect(s.days[DATE].items[1].division).toBe('morning')
    expect(s.days[DATE].items[0].children.map(c => c.id)).toEqual(['c2'])
  })

  it('top-level cannot dedent', () => {
    const s = base()
    expect(dedentItem(s, ctx, 'm1')).toBe(s)
  })
})

describe('moveItemSibling', () => {
  it('swaps within the visual band, leaving other bands in place', () => {
    const s = moveItemSibling(base(), ctx, 'm2', 'up')
    expect(dayIds(s)).toEqual(['b1', 'm2', 'e1', 'm1', 'loose'])
  })

  it('stops at band edges', () => {
    const s = base()
    expect(moveItemSibling(s, ctx, 'b1', 'up')).toBe(s)
    expect(moveItemSibling(s, ctx, 'm2', 'down')).toBe(s)
  })

  it('swaps nested children', () => {
    const s = moveItemSibling(base(), ctx, 'c2', 'up')
    expect(s.days[DATE].items[0].children.map(c => c.id)).toEqual(['c2', 'c1'])
  })
})

describe('mergeIntoPrev', () => {
  it('merges text + children into the previous visual sibling with a caret hint', () => {
    const state = base()
    state.days[DATE].items[3].children = [item('m2kid')] // m2 gets a child
    const r = mergeIntoPrev(state, ctx, 'm2')!
    expect(r.focusId).toBe('m1')
    expect(r.caret).toBe(2)
    const m1 = r.state.days[DATE].items.find(i => i.id === 'm1')!
    expect(m1.text).toBe('m1m2')
    expect(m1.children.map(c => c.id)).toEqual(['m2kid'])
    expect(r.state.days[DATE].items.some(i => i.id === 'm2')).toBe(false)
  })

  it('returns null at the band start', () => {
    expect(mergeIntoPrev(base(), ctx, 'b1')).toBeNull()
  })
})

describe('applyDayDrop (W2)', () => {
  it('commits a resolved band drop: cross-band move stamps the division', () => {
    const state = base()
    const bands = dayToBands(state.days[DATE].items, DIVISIONS)
    const rows = flattenBands(bands)
    const i = rows.findIndex(r => r.id === 'm1')
    const span = spanLenAt(rows, i)
    const compact = buildCompact(rows, i, span)
    const slot = compact.findIndex(r => r.id === 'e1') + 1
    const t = resolveDrop(compact, slot, 0, false)
    const next = applyDayDrop(state, ctx, 'm1', t)
    const moved = next.days[DATE].items.find(it => it.id === 'm1')!
    expect(moved.division).toBe('evening')
    // normalized to visual order: m1 right after e1
    const ids = next.days[DATE].items.map(it => it.id)
    expect(ids.indexOf('m1')).toBe(ids.indexOf('e1') + 1)
  })
})

describe('collectVacuumCandidates / countDivisionUses (W3)', () => {
  it('collects unfinished past tasks with day + ancestry, oldest first', () => {
    const state = base()
    state.days['2026-09-07'] = { items: [
      item('old1', { state: 'done' }),
      item('old2', { type: 'block', children: [item('oldChild')] }),
    ] }
    state.days['2026-09-08'] = { items: [item('old3', { state: 'doing' })] }
    const out = collectVacuumCandidates(state, DATE)
    expect(out.map(c => c.id)).toEqual(['oldChild', 'old3'])
    expect(out[0].path).toEqual(['old2'])
    expect(out[0].date).toBe('2026-09-07')
  })

  it('ignores notes, done, cancelled, and current/future days', () => {
    const state = base()
    state.days['2026-09-08'] = { items: [
      item('n', { type: 'note' }),
      item('c', { state: 'cancelled' }),
    ] }
    expect(collectVacuumCandidates(state, DATE)).toEqual([])
  })

  it('counts division references across days', () => {
    const state = base()
    state.days['2026-09-08'] = { items: [item('x', { division: 'morning' })] }
    expect(countDivisionUses(state, 'morning')).toBe(4) // b1, m1, m2 + x
  })
})

describe('content ops', () => {
  it('toggle / delete / text pipeline', () => {
    let s = toggleItemState(base(), 'c1')
    expect(s.days[DATE].items[0].children[0].state).toBe('done')
    s = deleteItem(s, ctx, 'c1')
    expect(s.days[DATE].items[0].children.map(c => c.id)).toEqual(['c2'])
    s = updateItemText(s, 'm1', '# 3pm-5pm Focus !!')
    const m1 = s.days[DATE].items.find(i => i.id === 'm1')!
    expect(m1.type).toBe('block')
    expect(m1.startTime).toBe('15:00')
    expect(m1.endTime).toBe('17:00')
  })

  it('moveToInbox clears startTime + division and logs history', () => {
    const state = base()
    state.days[DATE].items[1].startTime = '09:00'
    const s = moveToInbox(state, 'm1')
    const moved = s.inboxes[0].items.at(-1)!
    expect(moved.id).toBe('m1')
    expect(moved.startTime).toBeUndefined()
    expect(moved.division).toBeUndefined()
    expect(moved.history!.at(-1)!.type).toBe('moved')
  })

  it('moveToDate preserves times and applies an explicit division', () => {
    const state = base()
    state.days[DATE].items[1].startTime = '09:00'
    const s = moveToDate(state, 'm1', '2026-09-10', 'evening')
    const moved = s.days['2026-09-10'].items.at(-1)!
    expect(moved.startTime).toBe('09:00')
    expect(moved.division).toBe('evening')
  })
})

describe('bulk ops (W7 multi-select)', () => {
  it('pruneNestedIds drops ids whose ancestor is also selected, keeping order', () => {
    expect(pruneNestedIds(base(), ['c1', 'b1', 'm1'])).toEqual(['b1', 'm1'])
    expect(pruneNestedIds(base(), ['c1', 'c2', 'm1'])).toEqual(['c1', 'c2', 'm1'])
  })

  it('bulkMarkDone marks every id done, including nested ones', () => {
    const s = bulkMarkDone(base(), ['m1', 'c1', 'i1'])
    expect(s.days[DATE].items.find(i => i.id === 'm1')!.state).toBe('done')
    expect(s.days[DATE].items[0].children[0].state).toBe('done')
    expect(s.inboxes[0].items[0].state).toBe('done')
  })

  it('bulkMoveToDate moves in the given order, pruning nested selections', () => {
    const s = bulkMoveToDate(base(), ['m1', 'c1', 'b1', 'e1'], '2026-09-10', 'evening')
    const moved = s.days['2026-09-10'].items
    expect(moved.map(i => i.id)).toEqual(['m1', 'b1', 'e1'])
    expect(moved.every(i => i.division === 'evening')).toBe(true)
    // c1 rode along inside b1 instead of being extracted
    expect(moved[1].children.map(c => c.id)).toEqual(['c1', 'c2'])
    expect(moved[0].history!.at(-1)!.type).toBe('moved')
    expect(dayIds(s)).toEqual(['m2', 'loose'])
  })

  it('bulkMoveToInbox clears times + divisions on each moved item', () => {
    const state = base()
    state.days[DATE].items[1].startTime = '09:00'
    const s = bulkMoveToInbox(state, ['m1', 'e1'])
    const tail = s.inboxes[0].items.slice(-2)
    expect(tail.map(i => i.id)).toEqual(['m1', 'e1'])
    expect(tail[0].startTime).toBeUndefined()
    expect(tail.every(i => i.division === undefined)).toBe(true)
  })

  it('bulkDelete removes each id once, tolerating nested selections', () => {
    const s = bulkDelete(base(), ['c2', 'b1', 'i2'])
    expect(dayIds(s)).toEqual(['m1', 'e1', 'm2', 'loose'])
    expect(s.inboxes[0].items.map(i => i.id)).toEqual(['i1'])
  })

  it('bulkDuplicate inserts fresh-id copies right after their originals', () => {
    const s = bulkDuplicate(base(), ['b1', 'c1', 'm1'])
    const ids = dayIds(s)
    expect(ids).toHaveLength(7) // b1 copy + m1 copy; c1 pruned (inside b1)
    expect(ids[0]).toBe('b1')
    const b1Copy = s.days[DATE].items[1]
    expect(b1Copy.id).not.toBe('b1')
    expect(b1Copy.text).toBe('b1')
    expect(b1Copy.children.map(c => c.text)).toEqual(['c1', 'c2'])
    expect(b1Copy.children.every(c => c.id !== 'c1' && c.id !== 'c2')).toBe(true)
    expect(b1Copy.history!.at(-1)!.type).toBe('created')
    expect(ids[2]).toBe('m1')
    expect(s.days[DATE].items[3].text).toBe('m1')
    expect(s.days[DATE].items[3].id).not.toBe('m1')
  })
})

describe('createItemsAfter (multi-line paste)', () => {
  it('creates one item per line after the anchor, inheriting its division', () => {
    const { state, lastId } = createItemsAfter(base(), ctx, 'm1', ['walk dog', 'water plants'])
    const items = state.days[DATE].items
    expect(items.map(i => i.text)).toEqual(['b1', 'm1', 'walk dog', 'water plants', 'e1', 'm2', 'loose'])
    expect(items[2].division).toBe('morning')
    expect(items[3].division).toBe('morning')
    expect(lastId).toBe(items[3].id)
  })

  it('nests indented lines under the previous shallower line', () => {
    const { state } = createItemsAfter(base(), ctx, 'loose', ['a', '  b', '\tc', '  d', 'e'])
    const [a, e] = state.days[DATE].items.slice(5)
    expect(a.text).toBe('a')
    expect(a.children.map(c => c.text)).toEqual(['b', 'd'])
    expect(a.children[0].children.map(c => c.text)).toEqual(['c'])
    expect(e.text).toBe('e')
    expect(state.days[DATE].items).toHaveLength(7)
  })

  it('lines deeper than anchorWidth become children of the anchor', () => {
    const { state, lastId } = createItemsAfter(base(), ctx, 'm1', ['  sub 1', '  sub 2', 'sibling'], 0)
    const m1 = state.days[DATE].items.find(i => i.id === 'm1')!
    expect(m1.children.map(c => c.text)).toEqual(['sub 1', 'sub 2'])
    const sibling = state.days[DATE].items[2]
    expect(sibling.text).toBe('sibling')
    expect(sibling.division).toBe('morning')
    expect(lastId).toBe(sibling.id)
  })

  it('runs each line through the prefix pipeline', () => {
    const { state } = createItemsAfter(base(), ctx, 'loose', ['# Deep work', '- a note', '!! urgent', '3pm-4pm meet'])
    const [block, note, urgent, meet] = state.days[DATE].items.slice(5)
    expect(block.type).toBe('block')
    expect(block.text).toBe('Deep work')
    expect(note.type).toBe('note')
    expect(urgent.priority).toBe(2)
    expect(meet.startTime).toBe('15:00')
    expect(meet.endTime).toBe('16:00')
  })

  it('creates inbox siblings after an inbox anchor, without divisions', () => {
    const { state } = createItemsAfter(base(), ctx, 'i1', ['x', 'y'])
    expect(state.inboxes[0].items.map(i => i.text)).toEqual(['i1', 'x', 'y', 'i2'])
    expect(state.inboxes[0].items[1].division).toBeUndefined()
  })

  it('nests inside the anchor parent for nested anchors', () => {
    const { state } = createItemsAfter(base(), ctx, 'c1', ['mid'])
    const b1 = state.days[DATE].items[0]
    expect(b1.children.map(c => c.text)).toEqual(['c1', 'mid', 'c2'])
  })
})
