// HissyCal home-screen widget (M2-iOS): renders the compact today-document the app
// snapshots into the App Group on every state change. Interactive check-off (iOS 17
// AppIntent) PATCHes /api/items/<id> using the synced config and flips the local
// snapshot immediately; the ＋ header button deep-links into the quick-add sheet.
import AppIntents
import SwiftUI
import WidgetKit

let appGroup = "group.space.halimuyax.hissycal"

// MARK: - Snapshot model (matches mobile/src/snapshot.ts and GET /api/today rows)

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

func readSnapshot() -> Snapshot? {
  guard let raw = UserDefaults(suiteName: appGroup)?.string(forKey: "snapshot"),
        let data = raw.data(using: .utf8) else { return nil }
  return try? JSONDecoder().decode(Snapshot.self, from: data)
}

func writeSnapshot(_ snapshot: Snapshot) {
  if let data = try? JSONEncoder().encode(snapshot),
     let raw = String(data: data, encoding: .utf8) {
    UserDefaults(suiteName: appGroup)?.set(raw, forKey: "snapshot")
  }
}

func readConfig() -> SyncConfig? {
  guard let raw = UserDefaults(suiteName: appGroup)?.string(forKey: "config"),
        let data = raw.data(using: .utf8) else { return nil }
  return try? JSONDecoder().decode(SyncConfig.self, from: data)
}

func compactTime(_ hhmm: String?) -> String {
  guard let hhmm, hhmm.contains(":") else { return "" }
  let parts = hhmm.split(separator: ":")
  guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]) else { return "" }
  let suffix = h % 24 < 12 ? "am" : "pm"
  let displayH = h % 12 == 0 ? 12 : h % 12
  return m == 0 ? "\(displayH)\(suffix)" : "\(displayH):" + String(format: "%02d", m) + suffix
}

func timeLabel(_ item: SnapshotItem) -> String {
  let start = compactTime(item.startTime)
  let end = compactTime(item.endTime)
  if !start.isEmpty && !end.isEmpty { return "\(start)–\(end)" }
  if !start.isEmpty { return start }
  if !end.isEmpty { return "–\(end)" }
  return ""
}

// MARK: - Check-off intent (interactive widget, iOS 17)

struct ToggleItemIntent: AppIntent {
  static var title: LocalizedStringResource = "Toggle item"
  static var description = IntentDescription("Mark a HissyCal item done / not done.")

  @Parameter(title: "Item id")
  var itemId: String

  init() {}
  init(itemId: String) { self.itemId = itemId }

  func perform() async throws -> some IntentResult {
    // Flip locally first so the widget reflects the tap instantly…
    var newDone = true
    if var snapshot = readSnapshot(),
       let index = snapshot.items.firstIndex(where: { $0.id == itemId }) {
      newDone = !snapshot.items[index].done
      snapshot.items[index].done = newDone
      writeSnapshot(snapshot)
    }
    // …then best-effort PATCH; the app's normal sync reconciles either way.
    if let config = readConfig(), !config.token.isEmpty,
       let url = URL(string: "\(config.apiUrl)/api/items/\(itemId)") {
      var request = URLRequest(url: url)
      request.httpMethod = "PATCH"
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.setValue("Token \(config.token)", forHTTPHeaderField: "Authorization")
      request.httpBody = try? JSONSerialization.data(withJSONObject: ["done": newDone])
      _ = try? await URLSession.shared.data(for: request)
    }
    WidgetCenter.shared.reloadAllTimelines()
    return .result()
  }
}

// MARK: - Timeline

struct Entry: TimelineEntry {
  var date: Date
  var snapshot: Snapshot?
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry {
    Entry(date: .now, snapshot: readSnapshot())
  }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(Entry(date: .now, snapshot: readSnapshot()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    let timeline = Timeline(
      entries: [Entry(date: .now, snapshot: readSnapshot())],
      policy: .after(.now.addingTimeInterval(30 * 60))
    )
    completion(timeline)
  }
}

// MARK: - Views

struct WidgetView: View {
  var entry: Entry
  @Environment(\.widgetFamily) var family

  var maxItems: Int { family == .systemLarge ? 9 : 3 }

  var header: String {
    guard let snapshot = entry.snapshot else { return "HissyCal" }
    let formatter = DateFormatter()
    formatter.dateFormat = "yyyy-MM-dd"
    var pretty = snapshot.date
    if let date = formatter.date(from: snapshot.date) {
      let out = DateFormatter()
      out.dateFormat = "EEE, MMM d"
      pretty = out.string(from: date)
    }
    let remaining = snapshot.items.filter { !$0.done && $0.type != "note" }.count
    return remaining > 0 ? "\(pretty) · \(remaining) left" : pretty
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack {
        Text(header)
          .font(.system(size: 14, weight: .bold))
          .foregroundStyle(Color(red: 0.94, green: 0.94, blue: 0.96))
        Spacer()
        Link(destination: URL(string: "hissycal://add")!) {
          Image(systemName: "plus")
            .font(.system(size: 13, weight: .bold))
            .foregroundStyle(Color(red: 0.06, green: 0.06, blue: 0.08))
            .frame(width: 24, height: 24)
            .background(Color(red: 0.48, green: 0.61, blue: 1.0), in: Circle())
        }
      }
      if let snapshot = entry.snapshot, !snapshot.items.isEmpty {
        ForEach(snapshot.items.prefix(maxItems)) { item in
          ItemRowView(item: item)
        }
      } else {
        Spacer()
        Text("Nothing scheduled")
          .font(.system(size: 12))
          .foregroundStyle(Color(red: 0.33, green: 0.33, blue: 0.37))
          .frame(maxWidth: .infinity, alignment: .center)
      }
      Spacer(minLength: 0)
    }
  }
}

struct ItemRowView: View {
  var item: SnapshotItem

  var body: some View {
    HStack(spacing: 7) {
      if item.depth > 0 {
        Spacer().frame(width: CGFloat(min(item.depth, 3)) * 12)
      }
      if item.type == "block" {
        RoundedRectangle(cornerRadius: 1.5)
          .fill(Color(red: 0.48, green: 0.61, blue: 1.0))
          .frame(width: 3, height: 14)
      } else if item.type == "note" {
        Rectangle()
          .fill(Color(red: 0.42, green: 0.42, blue: 0.46))
          .frame(width: 8, height: 1.5)
      } else {
        Button(intent: ToggleItemIntent(itemId: item.id)) {
          ZStack {
            Circle()
              .strokeBorder(
                item.done ? Color(red: 0.06, green: 0.75, blue: 0.51) : Color(red: 0.42, green: 0.42, blue: 0.46),
                lineWidth: 1.5
              )
              .background(item.done ? Circle().fill(Color(red: 0.06, green: 0.75, blue: 0.51)) : nil)
              .frame(width: 15, height: 15)
            if item.done {
              Image(systemName: "checkmark")
                .font(.system(size: 8, weight: .black))
                .foregroundStyle(Color(red: 0.06, green: 0.06, blue: 0.08))
            }
          }
        }
        .buttonStyle(.plain)
      }
      Text(item.text)
        .font(.system(size: 12.5, weight: item.type == "block" ? .semibold : .regular))
        .foregroundStyle(
          item.done
            ? Color(red: 0.42, green: 0.42, blue: 0.46)
            : Color(red: 0.85, green: 0.85, blue: 0.88)
        )
        .strikethrough(item.done)
        .lineLimit(1)
      Spacer(minLength: 4)
      let label = timeLabel(item)
      if !label.isEmpty {
        Text(label)
          .font(.system(size: 10, weight: .medium))
          .foregroundStyle(Color(red: 0.54, green: 0.54, blue: 0.58))
      }
    }
  }
}

struct HissyCalWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HissyCalWidget", provider: Provider()) { entry in
      WidgetView(entry: entry)
        .widgetURL(URL(string: "hissycal://")!)
        .containerBackground(Color(red: 0.063, green: 0.063, blue: 0.078), for: .widget)
    }
    .configurationDisplayName("HissyCal")
    .description("Today's items, with quick add and check-off.")
    .supportedFamilies([.systemMedium, .systemLarge])
  }
}

@main
struct HissyCalWidgetBundle: WidgetBundle {
  var body: some Widget {
    HissyCalWidget()
  }
}
