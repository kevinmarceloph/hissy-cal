// JS surface of the Android widget bridge. Falls back to no-ops when the native
// module is absent (Expo Go, iOS until M2-iOS, web) so call sites never branch.
import { requireOptionalNativeModule } from 'expo-modules-core'

type NativeModule = {
  writeWidgetSnapshot(json: string): void
  writeWidgetConfig(json: string): void
  requestPinWidget(): boolean
}

const native = requireOptionalNativeModule<NativeModule>('HissycalWidget')

export function writeWidgetSnapshotNative(json: string): void {
  native?.writeWidgetSnapshot(json)
}

// {apiUrl, token} for the widget's own API calls (iOS interactive check-off).
export function writeWidgetConfigNative(json: string): void {
  native?.writeWidgetConfig(json)
}

// Asks the launcher to pin the HissyCal widget (Android 8+). Returns false when
// unsupported (or when running without the native module).
export function requestPinWidget(): boolean {
  return native?.requestPinWidget() ?? false
}

export const isWidgetBridgeAvailable = native !== null
