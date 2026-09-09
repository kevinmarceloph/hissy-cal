import { describe, expect, it } from 'vitest'
import {
  applyDrop, buildCompact, flatten, resolveDrop, spanLenAt,
  type Division,
} from './logic'
import { SAMPLE } from './data'

// SAMPLE flat layout (indexes):
//  0 morning        7 t-plan          13 t-groceries
//  1 b-routine      8 afternoon       14 evening
//  2 t-meds         9 b-deepwork      15 b-gym
//  3 t-stretch     10 t-spec          16 t-dinner
//  4 t-journal     11 t-api           17 t-read
//  5 t-email       12 t-walk          18 t-teeth
//  6 t-email? no — 5 t-email, 6 t-plan... recomputed in tests below.

const rows = flatten(SAMPLE)
const idx = (id: string) => rows.findIndex(r => r.id === id)

describe('flatten / spanLenAt', () => {
  it('emits division headers, items, and children in order with depths', () => {
    expect(rows[0]).toMatchObject({ kind: 'division', id: 'morning' })
    expect(rows[1]).toMatchObject({ id: 'b-routine', depth: 0, childCount: 3 })
    expect(rows[2]).toMatchObject({ id: 't-meds', depth: 1, parentId: 'b-routine', divId: 'morning' })
  })

  it('span covers a block plus its children; tasks span one row', () => {
    expect(spanLenAt(rows, idx('b-routine'))).toBe(4)
    expect(spanLenAt(rows, idx('b-gym'))).toBe(1)
    expect(spanLenAt(rows, idx('t-email'))).toBe(1)
  })
})

describe('resolveDrop', () => {
  const dragTask = (id: string) => {
    const i = idx(id)
    return buildCompact(rows, i, spanLenAt(rows, i))
  }

  it('clamps: nothing can drop above the first division header', () => {
    const compact = dragTask('t-email')
    const t = resolveDrop(compact, -5, 0, false)
    expect(t.slot).toBe(1)
    expect(t).toMatchObject({ depth: 0, divId: 'morning', index: 0 })
  })

  it('after a division header only depth 0 is offered', () => {
    const compact = dragTask('t-email')
    const afternoonSlot = compact.findIndex(r => r.id === 'afternoon') + 1
    const t = resolveDrop(compact, afternoonSlot, 1, false)
    expect(t).toMatchObject({ depth: 0, parentId: null, divId: 'afternoon', index: 0 })
  })

  it('right after a block header with children, drop is forced to first child', () => {
    const compact = dragTask('t-email')
    const slot = compact.findIndex(r => r.id === 'b-routine') + 1
    const t = resolveDrop(compact, slot, 0, false)
    expect(t).toMatchObject({ depth: 1, parentId: 'b-routine', index: 0 })
  })

  it('mid-children-run stays a child regardless of wanted depth', () => {
    const compact = dragTask('t-email')
    const slot = compact.findIndex(r => r.id === 't-stretch') + 1 // between stretch & journal
    const t = resolveDrop(compact, slot, 0, false)
    expect(t).toMatchObject({ depth: 1, parentId: 'b-routine', index: 2 })
  })

  it('at the end of a children run, drag x picks child vs outdent', () => {
    const compact = dragTask('t-email')
    const slot = compact.findIndex(r => r.id === 't-journal') + 1
    expect(resolveDrop(compact, slot, 1, false)).toMatchObject({ depth: 1, parentId: 'b-routine', index: 3 })
    expect(resolveDrop(compact, slot, 0, false)).toMatchObject({ depth: 0, parentId: null, divId: 'morning', index: 1 })
  })

  it('a childless block accepts either "into" (depth 1) or "after" (depth 0)', () => {
    const compact = dragTask('t-dinner')
    const slot = compact.findIndex(r => r.id === 'b-gym') + 1
    expect(resolveDrop(compact, slot, 1, false)).toMatchObject({ depth: 1, parentId: 'b-gym', index: 0 })
    expect(resolveDrop(compact, slot, 0, false)).toMatchObject({ depth: 0, divId: 'evening', index: 1 })
  })

  it('a dragged block is pinned to depth 0 and snaps off child-only slots', () => {
    const i = idx('b-gym')
    const compact = buildCompact(rows, i, spanLenAt(rows, i))
    const childSlot = compact.findIndex(r => r.id === 't-spec') + 1 // inside deep-work run
    const t = resolveDrop(compact, childSlot, 1, true)
    expect(t.depth).toBe(0)
    expect(t.parentId).toBeNull()
  })

  it('resolves the division across bands', () => {
    const compact = dragTask('t-email')
    const slot = compact.findIndex(r => r.id === 't-dinner') + 1
    const t = resolveDrop(compact, slot, 0, false)
    expect(t).toMatchObject({ divId: 'evening', depth: 0, index: 2 })
  })
})

describe('applyDrop', () => {
  it('reorders within a division', () => {
    const next = applyDrop(SAMPLE, 't-plan', { divId: 'morning', parentId: null, index: 1 })
    expect(next[0].items.map(i => i.id)).toEqual(['b-routine', 't-plan', 't-email'])
  })

  it('re-parents a task into a block', () => {
    const next = applyDrop(SAMPLE, 't-email', { divId: 'morning', parentId: 'b-routine', index: 0 })
    expect(next[0].items.map(i => i.id)).toEqual(['b-routine', 't-plan'])
    expect(next[0].items[0].children!.map(c => c.id)).toEqual(['t-meds', 't-stretch', 't-journal'].toSpliced(0, 0, 't-email'))
  })

  it('pulls a child out of a block to top level in another division', () => {
    const next = applyDrop(SAMPLE, 't-meds', { divId: 'evening', parentId: null, index: 0 })
    expect(next[0].items[0].children!.map(c => c.id)).toEqual(['t-stretch', 't-journal'])
    expect(next[2].items[0].id).toBe('t-meds')
  })

  it('drops into a childless block, creating its children array', () => {
    const next = applyDrop(SAMPLE, 't-read', { divId: 'evening', parentId: 'b-gym', index: 0 })
    expect(next[2].items.find(i => i.id === 'b-gym')!.children!.map(c => c.id)).toEqual(['t-read'])
  })

  it('moves a block with its subtree intact across divisions', () => {
    const next = applyDrop(SAMPLE, 'b-routine', { divId: 'evening', parentId: null, index: 0 })
    expect(next[0].items.map(i => i.id)).toEqual(['t-email', 't-plan'])
    expect(next[2].items[0].id).toBe('b-routine')
    expect(next[2].items[0].children!.length).toBe(3)
  })

  it('does not mutate its input', () => {
    const before = JSON.stringify(SAMPLE)
    applyDrop(SAMPLE, 't-email', { divId: 'evening', parentId: null, index: 0 })
    expect(JSON.stringify(SAMPLE)).toBe(before)
  })
})

describe('commit layout invariant (flash-free drop)', () => {
  // DragList's post-commit render swaps drag math for idle math (top = index *
  // ROW_H) in the same frame. That is only flicker-free because re-flattening
  // after applyDrop puts the dragged header at exactly `slot` (children right
  // after) and every other row at its compact index shifted by the insertion —
  // i.e. idle layout == the positions the drop springs landed on. Pin that.
  const drops: Array<{ id: string; rawSlot: (compact: ReturnType<typeof buildCompact>) => number; wantDepth: number }> = [
    // task across bands to top level
    { id: 't-email', rawSlot: c => c.findIndex(r => r.id === 't-dinner') + 1, wantDepth: 0 },
    // task into a block (forced first child)
    { id: 't-walk', rawSlot: c => c.findIndex(r => r.id === 'b-routine') + 1, wantDepth: 0 },
    // child outdented at the end of its run
    { id: 't-journal', rawSlot: c => c.findIndex(r => r.id === 't-stretch') + 1, wantDepth: 0 },
    // block with subtree across bands
    { id: 'b-routine', rawSlot: c => c.findIndex(r => r.id === 't-read') + 1, wantDepth: 0 },
  ]

  for (const { id, rawSlot, wantDepth } of drops) {
    it(`lands every row at its idle position after dropping ${id}`, () => {
      const i = idx(id)
      const span = spanLenAt(rows, i)
      const compact = buildCompact(rows, i, span)
      const isParent = rows[i].type === 'block'
      const t = resolveDrop(compact, rawSlot(compact), wantDepth, isParent)
      const newRows = flatten(applyDrop(SAMPLE, id, t))
      expect(newRows.length).toBe(rows.length)
      // dragged header at slot, its subtree contiguous after it
      expect(newRows.findIndex(r => r.id === id)).toBe(t.slot)
      for (let k = 1; k < span; k++) expect(newRows[t.slot + k].id).toBe(rows[i + k].id)
      // every non-dragged row at its compact index + insertion shift
      compact.forEach((r, j) => {
        const expected = j >= t.slot ? j + span : j
        expect(newRows.findIndex(x => x.id === r.id)).toBe(expected)
      })
    })
  }
})

describe('drag round-trip (frame-callback math)', () => {
  it('picking up and dropping in place is a no-op', () => {
    const i = idx('t-email')
    const compact = buildCompact(rows, i, spanLenAt(rows, i))
    const t0 = resolveDrop(compact, i, rows[i].depth, false)
    const next = applyDrop(SAMPLE, 't-email', t0)
    expect(JSON.stringify(next)).toBe(JSON.stringify(SAMPLE))
  })
})
