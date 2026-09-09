import { describe, expect, it } from 'vitest'
import type { CalendarItem } from 'hissycal-shared'
import { ANYTIME_ID, bandsToDayItems, currentDivisionId, dayToBands } from '../bands'
import { parseItemInput } from '../parse'
import {
  applyBandsDrop, buildCompact, flattenBands, resolveDrop, spanLenAt,
  type Band,
} from './logic'

const item = (id: string, over: Partial<CalendarItem> = {}): CalendarItem => ({
  id, type: 'task', text: id, children: [], state: 'todo', priority: 0, expanded: true, ...over,
})

const DIVISIONS = [
  { id: 'morning', name: 'Morning', color: '#059669', startMinutes: 360, endMinutes: 720 },
  { id: 'evening', name: 'Evening', color: '#7c3aed', startMinutes: 1080, endMinutes: 1440 },
]

const dayItems: CalendarItem[] = [
  item('b1', { type: 'block', division: 'morning', children: [item('c1'), item('c2')] }),
  item('t1', { division: 'morning' }),
  item('t2', { division: 'evening' }),
  item('loose1'), // no division → Anytime
  item('deep', { division: 'evening', children: [item('d1', { children: [item('d2')] })] }),
]

const bands = dayToBands(dayItems, DIVISIONS)
const rows = flattenBands(bands)
const idx = (id: string) => rows.findIndex(r => r.id === id)

describe('dayToBands / flattenBands', () => {
  it('puts Anytime first, then divisions in order; unknown division → Anytime', () => {
    expect(bands.map(b => b.id)).toEqual([ANYTIME_ID, 'morning', 'evening'])
    expect(bands[0].items.map(i => i.id)).toEqual(['loose1'])
    expect(bands[1].items.map(i => i.id)).toEqual(['b1', 't1'])
    expect(bands[2].items.map(i => i.id)).toEqual(['t2', 'deep'])
  })

  it('emits nested rows with depth and path', () => {
    expect(rows[idx('c1')]).toMatchObject({ depth: 1, parentId: 'b1', bandId: 'morning' })
    expect(rows[idx('d2')]).toMatchObject({ depth: 2, path: ['deep', 'd1'] })
  })

  it('collapse prunes descendant rows but spans stay visible-only', () => {
    const collapsed = dayToBands(
      [item('p', { division: 'morning', expanded: false, children: [item('x')] })], DIVISIONS)
    const r = flattenBands(collapsed)
    expect(r.some(row => row.id === 'x')).toBe(false)
    expect(r.find(row => row.id === 'p')!.collapsed).toBe(true)
    expect(spanLenAt(r, r.findIndex(row => row.id === 'p'))).toBe(1)
  })
})

describe('spanLenAt', () => {
  it('covers the whole visible subtree', () => {
    expect(spanLenAt(rows, idx('b1'))).toBe(3)
    expect(spanLenAt(rows, idx('deep'))).toBe(3) // deep + d1 + d2
    expect(spanLenAt(rows, idx('d1'))).toBe(2)
    expect(spanLenAt(rows, idx('t1'))).toBe(1)
  })
})

const compactFor = (id: string) => {
  const i = idx(id)
  return buildCompact(rows, i, spanLenAt(rows, i))
}

describe('resolveDrop', () => {
  it('after a division header only depth 0', () => {
    const compact = compactFor('t1')
    const slot = compact.findIndex(r => r.id === 'evening') + 1
    expect(resolveDrop(compact, slot, 1, false)).toMatchObject({ depth: 0, bandId: 'evening', index: 0 })
  })

  it('between a parent and its children: forced first child', () => {
    const compact = compactFor('t1')
    const slot = compact.findIndex(r => r.id === 'b1') + 1
    expect(resolveDrop(compact, slot, 0, false)).toMatchObject({ depth: 1, parentId: 'b1', index: 0 })
  })

  it('depth is capped at 1: a slot inside a deep run snaps away', () => {
    const compact = compactFor('t1')
    const slot = compact.findIndex(r => r.id === 'd1') + 1 // between d1 and d2 → would force depth 2
    const t = resolveDrop(compact, slot, 1, false)
    expect(t.depth).toBeLessThanOrEqual(1)
  })

  it('end of a child run: drag x picks stay-child vs outdent', () => {
    const compact = compactFor('t1')
    const slot = compact.findIndex(r => r.id === 'c2') + 1
    expect(resolveDrop(compact, slot, 1, false)).toMatchObject({ depth: 1, parentId: 'b1', index: 2 })
    // outdent lands after b1's whole subtree → sibling index 1 (right after the block)
    expect(resolveDrop(compact, slot, 0, false)).toMatchObject({ depth: 0, bandId: 'morning', index: 1 })
  })

  it('blocks are pinned to depth 0 and snap off child-only slots', () => {
    const i = idx('b1')
    const compact = buildCompact(rows, i, spanLenAt(rows, i))
    const childSlot = compact.findIndex(r => r.id === 'd1') + 1
    const t = resolveDrop(compact, childSlot, 1, true)
    expect(t.depth).toBe(0)
    expect(t.parentId).toBeNull()
  })

  it('no "into" offered on a collapsed parent', () => {
    const collapsedBands = dayToBands([
      item('p', { division: 'morning', expanded: false, children: [item('x')] }),
      item('q', { division: 'morning' }),
    ], DIVISIONS)
    const r = flattenBands(collapsedBands)
    const qi = r.findIndex(row => row.id === 'q')
    const compact = buildCompact(r, qi, 1)
    const slot = compact.findIndex(row => row.id === 'p') + 1
    expect(resolveDrop(compact, slot, 1, false).depth).toBe(0)
  })
})

describe('applyBandsDrop + bandsToDayItems', () => {
  it('cross-band drop stamps the dragged item division; others untouched', () => {
    const compact = compactFor('t1')
    const slot = compact.findIndex(r => r.id === 't2') + 1
    const t = resolveDrop(compact, slot, 0, false)
    const items = bandsToDayItems(applyBandsDrop(bands, 't1', t), 't1')
    const moved = items.find(i => i.id === 't1')!
    expect(moved.division).toBe('evening')
    expect(items.find(i => i.id === 'loose1')!.division).toBeUndefined()
  })

  it('drop into Anytime clears division', () => {
    const compact = compactFor('t2')
    const slot = compact.findIndex(r => r.id === 'loose1') + 1
    const t = resolveDrop(compact, slot, 0, false)
    expect(t.bandId).toBe(ANYTIME_ID)
    const items = bandsToDayItems(applyBandsDrop(bands, 't2', t), 't2')
    expect(items.find(i => i.id === 't2')!.division).toBeUndefined()
  })

  it('re-parenting keeps subtree intact and skips division stamping', () => {
    const compact = compactFor('deep')
    const slot = compact.findIndex(r => r.id === 'b1') + 1
    const t = resolveDrop(compact, slot, 1, false)
    expect(t).toMatchObject({ depth: 1, parentId: 'b1' })
    const next = applyBandsDrop(bands, 'deep', t)
    const b1 = next.find(b => b.id === 'morning')!.items.find(i => i.id === 'b1')!
    expect(b1.children[0].id).toBe('deep')
    expect(b1.children[0].children[0].children[0].id).toBe('d2')
  })

  it('commit layout invariant: idle positions equal sprung landing positions', () => {
    const drops: Array<{ id: string; slotOf: (c: ReturnType<typeof compactFor>) => number; wantDepth: number; pin: boolean }> = [
      { id: 't1', slotOf: c => c.findIndex(r => r.id === 't2') + 1, wantDepth: 0, pin: false },
      { id: 'loose1', slotOf: c => c.findIndex(r => r.id === 'b1') + 1, wantDepth: 1, pin: false },
      { id: 'b1', slotOf: c => c.findIndex(r => r.id === 'deep') + 1, wantDepth: 0, pin: true },
      { id: 'd1', slotOf: c => c.findIndex(r => r.id === 'loose1') + 1, wantDepth: 0, pin: false },
    ]
    for (const { id, slotOf, wantDepth, pin } of drops) {
      const i = idx(id)
      const span = spanLenAt(rows, i)
      const compact = buildCompact(rows, i, span)
      const t = resolveDrop(compact, slotOf(compact), wantDepth, pin)
      const items = bandsToDayItems(applyBandsDrop(bands, id, t), t.parentId ? null : id)
      const newRows = flattenBands(dayToBands(items, DIVISIONS))
      expect(newRows.length).toBe(rows.length)
      expect(newRows.findIndex(r => r.id === id)).toBe(t.slot)
      for (let k = 1; k < span; k++) expect(newRows[t.slot + k].id).toBe(rows[i + k].id)
      compact.forEach((r, j) => {
        const expected = j >= t.slot ? j + span : j
        expect(newRows.findIndex(x => x.id === r.id)).toBe(expected)
      })
    }
  })
})

describe('parseItemInput', () => {
  it('parses type, priority, and time in either order', () => {
    expect(parseItemInput('# 3pm-5pm Deep work')).toMatchObject({
      type: 'block', startTime: '15:00', endTime: '17:00', text: 'Deep work',
    })
    expect(parseItemInput('!! 9am Standup')).toMatchObject({ priority: 2, startTime: '09:00', text: 'Standup' })
    expect(parseItemInput('9am !! Standup')).toMatchObject({ priority: 2, startTime: '09:00', text: 'Standup' })
    expect(parseItemInput('[x] shipped it')).toMatchObject({ state: 'done', type: 'task', text: 'shipped it' })
    expect(parseItemInput('- just a note')).toMatchObject({ type: 'note', text: 'just a note' })
  })

  it('leaves fields null when no prefix present (edits keep existing values)', () => {
    expect(parseItemInput('plain text')).toMatchObject({
      type: null, state: null, priority: null, text: 'plain text',
    })
  })
})

describe('buildWidgetSnapshot', () => {
  it('flattens with depth, maps done/cancelled, and carries times/division', async () => {
    const { buildWidgetSnapshot } = await import('../snapshot')
    const snap = buildWidgetSnapshot({ items: [
      item('b', { type: 'block', division: 'morning', startTime: '09:00', children: [
        item('c', { state: 'done' }),
        item('x', { state: 'cancelled', children: [item('g')] }),
      ] }),
    ] }, 2)
    expect(snap.items.map(i => [i.id, i.depth, i.done])).toEqual([
      ['b', 0, false], ['c', 1, true], ['x', 1, true], ['g', 2, false],
    ])
    expect(snap.items[0]).toMatchObject({ startTime: '09:00', division: 'morning', type: 'block' })
    expect(snap.inboxCount).toBe(2)
    expect(snap.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('currentDivisionId', () => {
  it('picks the division whose window contains now', () => {
    expect(currentDivisionId(DIVISIONS, 400)).toBe('morning')
    expect(currentDivisionId(DIVISIONS, 1200)).toBe('evening')
    expect(currentDivisionId(DIVISIONS, 900)).toBeNull()
  })
})
