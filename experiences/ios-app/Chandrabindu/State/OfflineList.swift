import Foundation

/// The "Offline" list behind the home "N offline" pill (and its count).
enum OfflineList {
    struct Group: Identifiable {
        let room: Room
        let devices: [UiDevice]
        var id: String { room.id }
    }

    /// Panels not answering, by room; Bluetooth and locked rooms are left out.
    static func groups(rooms: [Room], offline: Set<String>) -> [Group] {
        rooms.filter { !$0.isBlocked }.compactMap { r in
            let down = r.devices.filter { $0.bluetooth != true && offline.contains($0.id) }
            return down.isEmpty ? nil : Group(room: r, devices: down)
        }
    }

    static func count(_ groups: [Group]) -> Int { groups.reduce(0) { $0 + $1.devices.count } }

    /// "Elevation 1 · Elevation 2"
    static func controls(_ d: UiDevice) -> String {
        d.functions.filter(Controls.isListed).map(\.name).joined(separator: " · ")
    }
}
