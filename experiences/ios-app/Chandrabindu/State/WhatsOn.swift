import Foundation

/// The "What's on" list behind the home "N on" pill: the controls that make up the count.
enum WhatsOn {
    struct Row: Identifiable, Equatable {
        let deviceId: String
        let deviceName: String
        let fn: DeviceFunction
        let speed: String?
        /// False in a password-locked room this session hasn't unlocked.
        let actionable: Bool
        var id: String { deviceId + ":" + fn.code }
        var offValue: JSONValue { fn.type == "Boolean" ? .bool(false) : .string("0") }
    }

    struct Group: Identifiable {
        let room: Room
        let rows: [Row]
        var id: String { room.id }
    }

    /// `busy` keeps a row listed while its turn-off is in flight, so its spinner and error stay visible.
    static func groups(rooms: [Room], values: [String: [String: JSONValue]], busy: Set<String> = []) -> [Group] {
        rooms.compactMap { room in
            let rows = room.devices.filter { $0.bluetooth != true }.flatMap { d in
                d.functions.compactMap { fn -> Row? in
                    let v = values[d.id]?[fn.code]
                    let id = d.id + ":" + fn.code
                    guard fn.superProtected != true, Controls.countsAsOn(fn, v) || busy.contains(id) else { return nil }
                    return Row(deviceId: d.id, deviceName: d.name, fn: fn,
                               speed: Controls.isFanLevel(fn) ? v.map { Controls.enumLabel($0.string, fn) } : nil,
                               actionable: !room.isBlocked)
                }
            }
            return rows.isEmpty ? nil : Group(room: room, rows: rows)
        }
    }

    static func count(_ groups: [Group]) -> Int { groups.reduce(0) { $0 + $1.rows.count } }

    static func actionable(_ groups: [Group]) -> [Row] { groups.flatMap(\.rows).filter(\.actionable) }
}
