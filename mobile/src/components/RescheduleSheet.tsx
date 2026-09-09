// W6: standalone reschedule sheet — the target of a right-swipe on a row and of the
// multi-select bar's "Schedule" action. Picks a day (chips) + an optional division.
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { addDaysISO, ANYTIME_ID, todayISO, type DivisionConfig } from 'hissycal-shared'
import Sheet from './Sheet'

export default function RescheduleSheet({ visible, count, divisions, onPick, onClose }: {
  visible: boolean
  count: number
  divisions: DivisionConfig[]
  onPick: (date: string, division?: string) => void
  onClose: () => void
}) {
  const [targetDivision, setTargetDivision] = useState<string | undefined>(undefined)
  useEffect(() => { if (visible) setTargetDivision(undefined) }, [visible])

  const today = todayISO()
  const targets = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDaysISO(today, 1) },
    { label: '+2 days', date: addDaysISO(today, 2) },
    { label: '+1 week', date: addDaysISO(today, 7) },
  ]

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={{ gap: 12 }}>
        <Text style={styles.title}>Re-schedule {count === 1 ? 'item' : `${count} items`}</Text>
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
          {targets.map(t => (
            <Pressable key={t.label} style={styles.action} onPress={() => onPick(t.date, targetDivision)}>
              <Text style={styles.actionText}>{t.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  title: { color: '#f0f0f4', fontSize: 16, fontWeight: '700' },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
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
})
