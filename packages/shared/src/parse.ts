// Quick-add / edit input pipeline over the shared prefix parsers: `# - * [x] [.] [ ]`
// set the type/state, `!`/`!!`/`!!!`/`0!` the priority, and a leading time (`3pm`,
// `3pm-5pm`, `- 5pm`) the start/end times. Priority and time may appear in either order.
import { extractPriorityPrefix, extractTimePrefixFromInput, stripPrefix } from './utils'
import type { ItemState, ItemType, Priority } from './types'

export interface ParsedInput {
  text: string
  type: ItemType | null // null: no type prefix present (edit keeps the existing type)
  state: ItemState | null
  priority: Priority | null
  startTime?: string
  endTime?: string
}

export function parseItemInput(raw: string): ParsedInput {
  let text = raw.trim()
  let type: ItemType | null = null
  let state: ItemState | null = null
  let priority: Priority | null = null
  let startTime: string | undefined
  let endTime: string | undefined

  const t = stripPrefix(text)
  if (t.newType) { type = t.newType; text = t.stripped }
  if (t.markDone) state = 'done'
  if (t.markDoing) state = 'doing'
  if (t.markUndone) state = 'todo'

  for (let i = 0; i < 2; i++) {
    const p = extractPriorityPrefix(text)
    if (p && priority === null) { priority = p.priority; text = p.rest; continue }
    const tm = extractTimePrefixFromInput(text)
    if (tm && startTime === undefined && endTime === undefined) {
      startTime = tm.startTime
      endTime = tm.endTime
      text = tm.rest
    }
  }

  return { text, type, state, priority, startTime, endTime }
}
