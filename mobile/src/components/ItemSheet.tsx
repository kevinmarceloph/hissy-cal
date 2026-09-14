// Edit sheet for one item: text (prefix pipeline applies on save), times, state,
// priority, reschedule (day + division), move to inbox, delete.
import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import {
  addDaysISO, findItemById, formatTimeCompact, minutesToTime, parseTimeString, todayISO,
  type CalendarItem, type DivisionConfig, type ItemState, type Priority,
  ANYTIME_ID,
} from 'hissycal-shared'
import type { CalendarStore } from '../store'
import Sheet from './Sheet'

const STATES: { value: ItemState; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'doing', label: 'Doing' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
]
const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 0, label: '–' }, { value: 1, label: '!' }, { value: 2, label: '!!' }, { value: 3, label: '!!!' },
]

function findItem(store: CalendarStore, id: string): CalendarItem | null {
  for (const day of Object.values(store.state.days)) {
    const f = findItemById(day.items, id)
    if (f) return f
  }
  for (const ib of store.state.inboxes) {
    const f = findItemById(ib.items, id)
    if (f) return f
  }
  return null
}

export default function ItemSheet({ id, store, onClose, onSwitch }: {
  id: string | null
  store: CalendarStore
  onClose: () => void
  onSwitch: (id: string) => void
}) {
  const item = id ? findItem(store, id) : null
  const [text, setText] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [rescheduling, setRescheduling] = useState(false)
  const [targetDivision, setTargetDivision] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (!item) return
    setText(item.text)
    setStart(item.startTime ? formatTimeCompact(item.startTime) : '')
    setEnd(item.endTime ? formatTimeCompact(item.endTime) : '')
    setRescheduling(false)
    setTargetDivision(undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  const divisions: DivisionConfig[] = useMemo(
    () => store.divisionsFor(store.state.selectedDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.state.selectedDate, store.settings],
  )

  if (!id || !item) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>

  const commitText = () => {
    if (text !== item.text) store.updateItemText(id, text)
  }

  // Return key in the (multiline) text field — the newline never stays in the text:
  // at the very start it inserts a blank sibling above (this item, children included,
  // intact); mid-text it splits (suffix + children move down to the new sibling); at
  // the end it opens a fresh blank sibling below. The sheet switches to the new item.
  const onChangeText = (t: string) => {
    const nl = t.indexOf('\n')
    if (nl === -1) { setText(t); return }
    const before = t.slice(0, nl).trim()
    const after = t.slice(nl + 1).replace(/\n/g, ' ').trim()
    if (nl === 0 && after !== '') {
      if (after !== item.text) store.updateItemText(id, after)
      onSwitch(store.createItemAdjacent(id, 'before'))
    } else if (after !== '') {
      onSwitch(store.splitItem(id, before, after))
    } else {
      if (before !== item.text) store.updateItemText(id, before)
      onSwitch(store.createItemAdjacent(id, 'after'))
    }
  }

  // Empty input clears the time; unparseable input leaves the stored value unchanged.
  const commitTimes = () => {
    const s = parseTimeString(start)
    const e = parseTimeString(end)
    const startVal = start.trim() === '' ? null : s !== null ? minutesToTime(s) : (item.startTime ?? null)
    const endVal = end.trim() === '' ? null : e !== null ? minutesToTime(e) : (item.endTime ?? null)
    store.setItemTimes(id, startVal, endVal)
  }

  const saveAndClose = () => {
    // A never-filled blank item (the Return-at-end flow can leave one) is dropped on
    // close — the mobile mirror of the web's blur-deletes-empty rule.
    if (text.trim() === '' && item.text === '' && item.children.length === 0 && !item.startTime) {
      store.deleteItem(id)
      onClose()
      return
    }
    commitText()
    commitTimes()
    onClose()
  }

  const today = todayISO()
  const rescheduleTargets = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDaysISO(today, 1) },
    { label: '+2 days', date: addDaysISO(today, 2) },
    { label: '+1 week', date: addDaysISO(today, 7) },
  ]

  return (
    <Sheet visible onClose={saveAndClose}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 12 }}>
        <TextInput
          style={styles.textInput}
          value={text}
          onChangeText={onChangeText}
          onBlur={commitText}
          placeholder="Item text (# block · - note · ! priority · 3pm time)"
          placeholderTextColor="#55555f"
          multiline
        />

        <View style={styles.rowWrap}>
          <TextInput
            style={styles.timeInput} value={start} onChangeText={setStart} onBlur={commitTimes}
            placeholder="start (3pm)" placeholderTextColor="#55555f" autoCapitalize="none"
          />
          <TextInput
            style={styles.timeInput} value={end} onChangeText={setEnd} onBlur={commitTimes}
            placeholder="end (5pm)" placeholderTextColor="#55555f" autoCapitalize="none"
          />
        </View>

        <View style={styles.rowWrap}>
          {STATES.map(s => (
            <Pressable
              key={s.value}
              style={[styles.chip, item.state === s.value && styles.chipActive]}
              onPress={() => store.setItemState(id, s.value)}
            >
              <Text style={[styles.chipText, item.state === s.value && styles.chipTextActive]}>{s.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.rowWrap}>
          <Text style={styles.label}>Priority</Text>
          {PRIORITIES.map(p => (
            <Pressable
              key={p.value}
              style={[styles.chip, item.priority === p.value && styles.chipActive]}
              onPress={() => store.setItemPriority(id, p.value)}
            >
              <Text style={[styles.chipText, item.priority === p.value && styles.chipTextActive]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>

        {!rescheduling ? (
          <View style={styles.rowWrap}>
            <Pressable style={styles.action} onPress={() => setRescheduling(true)}>
              <Text style={styles.actionText}>Re-schedule…</Text>
            </Pressable>
            <Pressable style={styles.action} onPress={() => { commitText(); store.moveToInbox(id); onClose() }}>
              <Text style={styles.actionText}>Move to Inbox</Text>
            </Pressable>
            <Pressable style={[styles.action, styles.danger]} onPress={() => { store.deleteItem(id); onClose() }}>
              <Text style={[styles.actionText, styles.dangerText]}>Delete</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <View style={styles.rowWrap}>
              <Text style={styles.label}>Division</Text>
              <Pressable
                style={[styles.chip, targetDivision === ANYTIME_ID && styles.chipActive]}
                onPress={() => setTargetDivision(targetDivision === ANYTIME_ID ? undefined : ANYTIME_ID)}
              >
                <Text style={[styles.chipText, targetDivision === ANYTIME_ID && styles.chipTextActive]}>Anytime</Text>
              </Pressable>
              {divisions.map(d => (
                <Pressable
                  key={d.id}
                  style={[styles.chip, targetDivision === d.id && styles.chipActive]}
                  onPress={() => setTargetDivision(targetDivision === d.id ? undefined : d.id)}
                >
                  <Text style={[styles.chipText, { color: targetDivision === d.id ? '#101014' : d.color }]}>{d.name}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.rowWrap}>
              {rescheduleTargets.map(t => (
                <Pressable
                  key={t.label}
                  style={styles.action}
                  onPress={() => { commitText(); store.moveToDate(id, t.date, targetDivision); onClose() }}
                >
                  <Text style={styles.actionText}>{t.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        <Pressable style={styles.doneBtn} onPress={saveAndClose}>
          <Text style={styles.doneBtnText}>Done</Text>
        </Pressable>
      </ScrollView>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  textInput: {
    backgroundColor: '#24242c', borderRadius: 10, padding: 12,
    color: '#f0f0f4', fontSize: 16, minHeight: 48,
  },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  timeInput: {
    backgroundColor: '#24242c', borderRadius: 10, padding: 10,
    color: '#f0f0f4', fontSize: 15, flex: 1,
  },
  label: { color: '#8a8a94', fontSize: 13, marginRight: 4 },
  chip: {
    backgroundColor: '#24242c', borderRadius: 16,
    paddingHorizontal: 12, paddingVertical: 7,
  },
  chipActive: { backgroundColor: '#7a9bff' },
  chipText: { color: '#b9b9c4', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#101014' },
  action: {
    backgroundColor: '#24242c', borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 10,
  },
  actionText: { color: '#d9d9e0', fontSize: 14, fontWeight: '600' },
  danger: { backgroundColor: '#3a2226' },
  dangerText: { color: '#ff7a6b' },
  doneBtn: {
    backgroundColor: '#7a9bff', borderRadius: 12,
    alignItems: 'center', paddingVertical: 12, marginTop: 4,
  },
  doneBtnText: { color: '#101014', fontSize: 16, fontWeight: '700' },
})
