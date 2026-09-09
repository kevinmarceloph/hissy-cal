import { useCallback, useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as Linking from 'expo-linking'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { todayISO } from 'hissycal-shared'
import { dayToBands, inboxToBands } from './src/bands'
import DragList from './src/drag/DragList'
import type { DropTarget } from './src/drag/logic'
import AddSheet from './src/components/AddSheet'
import ItemSheet from './src/components/ItemSheet'
import SettingsSheet from './src/components/SettingsSheet'
import { writeWidgetSnapshot } from './src/native/widgetSnapshot'
import { buildWidgetSnapshot } from './src/snapshot'
import { useCalendarStore } from './src/store'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return `${WEEKDAYS[date.getDay()]}, ${MONTHS[m - 1]} ${d}`
}

export default function App() {
  const store = useCalendarStore()
  const [inboxMode, setInboxMode] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const { state } = store
  const isToday = state.selectedDate === todayISO()
  const day = state.days[state.selectedDate]

  const bands = useMemo(() => {
    if (inboxMode) return inboxToBands(store.activeInbox)
    return dayToBands(day?.items ?? [], store.divisionsFor(state.selectedDate))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxMode, day, store.activeInbox, state.selectedDate, store.settings])

  const onCommitDrop = useCallback((dragId: string, t: DropTarget) => {
    if (inboxMode) store.applyInboxDrop(dragId, t)
    else store.applyDayDrop(state.selectedDate, dragId, t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxMode, state.selectedDate, store.applyDayDrop, store.applyInboxDrop])

  // hissycal://add → quick-add sheet (the widgets' ＋ button target in M2).
  useEffect(() => {
    const handle = (url: string | null) => {
      if (url && url.includes('add')) setAddOpen(true)
    }
    Linking.getInitialURL().then(handle)
    const sub = Linking.addEventListener('url', e => handle(e.url))
    return () => sub.remove()
  }, [])

  // Keep the (stub) widget snapshot fresh — M2 turns this into the native write.
  useEffect(() => {
    const today = state.days[todayISO()]
    writeWidgetSnapshot(buildWidgetSnapshot(today, store.activeInbox.items.length))
  }, [state, store.activeInbox])

  const inboxCount = store.activeInbox.items.length

  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.fill}>
        <SafeAreaView style={[styles.fill, styles.page]} edges={['top', 'left', 'right']}>
          <View style={styles.header}>
            {inboxMode ? (
              <Text style={styles.title}>{store.activeInbox.name}</Text>
            ) : (
              <View style={styles.dateCluster}>
                <Pressable hitSlop={10} onPress={() => store.shiftDay(-1)}>
                  <Text style={styles.navArrow}>‹</Text>
                </Pressable>
                <Pressable onPress={store.goToday}>
                  <Text style={styles.title}>{formatDate(state.selectedDate)}</Text>
                  {!isToday && <Text style={styles.todayHint}>tap for today</Text>}
                </Pressable>
                <Pressable hitSlop={10} onPress={() => store.shiftDay(1)}>
                  <Text style={styles.navArrow}>›</Text>
                </Pressable>
              </View>
            )}
            <View style={styles.headerRight}>
              <Pressable hitSlop={8} onPress={() => setInboxMode(m => !m)} style={styles.inboxBtn}>
                <Text style={[styles.inboxBtnText, inboxMode && styles.inboxBtnActive]}>
                  {inboxMode ? 'Day' : `Inbox${inboxCount > 0 ? ` ${inboxCount}` : ''}`}
                </Text>
              </Pressable>
              <Pressable hitSlop={8} onPress={() => setSettingsOpen(true)}>
                <Text style={styles.gear}>•••</Text>
              </Pressable>
            </View>
          </View>

          {store.status === 'error' && (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>Sync unavailable — working locally</Text>
              <Pressable onPress={store.refresh}><Text style={styles.noticeAction}>Retry</Text></Pressable>
            </View>
          )}
          {store.conflict && (
            <View style={[styles.notice, styles.conflict]}>
              <Text style={styles.noticeText}>Another device saved changes.</Text>
              <Pressable onPress={() => store.resolveConflict(true)}>
                <Text style={styles.noticeAction}>Load latest</Text>
              </Pressable>
              <Pressable onPress={() => store.resolveConflict(false)}>
                <Text style={styles.noticeAction}>Keep mine</Text>
              </Pressable>
            </View>
          )}

          <DragList
            bands={bands}
            onCommitDrop={onCommitDrop}
            onPressRow={setEditId}
            onToggleState={store.toggleItemState}
            onToggleExpand={store.toggleExpanded}
            emptyHint={inboxMode ? 'Inbox is empty' : 'Nothing scheduled — tap ＋'}
          />

          <Pressable style={styles.fab} onPress={() => setAddOpen(true)}>
            <Text style={styles.fabText}>+</Text>
          </Pressable>

          <ItemSheet id={editId} store={store} onClose={() => setEditId(null)} />
          <AddSheet visible={addOpen} store={store} inboxMode={inboxMode} onClose={() => setAddOpen(false)} />
          <SettingsSheet visible={settingsOpen} store={store} onClose={() => setSettingsOpen(false)} />
        </SafeAreaView>
        <StatusBar style="light" />
      </GestureHandlerRootView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { backgroundColor: '#101014' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  dateCluster: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  navArrow: { color: '#7a9bff', fontSize: 26, fontWeight: '600', marginTop: -3 },
  title: { color: '#f0f0f4', fontSize: 19, fontWeight: '700' },
  todayHint: { color: '#7a9bff', fontSize: 11, textAlign: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  inboxBtn: { minWidth: 40, alignItems: 'center' },
  inboxBtnText: { fontSize: 14, fontWeight: '700', color: '#7a9bff' },
  inboxBtnActive: { color: '#7a9bff' },
  gear: { fontSize: 14, color: '#8a8a94', fontWeight: '700', letterSpacing: 1 },
  notice: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#2a2a1c', paddingHorizontal: 14, paddingVertical: 8,
  },
  conflict: { backgroundColor: '#33222a' },
  noticeText: { color: '#d9d9e0', fontSize: 13, flex: 1 },
  noticeAction: { color: '#7a9bff', fontSize: 13, fontWeight: '700' },
  fab: {
    position: 'absolute', right: 20, bottom: 28,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: '#7a9bff', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  },
  fabText: { color: '#101014', fontSize: 28, fontWeight: '700', marginTop: -2 },
})
