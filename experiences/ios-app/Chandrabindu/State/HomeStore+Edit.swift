import Foundation

/// Admin Edit Mode writes (SleekRoomDetail, SleekDeviceEditSheet, SleekRoomLockSheet).
/// Each returns the hub's message on failure, nil on success, and reloads the house.
extension HomeStore {
    func renameRoom(_ id: String, to name: String) async -> String? {
        await edit { try await $0.send("/api/rooms/\(id)", method: "PATCH", body: ["name": name.trimmingCharacters(in: .whitespaces)]) }
    }

    func addRoom(_ name: String) async -> String? {
        await edit { try await $0.send("/api/rooms", body: ["name": name.trimmingCharacters(in: .whitespaces)]) }
    }

    /// Only changed control labels are sent (so defaults aren't pinned as overrides); protect is PUT per changed control.
    func saveDevice(_ device: UiDevice, name: String, roomId: String?, labels: [String: String], protected: [String: Bool]) async -> String? {
        await edit { client in
            var changed: [String: String] = [:]
            for f in device.functions { if let l = labels[f.code], l != f.name { changed[f.code] = l } }
            var body: [String: Any] = ["name": name, "controls": changed]
            if let roomId { body["roomId"] = roomId }
            try await client.send("/api/devices/\(device.id)", method: "PATCH", body: body)
            for f in device.functions {
                if let p = protected[f.code], p != (f.protected == true) {
                    try await client.send("/api/devices/\(device.id)/protect", method: "PUT", body: ["code": f.code, "protected": p])
                }
            }
        }
    }

    func setRoomLock(_ id: String, password: String) async -> String? {
        await edit { try await $0.send("/api/rooms/\(id)/lock", method: "PUT", body: ["password": password]) }
    }

    func removeRoomLock(_ id: String) async -> String? {
        await edit { try await $0.send("/api/rooms/\(id)/lock", method: "DELETE") }
    }

    func edit(_ work: (HubClient) async throws -> Void) async -> String? {
        guard let client else { return nil }
        do {
            try await work(client)
            await refresh()
            return nil
        } catch {
            if case .unreachable? = error as? HubError { onLost() }
            if case .unauthorized? = error as? HubError { onUnauthorized() }
            return error.localizedDescription
        }
    }

    /// A settings write: nil on success (house reloaded), else the hub's message.
    func write(_ path: String, method: String = "POST", body: [String: Any]? = nil, timeout: TimeInterval = 25) async -> String? {
        await edit { try await $0.send(path, method: method, body: body, timeout: timeout) }
    }

    /// Route a failed call's transport errors (lost hub, ended session) the shared way.
    func handleTransport(_ error: Error) {
        if case .unreachable? = error as? HubError { onLost() }
        if case .unauthorized? = error as? HubError { onUnauthorized() }
    }

    /// A settings read; failures go through the shared handler and return nil.
    func load<T: Decodable>(_ path: String, timeout: TimeInterval = 15) async -> T? {
        await perform { try await $0.get(path, timeout: timeout) }
    }
}
