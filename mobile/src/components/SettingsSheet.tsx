// Sync settings: API base URL + shared token (same token the web app uses), stored in
// AsyncStorage. Saving re-hydrates from the server.
import { useEffect, useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, TextInput } from 'react-native'
import { isWidgetBridgeAvailable, requestPinWidget } from '../../modules/hissycal-widget/src'
import type { CalendarStore } from '../store'
import Sheet from './Sheet'

export default function SettingsSheet({ visible, store, onClose }: {
  visible: boolean
  store: CalendarStore
  onClose: () => void
}) {
  const [apiUrl, setApiUrl] = useState(store.config.apiUrl)
  const [token, setToken] = useState(store.config.token)

  useEffect(() => {
    if (!visible) return
    setApiUrl(store.config.apiUrl)
    setToken(store.config.token)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible])

  const save = () => {
    store.saveConfig({ apiUrl: apiUrl.trim().replace(/\/$/, ''), token: token.trim() })
    onClose()
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={styles.title}>Sync</Text>
      <TextInput
        style={styles.input} value={apiUrl} onChangeText={setApiUrl}
        placeholder="API URL" placeholderTextColor="#55555f"
        autoCapitalize="none" autoCorrect={false} keyboardType="url"
      />
      <TextInput
        style={styles.input} value={token} onChangeText={setToken}
        placeholder="API token" placeholderTextColor="#55555f"
        autoCapitalize="none" autoCorrect={false} secureTextEntry
      />
      <Text style={styles.hint}>
        Status: {store.status}{store.config.token ? '' : ' (no token — local-only)'}
      </Text>
      <Pressable style={styles.saveBtn} onPress={save}>
        <Text style={styles.saveBtnText}>Save & Sync</Text>
      </Pressable>
      {Platform.OS === 'android' && isWidgetBridgeAvailable && (
        <Pressable style={styles.widgetBtn} onPress={() => requestPinWidget()}>
          <Text style={styles.widgetBtnText}>Add widget to Home Screen</Text>
        </Pressable>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  title: { color: '#f0f0f4', fontSize: 17, fontWeight: '700' },
  input: {
    backgroundColor: '#24242c', borderRadius: 10, padding: 12,
    color: '#f0f0f4', fontSize: 15,
  },
  hint: { color: '#8a8a94', fontSize: 13 },
  saveBtn: {
    backgroundColor: '#7a9bff', borderRadius: 12,
    alignItems: 'center', paddingVertical: 12,
  },
  saveBtnText: { color: '#101014', fontSize: 16, fontWeight: '700' },
  widgetBtn: {
    backgroundColor: '#24242c', borderRadius: 12,
    alignItems: 'center', paddingVertical: 12,
  },
  widgetBtnText: { color: '#d9d9e0', fontSize: 15, fontWeight: '600' },
})
