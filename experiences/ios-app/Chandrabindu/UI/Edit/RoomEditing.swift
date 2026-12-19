import SwiftUI

/// Edit Mode bar at the top of a room: rename inline, open the lock sheet (SleekRoomDetail.tsx).
struct RoomEditBar: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let room: Room
    @State private var renaming = false
    @State private var name = ""
    @State private var busy = false
    @State private var error: String?
    @State private var lockOpen = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if renaming {
                HStack(spacing: 8) {
                    SleekField(placeholder: "Room name", text: $name)
                        .submitLabel(.done).onSubmit(save)
                    IconButton(symbol: busy ? "hourglass" : "checkmark", label: "Save room name", action: save)
                        .disabled(busy || name.trimmingCharacters(in: .whitespaces).isEmpty)
                    IconButton(symbol: "xmark", label: "Cancel") { renaming = false; error = nil }
                }
            } else {
                HStack(spacing: 8) {
                    GhostButton(title: "Rename room", icon: "pencil") { name = room.name; renaming = true }
                    GhostButton(title: room.locked == true ? "Manage lock" : "Lock room",
                                icon: room.locked == true ? "lock.fill" : "lock.open") { lockOpen = true }
                }
            }
            if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
        }
        .sheet(isPresented: $lockOpen) { RoomLockSheet(store: store, room: room) }
    }

    private func save() {
        busy = true; error = nil
        Task {
            error = await store.renameRoom(room.id, to: name)
            busy = false
            if error == nil { renaming = false }
        }
    }
}

/// Set, change or remove a room's password lock (SleekRoomLockSheet.tsx).
struct RoomLockSheet: View {
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    let room: Room
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?
    @State private var confirmRemove = false

    private var locked: Bool { room.locked == true }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    SecureField(locked ? "New password (min 4 chars)" : "Password (min 4 chars)", text: $password)
                        .textContentType(.newPassword)
                } footer: {
                    Text(locked ? "Change the password, or remove the lock so anyone can use this room."
                                : "Anyone opening \(room.name) will need this password. Admins are let in once on this device after setting it.")
                }
                if let error { Section { Text(error).foregroundStyle(.red) } }
                Section {
                    Button(locked ? "Update password" : "Lock room") { run { await store.setRoomLock(room.id, password: password) } }
                        .disabled(busy || password.count < 4)
                    if locked {
                        Button("Remove lock", role: .destructive) { confirmRemove = true }.disabled(busy)
                    }
                }
            }
            .navigationTitle(locked ? "Manage lock" : "Lock room")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .confirmationDialog("Remove the lock on \(room.name)?", isPresented: $confirmRemove, titleVisibility: .visible) {
                Button("Remove lock", role: .destructive) { run { await store.removeRoomLock(room.id) } }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func run(_ work: @escaping () async -> String?) {
        busy = true; error = nil
        Task {
            error = await work()
            busy = false
            if error == nil { dismiss() }
        }
    }
}

/// Rename a device, move it, relabel and protect its controls (SleekDeviceEditSheet.tsx).
struct DeviceEditSheet: View {
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    let device: UiDevice
    let roomId: String
    @State private var name: String
    @State private var room: String
    @State private var labels: [String: String]
    @State private var protectedMap: [String: Bool]
    @State private var busy = false
    @State private var error: String?
    @State private var newRoomOpen = false
    @State private var newRoomName = ""
    /// Manual wattage per "code" or "code::speed", as typed; nil until the estimates load.
    @State private var estimates: [String: WattEstimate]?
    @State private var watts: [String: String] = [:]
    @State private var initialWatts: [String: String] = [:]

    init(store: HomeStore, device: UiDevice, roomId: String) {
        self.store = store; self.device = device; self.roomId = roomId
        let controls = device.functions.filter { Controls.controllable.contains($0.type) }
        _name = State(initialValue: device.name)
        _room = State(initialValue: device.roomId ?? roomId)
        _labels = State(initialValue: Dictionary(uniqueKeysWithValues: controls.map { ($0.code, $0.name) }))
        _protectedMap = State(initialValue: Dictionary(uniqueKeysWithValues: controls.map { ($0.code, $0.protected == true) }))
    }

    private var controls: [DeviceFunction] { device.functions.filter { Controls.controllable.contains($0.type) } }

    var body: some View {
        NavigationStack {
            Form {
                Section("Device name") { TextField("Device name", text: $name) }
                Section("Room") {
                    Picker("Room", selection: $room) {
                        ForEach(store.rooms) { Text($0.name).tag($0.id) }
                    }
                    Button("Add a room…") { newRoomName = ""; newRoomOpen = true }
                }
                Section {
                    ForEach(controls) { f in
                        VStack(alignment: .leading, spacing: 8) {
                            TextField(f.code, text: Binding(get: { labels[f.code] ?? "" }, set: { labels[f.code] = $0 }))
                            Toggle(isOn: Binding(get: { protectedMap[f.code] ?? false }, set: { protectedMap[f.code] = $0 })) {
                                Label("Protected", systemImage: "exclamationmark.shield").font(.subheadline)
                            }
                            .tint(Tw.rose500)
                            wattFields(f)
                        }
                        .padding(.vertical, 4)
                    }
                } header: {
                    Text("Controls")
                } footer: {
                    if estimates != nil && !SwitchCost.editKeys(device).isEmpty {
                        Text("Leave a wattage blank to use what the hub learns from the mains plug (shown faded).")
                    }
                }
                if let error { Section { Text(error).foregroundStyle(.red) } }
            }
            .task { await loadWatts() }
            .navigationTitle("Edit device")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else {
                        Button("Save", action: save).disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                }
            }
            .alert("New room", isPresented: $newRoomOpen) {
                TextField("Room name", text: $newRoomName)
                Button("Cancel", role: .cancel) {}
                Button("Add") { addRoom() }
            }
        }
    }

    /// A switch gets one field, a fan one per speed; the learned figure is the placeholder.
    @ViewBuilder private func wattFields(_ f: DeviceFunction) -> some View {
        let keys = SwitchCost.editKeys(device).filter { $0 == f.code || $0.hasPrefix("\(f.code)::") }
        if estimates != nil, !keys.isEmpty {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 104), spacing: 8, alignment: .leading)], alignment: .leading, spacing: 8) {
                Label("Wattage", systemImage: "bolt").font(.subheadline).foregroundStyle(.secondary)
                ForEach(keys, id: \.self) { k in
                    let level = k.components(separatedBy: "::").dropFirst().first
                    let learned = estimates?["\(device.id)::\(k)"]
                    HStack(spacing: 3) {
                        if let level { Text(level).font(.caption).foregroundStyle(.secondary) }
                        TextField(learned?.source != "manual" ? learned?.watts.map { "\(Int($0.rounded()))" } ?? "auto" : "auto",
                                  text: Binding(get: { watts[k] ?? "" }, set: { watts[k] = $0 }))
                            .keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                            .frame(width: 60).textFieldStyle(.roundedBorder)
                            .accessibilityLabel("\(labels[f.code] ?? f.name)\(level.map { " speed \($0)" } ?? "") wattage")
                        Text("W").font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    private func loadWatts() async {
        guard estimates == nil, let est = await store.wattage() else { return }
        var seed: [String: String] = [:]
        for k in SwitchCost.editKeys(device) {
            let e = est["\(device.id)::\(k)"]
            seed[k] = e?.source == "manual" ? e?.watts.map { $0 == $0.rounded() ? String(Int($0)) : String($0) } ?? "" : ""
        }
        initialWatts = seed
        watts = seed
        estimates = est
    }

    private func save() {
        busy = true; error = nil
        Task {
            let changed = watts.filter { $0.value.trimmingCharacters(in: .whitespaces) != (initialWatts[$0.key] ?? "") }
            error = await store.saveDevice(device, name: name, roomId: room, labels: labels, protected: protectedMap)
            if error == nil, !changed.isEmpty { error = await store.saveWattages(device.id, changed) }
            busy = false
            if error == nil { dismiss() }
        }
    }

    private func addRoom() {
        let wanted = newRoomName.trimmingCharacters(in: .whitespaces)
        guard !wanted.isEmpty else { return }
        Task {
            if let e = await store.addRoom(wanted) { error = e; return }
            // A new room has no devices yet, so it only shows in the picker; select it.
            if let created = store.rooms.last(where: { $0.name == wanted }) { room = created.id }
        }
    }
}
