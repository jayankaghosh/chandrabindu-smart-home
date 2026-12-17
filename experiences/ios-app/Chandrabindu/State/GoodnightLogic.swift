import Foundation

/// The rules of the Goodnight round (components/sleek/SleekGoodnight.tsx), as pure functions.
enum GoodnightLogic {
    struct LastCheck: Decodable { let checkedAt: Double; let on: [String] }
    struct Change: Decodable { let deviceId: String; let code: String; let value: Bool; let at: Double }
    struct Config: Decodable {
        var order: [String] = []
        var skip: [String] = []
        var lastCheck: LastCheck?
        var changes: [Change] = []
    }

    /// A switch or a fan; never a lock, protected or super-protected control.
    static func inRound(_ fn: DeviceFunction) -> Bool {
        fn.protected != true && fn.superProtected != true && !Controls.isChildLock(fn)
            && (fn.type == "Boolean" || Controls.isFanLevel(fn))
    }

    static func roundDevices(_ room: Room) -> [UiDevice] {
        room.devices.filter { $0.bluetooth != true && $0.functions.contains(where: inRound) }
    }

    /// Rooms in the saved order (new rooms at the end), minus skipped and empty ones.
    static func round(rooms: [Room], order: [String], skip: [String]) -> [Room] {
        let pos = Dictionary(order.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
        return rooms.enumerated()
            .filter { !skip.contains($0.element.id) && !roundDevices($0.element).isEmpty }
            .sorted { (pos[$0.element.id] ?? 1_000_000 + $0.offset) < (pos[$1.element.id] ?? 1_000_000 + $1.offset) }
            .map(\.element)
    }

    struct OnControl: Identifiable { let deviceId: String; let fn: DeviceFunction; let name: String; var id: String { deviceId + ":" + fn.code } }

    static func onIn(_ room: Room, values: [String: [String: JSONValue]]) -> [OnControl] {
        roundDevices(room).flatMap { d in
            d.functions.filter { inRound($0) && Controls.countsAsOn($0, values[d.id]?[$0.code]) }
                .map { OnControl(deviceId: d.id, fn: $0, name: $0.name.isEmpty ? d.name : $0.name) }
        }
    }

    /// Checked once confirmed, every panel answered (or left for tonight) and nothing on.
    static func roomChecked(_ room: Room, values: [String: [String: JSONValue]], confirmed: Bool, unreachable: [String], leftAlone: Bool) -> Bool {
        confirmed && (unreachable.isEmpty || leftAlone) && onIn(room, values: values).isEmpty
    }

    /// Keys ("deviceId:code") of every round control that is on, for the finish POST.
    static func onKeys(rooms: [Room], values: [String: [String: JSONValue]]) -> [String] {
        rooms.flatMap { r in r.devices.flatMap { d in
            d.functions.filter { inRound($0) && Controls.countsAsOn($0, values[d.id]?[$0.code]) }.map { "\(d.id):\($0.code)" }
        } }
    }

    /// "Since you last checked" text.
    static func summary(last: LastCheck?, changes: [Change], rooms: [Room], values: [String: [String: JSONValue]],
                        live: Bool, time: (Double) -> String) -> (lead: String, lines: [String]) {
        guard let last else { return ("Turn the dial to walk through the house, one room at a time.", []) }
        var byKey: [String: (fn: DeviceFunction, room: String, device: String)] = [:]
        var keys: [String] = []
        for r in rooms { for d in r.devices { for f in d.functions where inRound(f) {
            let k = "\(d.id):\(f.code)"
            if byKey[k] == nil { keys.append(k) }
            byKey[k] = (f, r.name, d.name)
        } } }
        func label(_ k: String) -> String { let x = byKey[k]!; return "\(x.fn.name.isEmpty ? x.device : x.fn.name) (\(x.room))" }

        var lines: [String] = []
        var seen = Set<String>()
        if live {
            var lastEvent: [String: Change] = [:]
            var order: [String] = []
            for e in changes where byKey["\(e.deviceId):\(e.code)"] != nil {
                let k = "\(e.deviceId):\(e.code)"
                if lastEvent[k] == nil { order.append(k) }
                lastEvent[k] = e
            }
            for k in order {
                let e = lastEvent[k]!
                seen.insert(k)
                lines.append("\(label(k)) turned \(e.value ? "on" : "off") at \(time(e.at))")
            }
        }
        for k in keys where !seen.contains(k) && !last.on.contains(k) {
            let x = byKey[k]!
            let deviceId = String(k.split(separator: ":").first ?? "")
            if Controls.countsAsOn(x.fn, values[deviceId]?[x.fn.code]) { lines.append("\(label(k)) is on now") }
        }
        let t = time(last.checkedAt)
        if !lines.isEmpty { return ("Since your last check at \(t):", lines) }
        if !live { return ("Everything is the same as at \(t), when you last checked.", []) }
        return (last.on.isEmpty ? "Everything has stayed off since \(t), when you last checked." : "Everything is as you left it at \(t).", [])
    }
}
