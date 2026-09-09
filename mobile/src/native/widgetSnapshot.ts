// M2 snapshot bridge. Android: the local Expo module (modules/hissycal-widget) writes
// the compact today-document to SharedPreferences and refreshes every placed widget.
// iOS: still a no-op until M2-iOS (App Group container + WidgetCenter reload).
import { writeWidgetSnapshotNative } from '../../modules/hissycal-widget/src'
import type { WidgetSnapshot } from '../snapshot'

export function writeWidgetSnapshot(snapshot: WidgetSnapshot): void {
  writeWidgetSnapshotNative(JSON.stringify(snapshot))
}
