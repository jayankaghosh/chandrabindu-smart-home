import SwiftUI

/// GET /api/usage shapes and formatting (components/sleek/SleekUsage.tsx).
enum Usage {
    struct Control: Decodable, Hashable { let code: String; let name: String; let protected: Bool; let onMs: Double; let offMs: Double; let toggles: Int; let hasData: Bool }
    struct Device: Decodable, Hashable { let id: String; let name: String; let controls: [Control] }
    struct RoomUsage: Decodable, Hashable, Identifiable { let id: String; let name: String; let devices: [Device] }
    struct Response: Decodable { let rooms: [RoomUsage] }

    static let ranges: [(key: String, label: String, seconds: TimeInterval)] = [
        ("1h", "1 hour", 3600), ("3h", "3 hours", 3 * 3600), ("12h", "12 hours", 12 * 3600),
        ("1d", "1 day", 86400), ("3d", "3 days", 3 * 86400), ("7d", "7 days", 7 * 86400),
    ]

    static func duration(_ ms: Double) -> String {
        let s = Int((ms / 1000).rounded())
        let h = s / 3600, m = (s % 3600) / 60
        if h > 0 { return "\(h)h \(m)m" }
        if m > 0 { return "\(m)m" }
        return "\(s)s"
    }
}

struct UsageView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    var reloads = 0
    @State private var range = "1d"
    @State private var customFrom = Date().addingTimeInterval(-86400)
    @State private var customTo = Date()
    @State private var rooms: [Usage.RoomUsage]?
    @State private var loading = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Usage.ranges, id: \.key) { r in chip(r.label, key: r.key) }
                    chip("Custom", key: "custom")
                }
            }
            if range == "custom" {
                VStack(spacing: 8) {
                    DatePicker("From", selection: $customFrom, in: ...customTo)
                    DatePicker("To", selection: $customTo, in: customFrom...Date())
                    PrimaryButton(title: "Apply", icon: "checkmark") { Task { await load() } }
                }
                .padding(14).glass(s, radius: 20)
            }
            if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
            if loading {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 50)
            } else if let rooms, !rooms.isEmpty {
                ForEach(rooms) { room in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(room.name.uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.6).foregroundStyle(s.faint).padding(.horizontal, 4)
                        ForEach(room.devices, id: \.id) { d in
                            ForEach(d.controls, id: \.code) { c in row(d, c) }
                        }
                    }
                }
            } else if rooms != nil {
                Text("No usage data for this range yet. History records going forward once the gateway is running.")
                    .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity).padding(.vertical, 40)
            }
        }
        .task(id: range) { if range != "custom" { await load() } }
        .onChange(of: reloads) { Task { await load() } }
    }

    private func chip(_ label: String, key: String) -> some View {
        let active = range == key
        return Button { range = key } label: {
            Text(label).font(.subheadline.weight(.medium))
                .foregroundStyle(active ? (s.dark ? Tw.slate900 : .white) : (s.dark ? Tw.slate300 : Tw.slate600))
                .padding(.horizontal, 14).padding(.vertical, 7)
                .background(active ? (s.dark ? Color.white : Tw.slate900) : s.chipBg, in: Capsule())
                .overlay(Capsule().stroke(active ? .clear : s.glassBorder))
        }
        .buttonStyle(PressableStyle(scale: 0.95))
    }

    private func row(_ d: Usage.Device, _ c: Usage.Control) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 4) {
                Text("\(d.name) · \(c.name)").font(.subheadline.weight(.semibold)).foregroundStyle(s.title).lineLimit(2)
                if c.protected { Text("[P]").font(.caption).foregroundStyle(Tw.amber500) }
            }
            HStack(spacing: 12) {
                Text(c.hasData ? "\(c.toggles) toggle\(c.toggles == 1 ? "" : "s")" : "no activity recorded").font(.caption).foregroundStyle(s.muted)
                Spacer()
                Label(Usage.duration(c.onMs), systemImage: "power").font(.subheadline.weight(.medium))
                    .foregroundStyle(s.dark ? Tw.emerald400 : Tw.emerald600)
                Text("off \(Usage.duration(c.offMs))").font(.subheadline).foregroundStyle(s.faint)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 12).glass(s, radius: 16)
    }

    private func load() async {
        loading = true; error = nil
        let to = range == "custom" ? customTo : Date()
        let from = range == "custom" ? customFrom : to.addingTimeInterval(-(Usage.ranges.first { $0.key == range }?.seconds ?? 86400))
        let path = "/api/usage?from=\(Int(from.timeIntervalSince1970 * 1000))&to=\(Int(to.timeIntervalSince1970 * 1000))"
        guard let client = store.client else { loading = false; return }
        do {
            let r: Usage.Response = try await client.get(path, timeout: 30)
            rooms = r.rooms
        } catch {
            store.handle(error)
            self.error = error.localizedDescription
        }
        loading = false
    }
}
