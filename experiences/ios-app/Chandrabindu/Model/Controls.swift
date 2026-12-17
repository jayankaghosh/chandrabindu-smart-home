import SwiftUI

// Control semantics, mirroring the web app (components/sleek/labels.ts,
// lib/icons.ts, lib/panelLock.ts, lib/onCount.ts) so both clients agree on what "on" means.
enum Controls {
    static let controllable: Set<String> = ["Boolean", "Enum", "Integer"]
    static let childLockCode = "child_lock"

    static func isChildLock(_ fn: DeviceFunction) -> Bool { fn.code == childLockCode }

    /// A control shown as a normal row (the panel lock gets its own button).
    static func isListed(_ fn: DeviceFunction) -> Bool {
        controllable.contains(fn.type) && !isChildLock(fn)
    }

    /// A fan speed control: an Enum whose every option is a number ("0" = off).
    static func isFanLevel(_ fn: DeviceFunction) -> Bool {
        guard fn.type == "Enum", let range = fn.range, !range.isEmpty else { return false }
        return range.allSatisfy { Int($0) != nil }
    }

    /// Counts toward "N on" (same rule as lib/onCount.ts): a switch that is on
    /// or a fan running at any speed, never a protected control or a lock.
    static func countsAsOn(_ fn: DeviceFunction, _ value: JSONValue?) -> Bool {
        guard fn.protected != true, !isChildLock(fn), let value else { return false }
        if fn.type == "Boolean" { return value.bool == true }
        if isFanLevel(fn) { return (value.number ?? 0) > 0 }
        return false
    }

    static func isOn(_ fn: DeviceFunction, _ value: JSONValue?) -> Bool {
        guard let value else { return false }
        switch fn.type {
        case "Boolean": return value.bool == true
        case "Enum": let s = value.string; return s != "0" && !s.isEmpty
        case "Integer": return (value.number ?? 0) > (fn.min ?? 0)
        default: return false
        }
    }

    static let fanLabels = ["0": "Off", "25": "Low", "50": "Med", "75": "High", "100": "Max"]

    static func enumLabel(_ option: String, _ fn: DeviceFunction) -> String {
        if Int(option) != nil { return fanLabels[option] ?? "\(option)\(fn.unit ?? "%")" }
        return option.capitalized
    }

    static func valueLabel(_ fn: DeviceFunction, _ value: JSONValue?) -> String {
        guard let value else { return "-" }
        switch fn.type {
        case "Boolean": return value.bool == true ? "On" : "Off"
        case "Enum": return enumLabel(value.string, fn)
        case "Integer":
            let n = value.number ?? 0
            return n <= (fn.min ?? 0) ? "Off" : "\(Int(n))\(fn.unit ?? "")"
        default: return value.string
        }
    }

    /// Same as controlKind() in lib/icons.ts, so tiles get the web's colour and icon.
    enum Kind { case light, fan, socket, lock, power }

    static func kind(_ fn: DeviceFunction) -> Kind {
        let s = "\(fn.name) \(fn.code)".lowercased()
        if s.range(of: #"\bfan"#, options: .regularExpression) != nil { return .fan }
        if s.range(of: "sock|plug|outlet|power", options: .regularExpression) != nil { return .socket }
        if s.contains("lock") { return .lock }
        if s.range(of: "light|lamp|bulb|strip|chandelier|led|spot|down", options: .regularExpression) != nil { return .light }
        return .power
    }

    /// "Lights" for shortcut group conditions (lib/shortcuts.ts): light-named switches and dimmers.
    static func lightLike(_ fn: DeviceFunction) -> Bool {
        (fn.type == "Boolean" && kind(fn) == .light) || fn.type == "Integer"
    }

    static func symbol(_ fn: DeviceFunction, on: Bool) -> String {
        switch kind(fn) {
        case .light: return on ? "lightbulb.fill" : "lightbulb"
        case .fan: return "fan.fill"
        case .socket: return on ? "powerplug.fill" : "powerplug"
        case .lock: return "lock.fill"
        case .power: return "power"
        }
    }

    /// Same order as the web's roomIcon (components/sleek/SleekRoomList.tsx).
    static func roomSymbol(_ name: String) -> String {
        let s = name.lowercased()
        func has(_ pattern: String) -> Bool { s.range(of: pattern, options: .regularExpression) != nil }
        if has(#"bed|bedroom|\bbr\b|mbr|gbr|fbr"#) { return "bed.double.fill" }
        if has("living|lounge|drawing|hall|sofa") { return "sofa.fill" }
        if has("kitchen") { return "frying.pan.fill" }
        if has("bath|wash|toilet") { return "bathtub.fill" }
        if has("dining") { return "fork.knife" }
        if has("office|study|work") { return "laptopcomputer" }
        if has("garage|parking|car") { return "car.fill" }
        if has("balcony|garden|terrace|lawn|outdoor") { return "tree.fill" }
        if has("pooja|temple|prayer") { return "sparkles" }
        return "door.left.hand.open"
    }
}
