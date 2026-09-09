// W6: the multi-select action bar, docked at the bottom while a selection is active.
// Every action consumes the whole selection (visual order) and exits the mode.
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native'

export default function SelectionBar({ count, inboxMode, onDone, onSchedule, onMove, onDuplicate, onDelete, onClear }: {
  count: number
  inboxMode: boolean
  onDone: () => void
  onSchedule: () => void
  onMove: () => void // day → Inbox, inbox → Today
  onDuplicate: () => void
  onDelete: () => void
  onClear: () => void
}) {
  const confirmDelete = () => {
    Alert.alert(`Delete ${count === 1 ? 'this item' : `${count} items`}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ])
  }
  return (
    <View style={styles.bar}>
      <Text style={styles.count}>{count}</Text>
      <Pressable style={styles.action} onPress={onDone}><Text style={styles.actionText}>✓ Done</Text></Pressable>
      <Pressable style={styles.action} onPress={onSchedule}><Text style={styles.actionText}>Schedule</Text></Pressable>
      <Pressable style={styles.action} onPress={onMove}>
        <Text style={styles.actionText}>{inboxMode ? 'Today' : 'Inbox'}</Text>
      </Pressable>
      <Pressable style={styles.action} onPress={onDuplicate}><Text style={styles.actionText}>Dupe</Text></Pressable>
      <Pressable style={[styles.action, styles.danger]} onPress={confirmDelete}>
        <Text style={[styles.actionText, styles.dangerText]}>Delete</Text>
      </Pressable>
      <Pressable style={styles.action} hitSlop={6} onPress={onClear}><Text style={styles.actionText}>✕</Text></Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 10, right: 10, bottom: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1a1a20',
    borderColor: 'rgba(122,155,255,0.45)',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  },
  count: { color: '#7a9bff', fontSize: 14, fontWeight: '800', minWidth: 16, textAlign: 'center' },
  action: {
    backgroundColor: '#24242c', borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 8,
  },
  actionText: { color: '#d9d9e0', fontSize: 12.5, fontWeight: '600' },
  danger: { backgroundColor: '#3a2226' },
  dangerText: { color: '#ff7a6b' },
})
