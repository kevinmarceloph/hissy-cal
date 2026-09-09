// Quick-add sheet: one input with the full prefix pipeline, plus destination chips
// (Anytime / a division / the active Inbox). Defaults to the division whose window
// contains "now". Also the target of the hissycal://add deep link (M2 widgets).
import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { logicalNowMinutes, readDayStartHour, type DivisionConfig } from 'hissycal-shared'
import { ANYTIME_ID, currentDivisionId } from '../bands'
import type { CalendarStore } from '../store'
import Sheet from './Sheet'

export default function AddSheet({ visible, store, inboxMode, onClose }: {
  visible: boolean
  store: CalendarStore
  inboxMode: boolean
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [dest, setDest] = useState<string>(ANYTIME_ID) // division id | ANYTIME_ID | 'inbox'

  const divisions: DivisionConfig[] = useMemo(
    () => store.divisionsFor(store.state.selectedDate),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store.state.selectedDate, store.settings],
  )

  useEffect(() => {
    if (!visible) return
    setText('')
    if (inboxMode) { setDest('inbox'); return }
    const nowDiv = currentDivisionId(divisions, logicalNowMinutes(readDayStartHour()))
    setDest(nowDiv ?? ANYTIME_ID)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const submit = () => {
    if (!text.trim()) { onClose(); return }
    if (dest === 'inbox') store.addItem(text, { inbox: true })
    else store.addItem(text, { date: store.state.selectedDate, division: dest })
    setText('')
    // Stay open for rapid entry; the destination sticks.
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <TextInput
        style={styles.input}
        value={text}
        onChangeText={setText}
        placeholder="Add… (# block · - note · ! priority · 3pm-5pm time)"
        placeholderTextColor="#55555f"
        autoFocus
        onSubmitEditing={submit}
        submitBehavior="submit"
        returnKeyType="done"
      />
      <View style={styles.rowWrap}>
        <Pressable
          style={[styles.chip, dest === ANYTIME_ID && styles.chipActive]}
          onPress={() => setDest(ANYTIME_ID)}
        >
          <Text style={[styles.chipText, dest === ANYTIME_ID && styles.chipTextActive]}>Anytime</Text>
        </Pressable>
        {divisions.map(d => (
          <Pressable
            key={d.id}
            style={[styles.chip, dest === d.id && styles.chipActive]}
            onPress={() => setDest(d.id)}
          >
            <Text style={[styles.chipText, { color: dest === d.id ? '#101014' : d.color }]}>{d.name}</Text>
          </Pressable>
        ))}
        <Pressable
          style={[styles.chip, dest === 'inbox' && styles.chipActive]}
          onPress={() => setDest('inbox')}
        >
          <Text style={[styles.chipText, dest === 'inbox' && styles.chipTextActive]}>Inbox</Text>
        </Pressable>
      </View>
      <Pressable style={styles.addBtn} onPress={submit}>
        <Text style={styles.addBtnText}>Add</Text>
      </Pressable>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: '#24242c', borderRadius: 10, padding: 12,
    color: '#f0f0f4', fontSize: 16,
  },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: '#24242c', borderRadius: 16,
    paddingHorizontal: 12, paddingVertical: 7,
  },
  chipActive: { backgroundColor: '#7a9bff' },
  chipText: { color: '#b9b9c4', fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#101014' },
  addBtn: {
    backgroundColor: '#7a9bff', borderRadius: 12,
    alignItems: 'center', paddingVertical: 12,
  },
  addBtnText: { color: '#101014', fontSize: 16, fontWeight: '700' },
})
