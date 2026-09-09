import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import DragList from './src/DragList'
import { SAMPLE } from './src/data'

export default function App() {
  const [gen, setGen] = useState(0)
  return (
    <SafeAreaProvider>
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaView style={[styles.fill, styles.page]} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <Text style={styles.title}>HissyCal drag spike</Text>
          <Pressable onPress={() => setGen(g => g + 1)} hitSlop={12}>
            <Text style={styles.reset}>Reset</Text>
          </Pressable>
        </View>
        <DragList key={gen} initial={SAMPLE} />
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
    paddingVertical: 12,
  },
  title: { color: '#f0f0f4', fontSize: 20, fontWeight: '700' },
  reset: { color: '#7a9bff', fontSize: 15, fontWeight: '600' },
})
