import Foundation

/// One-time schedules (anyone signed in may add or cancel) and switch wattage.
extension HomeStore {
    /// Silent on failure: an older hub without schedules just shows none.
    func refreshSchedules() async {
        guard let client, let r: SchedulesResponse = try? await client.get("/api/schedules") else { return }
        schedules = r.schedules
    }

    func scheduleCount(_ deviceId: String, _ code: String) -> Int {
        schedules.filter { $0.deviceId == deviceId && $0.code == code }.count
    }

    /// Returns the hub's message on failure (423 when the room is locked), nil once saved.
    func createSchedule(deviceId: String, code: String, value: JSONValue, delayMin: Int) async -> String? {
        await scheduleWrite { try await $0.send("/api/schedules", body: ["deviceId": deviceId, "code": code, "value": value.any, "delayMin": delayMin]) }
    }

    func cancelSchedule(_ id: String) async -> String? {
        await scheduleWrite { try await $0.send("/api/schedules/\(id)", method: "DELETE") }
    }

    private func scheduleWrite(_ work: (HubClient) async throws -> Void) async -> String? {
        guard let client else { return nil }
        var message: String?
        do { try await work(client) } catch {
            handleTransport(error)
            message = error.localizedDescription
        }
        await refreshSchedules()
        return message
    }

    /// What each control draws, or nil when the hub can't say (older hubs).
    func wattage() async -> [String: WattEstimate]? {
        guard let client, let r: WattageResponse = try? await client.get("/api/wattage") else { return nil }
        return r.estimates
    }

    /// Admin: save the manual wattages that changed, keyed "code" or "code::speed"; blank clears one.
    func saveWattages(_ deviceId: String, _ changed: [String: String]) async -> String? {
        guard let client else { return nil }
        for (key, raw) in changed.sorted(by: { $0.key < $1.key }) {
            let parts = key.components(separatedBy: "::")
            let text = raw.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
            var body: [String: Any] = ["deviceId": deviceId, "code": parts[0], "watts": text.isEmpty ? NSNull() : (Double(text) ?? -1) as Any]
            if parts.count > 1 { body["level"] = parts[1] }
            do { try await client.send("/api/wattage", method: "PUT", body: body) } catch {
                handleTransport(error)
                return error.localizedDescription
            }
        }
        return nil
    }
}
