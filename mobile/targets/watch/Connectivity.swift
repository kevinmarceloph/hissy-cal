// The phone → watch data path: the iOS app pushes {snapshot, config} as WCSession
// application context (latest-state semantics — exactly what a today-document wants).
// Received payloads land in the watch-local App Group (for the complication) and in
// published state (for the UI), then complication timelines reload.
import Foundation
import WatchConnectivity
import WidgetKit

final class PhoneLink: NSObject, WCSessionDelegate, ObservableObject {
  @Published var snapshot: Snapshot? = Store.readSnapshot()
  @Published var config: SyncConfig? = Store.readConfig()

  override init() {
    super.init()
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    session.delegate = self
    session.activate()
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    // The context the phone sent while we weren't running is available right away.
    apply(session.receivedApplicationContext)
  }

  func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) {
    apply(context)
  }

  private func apply(_ context: [String: Any]) {
    DispatchQueue.main.async {
      if let raw = context["snapshot"] as? String {
        Store.writeSnapshotRaw(raw)
        self.snapshot = Store.readSnapshot()
      }
      if let raw = context["config"] as? String {
        Store.writeConfigRaw(raw)
        self.config = Store.readConfig()
      }
      WidgetCenter.shared.reloadAllTimelines()
    }
  }

  // Local mutation + persistence + complication refresh (called after API ops).
  func update(_ snapshot: Snapshot) {
    self.snapshot = snapshot
    Store.writeSnapshot(snapshot)
    WidgetCenter.shared.reloadAllTimelines()
  }
}

// Direct-to-backend calls from the watch (M0's scoped endpoints).
enum API {
  static func toggle(_ item: SnapshotItem, config: SyncConfig) async {
    guard let url = URL(string: "\(config.apiUrl)/api/items/\(item.id)") else { return }
    var request = URLRequest(url: url)
    request.httpMethod = "PATCH"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("Token \(config.token)", forHTTPHeaderField: "Authorization")
    request.httpBody = try? JSONSerialization.data(withJSONObject: ["done": !item.done])
    _ = try? await URLSession.shared.data(for: request)
  }

  // Quick-add into the snapshot's date; returns the server-assigned id.
  static func add(text: String, date: String?, config: SyncConfig) async -> String? {
    guard let url = URL(string: "\(config.apiUrl)/api/items") else { return nil }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("Token \(config.token)", forHTTPHeaderField: "Authorization")
    var body: [String: Any] = ["text": text]
    if let date { body["date"] = date }
    request.httpBody = try? JSONSerialization.data(withJSONObject: body)
    guard let (data, response) = try? await URLSession.shared.data(for: request),
          let http = response as? HTTPURLResponse, http.statusCode == 201,
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
    return json["id"] as? String
  }
}
