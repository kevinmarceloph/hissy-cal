// HissyCal on the wrist (M3): today's items as a compact list — tap the ring to
// check off (PATCH via M0's endpoint), ＋ for dictation/scribble quick-add (POST).
// Data arrives from the phone via WCSession application context; the reduced
// feature set is deliberate (see PLAN, watch scope decision point).
import SwiftUI
import WatchKit

@main
struct HissyCalWatchApp: App {
  var body: some Scene {
    WindowGroup {
      ContentView()
    }
  }
}

struct ContentView: View {
  @StateObject private var link = PhoneLink()
  @State private var adding = false
  @State private var draft = ""

  var header: String {
    guard let snapshot = link.snapshot else { return "HissyCal" }
    let remaining = remainingCount(snapshot)
    return remaining > 0 ? "\(remaining) left" : "All clear"
  }

  var body: some View {
    NavigationStack {
      Group {
        if let snapshot = link.snapshot, !snapshot.items.isEmpty {
          List {
            ForEach(snapshot.items) { item in
              ItemRow(item: item) { toggle(item) }
                .listRowBackground(Color.clear)
            }
          }
          .listStyle(.carousel)
        } else if link.config == nil {
          Text("Open HissyCal on your iPhone to sync.")
            .font(.footnote)
            .foregroundStyle(.secondary)
            .multilineTextAlignment(.center)
        } else {
          Text("Nothing scheduled")
            .font(.footnote)
            .foregroundStyle(.secondary)
        }
      }
      .navigationTitle(header)
      .toolbar {
        ToolbarItem(placement: .topBarTrailing) {
          Button {
            adding = true
          } label: {
            Image(systemName: "plus")
          }
        }
      }
      .sheet(isPresented: $adding) {
        AddSheet(draft: $draft) { text in
          adding = false
          quickAdd(text)
        }
      }
    }
  }

  private func toggle(_ item: SnapshotItem) {
    guard var snapshot = link.snapshot else { return }
    if let index = snapshot.items.firstIndex(where: { $0.id == item.id }) {
      snapshot.items[index].done.toggle()
      link.update(snapshot)
    }
    if let config = link.config {
      Task { await API.toggle(item, config: config) }
    }
  }

  private func quickAdd(_ text: String) {
    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty, let config = link.config else { return }
    Task {
      let id = await API.add(text: trimmed, date: link.snapshot?.date, config: config)
      if var snapshot = link.snapshot {
        snapshot.items.append(SnapshotItem(
          id: id ?? UUID().uuidString, text: trimmed, type: "task",
          done: false, depth: 0, startTime: nil, endTime: nil, division: nil
        ))
        link.update(snapshot)
      }
      draft = ""
    }
  }
}

struct ItemRow: View {
  var item: SnapshotItem
  var onToggle: () -> Void

  var body: some View {
    HStack(spacing: 6) {
      if item.depth > 0 {
        Spacer().frame(width: CGFloat(min(item.depth, 2)) * 8)
      }
      if item.type == "block" {
        RoundedRectangle(cornerRadius: 1.5)
          .fill(Color(red: 0.48, green: 0.61, blue: 1.0))
          .frame(width: 3, height: 16)
      } else if item.type == "note" {
        Rectangle().fill(.gray).frame(width: 7, height: 1.5)
      } else {
        Button(action: onToggle) {
          Image(systemName: item.done ? "checkmark.circle.fill" : "circle")
            .foregroundStyle(item.done ? Color(red: 0.06, green: 0.75, blue: 0.51) : .gray)
            .font(.system(size: 16))
        }
        .buttonStyle(.plain)
      }
      VStack(alignment: .leading, spacing: 1) {
        Text(item.text)
          .font(.system(size: 13, weight: item.type == "block" ? .semibold : .regular))
          .strikethrough(item.done)
          .foregroundStyle(item.done ? .secondary : .primary)
          .lineLimit(2)
        let time = compactTime(item.startTime)
        if !time.isEmpty {
          Text(time).font(.system(size: 10)).foregroundStyle(.secondary)
        }
      }
      Spacer(minLength: 0)
    }
  }
}

struct AddSheet: View {
  @Binding var draft: String
  var onSubmit: (String) -> Void

  var body: some View {
    VStack(spacing: 10) {
      // TextField on watchOS opens dictation / scribble / QWERTY input natively.
      TextField("Add item", text: $draft)
      Button("Add") { onSubmit(draft) }
        .buttonStyle(.borderedProminent)
        .disabled(draft.trimmingCharacters(in: .whitespaces).isEmpty)
    }
    .padding()
  }
}
