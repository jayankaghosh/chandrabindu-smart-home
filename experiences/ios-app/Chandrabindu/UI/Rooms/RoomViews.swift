import SwiftUI

/// Rooms grid (SleekRoomList.tsx): rooms with devices, locked ones greyed with a lock.
struct RoomListView: View {
    let store: HomeStore
    let nav: NavStack

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 160), spacing: 14)], spacing: 14) {
            ForEach(store.rooms.filter { !$0.devices.isEmpty }) { room in
                let locked = room.isBlocked
                let on = store.onCount(room: room)
                NavTile(symbol: locked ? "lock.fill" : Controls.roomSymbol(room.name),
                        title: room.name,
                        subtitle: locked ? "Locked" : "\(room.devices.count) device\(room.devices.count == 1 ? "" : "s")",
                        badge: !locked && on > 0 ? "\(on) on" : nil,
                        accent: locked ? [Tw.slate400, Tw.slate500] : [Tw.brand500, Tw.brand400]) {
                    nav.push(.room(room.id))
                }
            }
        }
    }
}

/// Arranges tiles in a grid where Boolean tiles take one column and the rest two.
struct TileGrid<Item: Identifiable, Content: View>: View {
    @Environment(\.horizontalSizeClass) private var sizeClass
    let items: [Item]
    let wide: (Item) -> Bool
    @ViewBuilder let content: (Item) -> Content

    private var columns: Int { sizeClass == .regular ? 4 : 2 }

    var body: some View {
        VStack(spacing: 12) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                HStack(alignment: .top, spacing: 12) {
                    ForEach(row) { item in
                        content(item).frame(maxWidth: .infinity)
                            .layoutPriority(wide(item) ? 2 : 1)
                    }
                    let used = row.reduce(0) { $0 + (wide($1) ? 2 : 1) }
                    ForEach(0..<max(columns - used, 0), id: \.self) { _ in Color.clear.frame(maxWidth: .infinity, maxHeight: 1) }
                }
            }
        }
    }

    /// Fills rows left to right; a wide tile that doesn't fit starts a new row.
    private var rows: [[Item]] {
        var out: [[Item]] = [], row: [Item] = [], used = 0
        for item in items {
            let span = min(wide(item) ? 2 : 1, columns)
            if used + span > columns { out.append(row); row = []; used = 0 }
            row.append(item); used += span
        }
        if !row.isEmpty { out.append(row) }
        return out
    }
}


/// One room's panels and their controls (SleekRoomDetail.tsx).
struct RoomDetailView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let room: Room
    @State private var editing: UiDevice?
    @State private var readingsFor: UiDevice?

    var body: some View {
        if room.isBlocked {
            LockedRoomView(store: store, room: room)
        } else {
            let devices = room.devices.filter { $0.functions.contains { Controls.controllable.contains($0.type) } }
            VStack(alignment: .leading, spacing: 28) {
                if store.canEdit { RoomEditBar(store: store, room: room) }
                if devices.isEmpty {
                    Text("No controllable switches in this room.").foregroundStyle(s.muted)
                        .frame(maxWidth: .infinity).padding(.vertical, 40)
                }
                ForEach(devices) { device in panel(device) }
                TvCards(store: store, roomId: room.id)
            }
            .sheet(item: $editing) { DeviceEditSheet(store: store, device: $0, roomId: room.id) }
            .sheet(item: $readingsFor) { ReadingsSheet(store: store, device: $0) }
        }
    }

    @ViewBuilder private func panel(_ device: UiDevice) -> some View {
        if device.plug == true && device.bluetooth != true {
            PlugCard(store: store, device: device, room: room, onEdit: { editing = device }, onReadings: { readingsFor = device })
        } else {
            board(device)
        }
    }

    private func board(_ device: UiDevice) -> some View {
        let offline = store.offline.contains(device.id)
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                HStack(spacing: 6) {
                    Text(device.name.uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.6).foregroundStyle(s.faint)
                    if offline { Text("· OFFLINE").font(.system(size: 13, weight: .semibold)).foregroundStyle(s.dark ? Tw.amber400 : Tw.amber600) }
                    if store.canEdit {
                        Button { editing = device } label: {
                            Image(systemName: "pencil").font(.system(size: 13, weight: .semibold)).foregroundStyle(s.faint)
                                .frame(width: 28, height: 28).contentShape(Rectangle())
                        }
                        .accessibilityLabel("Edit \(device.name)")
                    }
                }
                Spacer()
                ReadingsChip(store: store, device: device) { readingsFor = device }
                if device.bluetooth != true, let lockFn = device.functions.first(where: Controls.isChildLock) {
                    PanelLockToggle(locked: store.value(device.id, lockFn.code)?.bool == true,
                                    isAdmin: store.isAdmin, disabled: offline) { next in
                        Task { await store.send(device.id, lockFn.code, .bool(next)) }
                    }
                }
            }
            .padding(.horizontal, 4)

            if device.bluetooth == true {
                HStack(spacing: 12) {
                    Image(systemName: "dot.radiowaves.left.and.right").font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(s.dark ? .white : Tw.sky500)
                        .frame(width: 44, height: 44)
                        .background(s.dark ? Color.white.opacity(0.1) : Tw.sky500.opacity(0.15), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Bluetooth device").font(.body.weight(.semibold)).foregroundStyle(s.title)
                        Text("This is a BT device, cannot control from here.").font(.subheadline).foregroundStyle(s.muted)
                    }
                }
                .padding(18).frame(maxWidth: .infinity, alignment: .leading).glass(s, radius: 26)
            } else {
                TileGrid(items: device.functions.filter(Controls.isListed), wide: { $0.type != "Boolean" }) { fn in
                    ControlTile(store: store, fn: fn, device: device, room: room)
                }
            }
        }
    }
}

/// The per-panel physical-button lock (PanelLockToggle.tsx). Admins toggle, others see it.
struct PanelLockToggle: View {
    @Environment(\.sleek) private var s
    let locked: Bool
    let isAdmin: Bool
    var disabled = false
    /// A plug has one button, not a panel of them.
    var single = false
    let onToggle: (Bool) -> Void

    var body: some View {
        let interactive = isAdmin && !disabled
        let what = single ? "Button" : "Buttons"
        Button { if interactive { onToggle(!locked) } } label: {
            Label(locked ? "\(what) locked" : "\(what) unlocked", systemImage: locked ? "lock.fill" : "lock.open")
                .font(.caption.weight(.semibold))
                .foregroundStyle(locked ? (s.dark ? Tw.amber300 : Tw.amber600) : (s.dark ? Tw.slate300 : Tw.slate500))
                .padding(.horizontal, 12).padding(.vertical, 6)
                .background(locked ? Tw.amber500.opacity(0.15) : (s.dark ? Color.white.opacity(0.1) : Tw.slate200.opacity(0.7)), in: Capsule())
                .overlay(Capsule().stroke(locked ? Tw.amber500.opacity(0.3) : Color.black.opacity(0.05), lineWidth: 1))
        }
        .buttonStyle(PressableStyle(scale: interactive ? 0.95 : 1))
        .allowsHitTesting(interactive)
        .accessibilityHint(isAdmin ? (locked ? "Tap to unlock the panel's buttons" : "Tap to lock the panel's buttons")
                                   : "Only an admin can change this")
    }
}

/// Password prompt for a locked room.
struct LockedRoomView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let room: Room
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "lock.fill").font(.system(size: 32, weight: .semibold))
                .foregroundStyle(s.dark ? Tw.slate200 : Tw.slate600)
                .frame(width: 80, height: 80)
                .background(s.dark ? Tw.slate700.opacity(0.7) : .white.opacity(0.7), in: Circle())
                .shadow(color: .black.opacity(0.12), radius: 12, y: 6)
            Text("\(room.name) is locked").font(.title3.weight(.semibold)).foregroundStyle(s.title)
            Text("Enter the room password to control it.").font(.subheadline).foregroundStyle(s.muted)
            SleekField(placeholder: "Room password", text: $password, symbol: "key.fill", secure: true)
                .focused($focused)
                .onSubmit(unlock)
            PrimaryButton(title: "Unlock", icon: "lock.open.fill", busy: busy, enabled: !password.isEmpty, action: unlock)
            if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
        }
        .frame(maxWidth: 380).frame(maxWidth: .infinity).padding(.top, 24)
        .onAppear { focused = true }
    }

    private func unlock() {
        guard !password.isEmpty, !busy else { return }
        busy = true; error = nil
        Task {
            error = await store.unlockRoom(room.id, password: password)
            busy = false
            if error == nil { UINotificationFeedbackGenerator().notificationOccurred(.success) }
        }
    }
}

/// Room pills under the header so you can jump between rooms (SleekRoomSwitcher.tsx).
struct RoomSwitcher: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let activeId: String
    let onSwitch: (String) -> Void

    var body: some View {
        let rooms = store.rooms.filter { !$0.devices.isEmpty }
        if rooms.count >= 2 {
            ScrollViewReader { proxy in
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(rooms) { room in pill(room) }
                    }
                    .padding(.horizontal, 16).padding(.vertical, 12)
                }
                .onAppear { proxy.scrollTo(activeId, anchor: .center) }
                .onChange(of: activeId) { _, id in withAnimation { proxy.scrollTo(id, anchor: .center) } }
            }
            .overlay(alignment: .bottom) { Rectangle().fill(s.glassBorder).frame(height: 1) }
        }
    }

    private func pill(_ room: Room) -> some View {
        let active = room.id == activeId
        let on = room.isBlocked ? 0 : store.onCount(room: room)
        return Button { if !active { onSwitch(room.id) } } label: {
            HStack(spacing: 6) {
                if room.isBlocked {
                    Image(systemName: "lock.fill").font(.system(size: 11)).foregroundStyle(active ? .primary : (s.dark ? Tw.amber400 : Tw.amber600))
                }
                Text(room.name).font(.subheadline.weight(.medium)).lineLimit(1)
            }
            .foregroundStyle(active ? (s.dark ? Tw.slate900 : .white) : (s.dark ? Tw.slate300 : Tw.slate600))
            .padding(.horizontal, 16).padding(.vertical, 8)
            .background(active ? (s.dark ? Color.white : Tw.slate900) : s.chipBg, in: Capsule())
            .overlay(Capsule().stroke(active ? .clear : s.glassBorder, lineWidth: 1))
            .overlay(alignment: .topTrailing) {
                if on > 0 {
                    Text("\(on)").font(.system(size: 10, weight: .bold))
                        .foregroundStyle(s.dark ? Tw.slate900 : .white)
                        .frame(minWidth: 16, minHeight: 16).padding(.horizontal, 3)
                        .background(s.dark ? Color.white : Tw.slate900, in: Capsule())
                        .overlay(Capsule().stroke(s.dark ? Tw.slate900 : .white, lineWidth: 2))
                        .offset(x: 4, y: -6)
                }
            }
        }
        .buttonStyle(PressableStyle(scale: 0.95))
        .id(room.id)
        .accessibilityLabel(on > 0 ? "\(room.name), \(on) on" : room.name)
    }
}
