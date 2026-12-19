import SwiftUI

/// Every panel that isn't answering, by room (opened from the home "N offline" pill).
struct OfflineSheet: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    @State private var checking: Set<String> = []
    @State private var stillDown: Set<String> = []

    var body: some View {
        let groups = OfflineList.groups(rooms: store.rooms, offline: store.offline)
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Offline · \(OfflineList.count(groups))").font(.title3.weight(.semibold)).foregroundStyle(s.title)
                    Spacer()
                    CloseButton { dismiss() }
                }
                .padding(.bottom, 8)

                if groups.isEmpty {
                    Label("Everything is answering.", systemImage: "wifi").font(.body).foregroundStyle(s.muted)
                        .frame(maxWidth: .infinity).padding(.vertical, 32)
                }
                ForEach(groups) { g in
                    Text(g.room.name.uppercased()).font(.caption.weight(.semibold)).tracking(0.5)
                        .foregroundStyle(s.dark ? Tw.slate500 : Tw.slate400).padding(.top, 6)
                    ForEach(g.devices) { row(for: $0) }
                }
                Text("Offline usually means the panel lost power or Wi-Fi. They come back on their own once it's restored.")
                    .font(.footnote).foregroundStyle(s.muted).padding(.top, 10)
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(s.dark ? Tw.slate900 : .white)
    }

    private func row(for d: UiDevice) -> some View {
        HStack(spacing: 12) {
            Image(systemName: "wifi.slash").foregroundStyle(Tw.amber500)
            VStack(alignment: .leading, spacing: 2) {
                Text(d.name).font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                let controls = OfflineList.controls(d)
                if !controls.isEmpty { Text(controls).font(.caption).foregroundStyle(s.muted) }
                if stillDown.contains(d.id) { Text("Still not answering.").font(.caption).foregroundStyle(s.danger) }
            }
            Spacer()
            if checking.contains(d.id) {
                ProgressView()
            } else {
                Button { check(d) } label: {
                    Label("Check again", systemImage: "arrow.clockwise").font(.subheadline.weight(.medium))
                        .foregroundStyle(s.dark ? Tw.slate100 : Tw.slate700)
                        .padding(.horizontal, 12).padding(.vertical, 6)
                        .background(s.dark ? Color.white.opacity(0.1) : Color.black.opacity(0.05), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(PressableStyle(scale: 0.95))
                .accessibilityLabel("Check \(d.name) again")
            }
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(s.dark ? Color.white.opacity(0.06) : Color.black.opacity(0.03), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func check(_ d: UiDevice) {
        checking.insert(d.id)
        stillDown.remove(d.id)
        Task {
            if !(await store.fetchFresh(d.id)) { stillDown.insert(d.id) }
            checking.remove(d.id)
        }
    }
}
