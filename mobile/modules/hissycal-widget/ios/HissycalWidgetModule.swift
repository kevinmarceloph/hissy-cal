import ExpoModulesCore
import WidgetKit

// iOS side of the M2 snapshot bridge: the RN app hands over the compact today-document
// (and the sync config the widget needs for interactive check-off), it lands in the
// shared App Group container, and every placed widget re-renders.
let APP_GROUP = "group.space.halimuyax.hissycal"

public class HissycalWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HissycalWidget")

    Function("writeWidgetSnapshot") { (json: String) in
      UserDefaults(suiteName: APP_GROUP)?.set(json, forKey: "snapshot")
      WidgetCenter.shared.reloadAllTimelines()
    }

    // {apiUrl, token} — lets the widget's AppIntent PATCH /api/items/<id> directly.
    Function("writeWidgetConfig") { (json: String) in
      UserDefaults(suiteName: APP_GROUP)?.set(json, forKey: "config")
    }

    // Android-only affordance (launcher pin dialog); iOS users add widgets natively.
    Function("requestPinWidget") { () -> Bool in
      return false
    }
  }
}
