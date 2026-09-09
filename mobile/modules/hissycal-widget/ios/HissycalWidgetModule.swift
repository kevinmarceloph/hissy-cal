import ExpoModulesCore
import WatchConnectivity
import WidgetKit

// iOS side of the M2 snapshot bridge: the RN app hands over the compact today-document
// (and the sync config the widget needs for interactive check-off), it lands in the
// shared App Group container, every placed widget re-renders — and (M3) the same
// payloads are pushed to a paired Apple Watch as WCSession application context.
let APP_GROUP = "group.space.halimuyax.hissycal"

// Latest-state relay to the watch. updateApplicationContext is idempotent and
// coalescing — exactly right for "here is the current today-document".
final class WatchBridge: NSObject, WCSessionDelegate {
  static let shared = WatchBridge()

  private override init() {
    super.init()
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    session.delegate = self
    session.activate()
  }

  func push() {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    guard session.activationState == .activated else { return }
    let defaults = UserDefaults(suiteName: APP_GROUP)
    var context: [String: Any] = [:]
    if let snapshot = defaults?.string(forKey: "snapshot") { context["snapshot"] = snapshot }
    if let config = defaults?.string(forKey: "config") { context["config"] = config }
    guard !context.isEmpty else { return }
    try? session.updateApplicationContext(context)
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    push()
  }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}

public class HissycalWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HissycalWidget")

    Function("writeWidgetSnapshot") { (json: String) in
      UserDefaults(suiteName: APP_GROUP)?.set(json, forKey: "snapshot")
      WidgetCenter.shared.reloadAllTimelines()
      WatchBridge.shared.push()
    }

    // {apiUrl, token} — lets the widget's AppIntent PATCH /api/items/<id> directly.
    Function("writeWidgetConfig") { (json: String) in
      UserDefaults(suiteName: APP_GROUP)?.set(json, forKey: "config")
      WatchBridge.shared.push()
    }

    // Android-only affordance (launcher pin dialog); iOS users add widgets natively.
    Function("requestPinWidget") { () -> Bool in
      return false
    }
  }
}
