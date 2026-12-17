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
                Section("Controls") {
                    ForEach(controls) { f in
                        VStack(alignment: .leading, spacing: 8) {
                            TextField(f.code, text: Binding(get: { labels[f.code] ?? "" }, set: { labels[f.code] = $0 }))
                            Toggle(isOn: Binding(get: { protectedMap[f.code] ?? false }, set: { protectedMap[f.code] = $0 })) {
                                Label("Protected", systemImage: "exclamationmark.shield").font(.subheadline)
                            }
                            .tint(Tw.rose500)
                        }
                        .padding(.vertical, 4)
                    }
                }
                if let error { Section { Text(error).foregroundStyle(.red) } }
            }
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

    private func save() {
        busy = true; error = nil
        Task {
            error = await store.saveDevice(device, name: name, roomId: room, labels: labels, protected: protectedMap)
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
