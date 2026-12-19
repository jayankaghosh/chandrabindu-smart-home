import SwiftUI

/// Everything that is on, by room, with a Turn off per row (opened from the home "N on" pill).
struct WhatsOnSheet: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    @State private var busy: Set<String> = []
    @State private var errors: [String: String] = [:]
    @State private var confirmAll = false

    var body: some View {
        let groups = WhatsOn.groups(rooms: store.rooms, values: store.values, busy: busy)
        let ready = WhatsOn.actionable(groups).filter { !busy.contains($0.id) }
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("What's on · \(WhatsOn.count(groups))").font(.title3.weight(.semibold)).foregroundStyle(s.title)
                    Spacer()
                    CloseButton { dismiss() }
                }
                .padding(.bottom, 8)

                if groups.isEmpty {
                    Label("Everything is off.", systemImage: "moon.stars").font(.body).foregroundStyle(s.muted)
                        .frame(maxWidth: .infinity).padding(.vertical, 32)
                }
                ForEach(groups) { g in
                    Text(g.room.name.uppercased()).font(.caption.weight(.semibold)).tracking(0.5)
                        .foregroundStyle(s.dark ? Tw.slate500 : Tw.slate400).padding(.top, 6)
                    ForEach(g.rows) { row(for: $0) }
                }
                if ready.count >= 2 {
                    PrimaryButton(title: "Turn all off", icon: "power") { confirmAll = true }.padding(.top, 10)
                }
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(s.dark ? Tw.slate900 : .white)
        .alert("Turn off \(ready.count) things?", isPresented: $confirmAll) {
            Button("Cancel", role: .cancel) {}
            Button("Turn all off", role: .destructive) { ready.forEach(turnOff) }
        }
    }

    private func row(for r: WhatsOn.Row) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(r.fn.name.isEmpty ? r.deviceName : r.fn.name).font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                Text([r.deviceName, r.speed].compactMap { $0 }.joined(separator: " · ")).font(.caption).foregroundStyle(s.muted)
                if let e = errors[r.id] { Text(e).font(.caption).foregroundStyle(s.danger) }
            }
            Spacer()
            if !r.actionable {
                Image(systemName: "lock.fill").foregroundStyle(Tw.slate400)
                    .accessibilityLabel("Locked room, unlock it to switch this off")
            } else if busy.contains(r.id) {
                ProgressView()
            } else {
                Button { turnOff(r) } label: {
                    Label("Turn off", systemImage: "power").font(.subheadline.weight(.medium))
                        .foregroundStyle(s.dark ? Tw.slate100 : Tw.slate700)
                        .padding(.horizontal, 12).padding(.vertical, 6)
                        .background(s.dark ? Color.white.opacity(0.1) : Color.black.opacity(0.05), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(PressableStyle(scale: 0.95))
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(s.dark ? Color.white.opacity(0.06) : Color.black.opacity(0.03), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func turnOff(_ r: WhatsOn.Row) {
        busy.insert(r.id)
        errors[r.id] = nil
        Task {
            errors[r.id] = await store.send(r.deviceId, r.fn.code, r.offValue)
            busy.remove(r.id)
        }
    }
}
