// Shared watch-side model: the compact today-document (same shape as the iOS widget
// and GET /api/today) plus the sync config, persisted in the WATCH-LOCAL App Group so
// the complication extension can render offline.
import Foundation

let watchAppGroup = "group.space.halimuyax.hissycal"

struct SnapshotItem: Codable, Identifiable {
  var id: String
  var text: String
  var type: String
  var done: Bool
  var depth: Int
  var startTime: String?
  var endTime: String?
  var division: String?
}

struct Snapshot: Codable {
  var date: String
  var items: [SnapshotItem]
  var inboxCount: Int
}

struct SyncConfig: Codable {
  var apiUrl: String
  var token: String
}

enum Store {
  static var defaults: UserDefaults? { UserDefaults(suiteName: watchAppGroup) }

  static func readSnapshot() -> Snapshot? {
    guard let raw = defaults?.string(forKey: "snapshot"), let data = raw.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
  }

  static func writeSnapshot(_ snapshot: Snapshot) {
    if let data = try? JSONEncoder().encode(snapshot), let raw = String(data: data, encoding: .utf8) {
      defaults?.set(raw, forKey: "snapshot")
    }
  }

  static func writeSnapshotRaw(_ raw: String) { defaults?.set(raw, forKey: "snapshot") }
  static func writeConfigRaw(_ raw: String) { defaults?.set(raw, forKey: "config") }

  static func readConfig() -> SyncConfig? {
    guard let raw = defaults?.string(forKey: "config"), let data = raw.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(SyncConfig.self, from: data)
  }
}

func compactTime(_ hhmm: String?) -> String {
  guard let hhmm, hhmm.contains(":") else { return "" }
  let parts = hhmm.split(separator: ":")
  guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]) else { return "" }
  let suffix = h % 24 < 12 ? "am" : "pm"
  let displayH = h % 12 == 0 ? 12 : h % 12
  return m == 0 ? "\(displayH)\(suffix)" : "\(displayH):" + String(format: "%02d", m) + suffix
}

func remainingCount(_ snapshot: Snapshot?) -> Int {
  snapshot?.items.filter { !$0.done && $0.type != "note" }.count ?? 0
}
