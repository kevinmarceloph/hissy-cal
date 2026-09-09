// Watch-face complications (M3): WidgetKit accessory families fed from the
// watch-local App Group snapshot the watch app maintains (via the phone's
// WCSession pushes). Rectangular = next items; circular = remaining-count ring;
// inline = the next item's text. Timeline entries advance at item start times so
// "what's next" moves without any networking in the extension.
import SwiftUI
import WidgetKit

let complicationAppGroup = "group.space.halimuyax.hissycal"

struct CSnapshotItem: Codable, Identifiable {
  var id: String
  var text: String
  var type: String
  var done: Bool
  var depth: Int
  var startTime: String?
  var endTime: String?
  var division: String?
}

struct CSnapshot: Codable {
  var date: String
  var items: [CSnapshotItem]
  var inboxCount: Int
}

func readComplicationSnapshot() -> CSnapshot? {
  guard let raw = UserDefaults(suiteName: complicationAppGroup)?.string(forKey: "snapshot"),
        let data = raw.data(using: .utf8) else { return nil }
  return try? JSONDecoder().decode(CSnapshot.self, from: data)
}

func minutesOf(_ hhmm: String?) -> Int? {
  guard let hhmm else { return nil }
  let parts = hhmm.split(separator: ":")
  guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]) else { return nil }
  return h * 60 + m
}

struct CEntry: TimelineEntry {
  var date: Date
  var snapshot: CSnapshot?
}

// Remaining (not-done, non-note) items; "next" = the first with a start time still
// ahead of `now` today, else the first remaining.
func remainingItems(_ snapshot: CSnapshot?, at date: Date) -> [CSnapshotItem] {
  guard let snapshot else { return [] }
  let calendar = Calendar.current
  let nowMinutes = calendar.component(.hour, from: date) * 60 + calendar.component(.minute, from: date)
  let remaining = snapshot.items.filter { !$0.done && $0.type != "note" }
  let upcoming = remaining.filter { (minutesOf($0.startTime) ?? Int.max) >= nowMinutes }
  return upcoming.isEmpty ? remaining : upcoming
}

struct CProvider: TimelineProvider {
  func placeholder(in context: Context) -> CEntry { CEntry(date: .now, snapshot: readComplicationSnapshot()) }

  func getSnapshot(in context: Context, completion: @escaping (CEntry) -> Void) {
    completion(CEntry(date: .now, snapshot: readComplicationSnapshot()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<CEntry>) -> Void) {
    let snapshot = readComplicationSnapshot()
    var entries = [CEntry(date: .now, snapshot: snapshot)]
    // One entry at each future item start time today, so "next" advances on its own.
    if let snapshot {
      let calendar = Calendar.current
      for item in snapshot.items {
        guard let minutes = minutesOf(item.startTime) else { continue }
        var components = calendar.dateComponents([.year, .month, .day], from: .now)
        components.hour = minutes / 60
        components.minute = minutes % 60
        if let at = calendar.date(from: components), at > .now {
          entries.append(CEntry(date: at, snapshot: snapshot))
        }
      }
    }
    entries.sort { $0.date < $1.date }
    completion(Timeline(entries: entries, policy: .after(.now.addingTimeInterval(60 * 60))))
  }
}

struct ComplicationView: View {
  var entry: CEntry
  @Environment(\.widgetFamily) var family

  var remaining: [CSnapshotItem] { remainingItems(entry.snapshot, at: entry.date) }

  var body: some View {
    switch family {
    case .accessoryCircular:
      ZStack {
        Circle().stroke(.tertiary, lineWidth: 3)
        VStack(spacing: 0) {
          Text("\(remaining.count)").font(.system(size: 18, weight: .bold))
          Text("left").font(.system(size: 9)).foregroundStyle(.secondary)
        }
      }
      .containerBackground(for: .widget) { Color.clear }
      .widgetURL(URL(string: "hissycal://")!)
    case .accessoryInline:
      Text(remaining.first.map { "○ \($0.text)" } ?? "HissyCal · clear")
        .containerBackground(for: .widget) { Color.clear }
    default: // .accessoryRectangular
      VStack(alignment: .leading, spacing: 2) {
        HStack(spacing: 4) {
          Text("HISSYCAL").font(.system(size: 9, weight: .bold)).foregroundStyle(.secondary)
          Spacer()
          Text("\(remaining.count) left").font(.system(size: 9, weight: .semibold))
        }
        ForEach(remaining.prefix(2)) { item in
          HStack(spacing: 3) {
            Text("○").font(.system(size: 10))
            Text(item.text).font(.system(size: 12, weight: .medium)).lineLimit(1)
            Spacer(minLength: 0)
            if let minutes = minutesOf(item.startTime) {
              Text(String(format: "%d:%02d", minutes / 60 == 0 ? 12 : minutes / 60 > 12 ? minutes / 60 - 12 : minutes / 60, minutes % 60))
                .font(.system(size: 10)).foregroundStyle(.secondary)
            }
          }
        }
        if remaining.isEmpty {
          Text("All clear").font(.system(size: 12)).foregroundStyle(.secondary)
        }
      }
      .containerBackground(for: .widget) { Color.clear }
      .widgetURL(URL(string: "hissycal://")!)
    }
  }
}

struct HissyCalComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "HissyCalComplication", provider: CProvider()) { entry in
      ComplicationView(entry: entry)
    }
    .configurationDisplayName("HissyCal")
    .description("Today's next items and remaining count.")
    .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryInline])
  }
}

@main
struct HissyCalComplicationBundle: WidgetBundle {
  var body: some Widget {
    HissyCalComplication()
  }
}
