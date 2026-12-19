import Foundation

/// A one-time "turn this on or off later" (GET /api/schedules, lib/schedules.ts).
struct Schedule: Decodable, Hashable, Identifiable {
    let id: String
    let deviceId: String
    let code: String
    /// true / false for a switch, a speed like "50" for a fan ("0" = off).
    let value: JSONValue
    /// When it runs, ms since 1970.
    let runAt: Double
    let createdBy: String
    let createdAt: Double
}
struct SchedulesResponse: Decodable { let schedules: [Schedule] }

/// What may be scheduled and how it reads (lib/scheduleRules.ts, components/schedules.ts).
enum Schedules {
    static let delays: [(min: Int, label: String)] = [(15, "15 min"), (30, "30 min"), (60, "1 h"), (120, "2 h"), (240, "4 h")]

    private static func isFanEnum(_ fn: DeviceFunction) -> Bool {
        guard fn.type == "Enum", let r = fn.range else { return false }
        return r.contains("0") && r.count > 1 && r.allSatisfy { !$0.isEmpty && $0.allSatisfy(\.isNumber) }
    }

    /// Switches and fan speeds only; never protected, the lifeline, a panel lock or Bluetooth.
    static func isSchedulable(_ device: UiDevice, _ fn: DeviceFunction) -> Bool {
        if device.bluetooth == true || fn.protected == true || fn.superProtected == true || Controls.isChildLock(fn) { return false }
        return fn.type == "Boolean" || isFanEnum(fn)
    }

    /// The control a tile's "Schedule…" acts on (a dimmer uses its on/off switch), or nil to hide it.
    static func target(_ device: UiDevice, _ fn: DeviceFunction) -> DeviceFunction? {
        guard fn.type == "Integer" else { return isSchedulable(device, fn) ? fn : nil }
        let switches = device.functions.filter { $0.type == "Boolean" && isSchedulable(device, $0) }
        // Pair by channel number (bright_value_2 -> switch_led_2), else the only switch there is.
        if let r = fn.code.range(of: #"_(\d+)$"#, options: .regularExpression) {
            let suffix = String(fn.code[r])
            return switches.first { $0.code.hasSuffix(suffix) }
        }
        return switches.count == 1 ? switches[0] : nil
    }

    /// The choices for "Then": on/off, or each fan speed.
    static func options(_ target: DeviceFunction) -> [(value: JSONValue, label: String)] {
        if target.type == "Boolean" { return [(.bool(true), "Turn on"), (.bool(false), "Turn off")] }
        return (target.range ?? []).map { (.string($0), $0 == "0" ? "Off" : "On · \(Controls.enumLabel($0, target))") }
    }

    static func actionLabel(_ fn: DeviceFunction?, _ value: JSONValue) -> String {
        if let b = value.bool { return b ? "Turn on" : "Turn off" }
        if value.string == "0" { return "Turn off" }
        return "On at \(fn.map { Controls.enumLabel(value.string, $0) } ?? value.string)"
    }

    /// "in 1 h 20 min", "in 2 d 3 h", "any moment".
    static func relTime(_ runAt: Double, now: Date = Date()) -> String {
        let min = Int(((runAt - now.timeIntervalSince1970 * 1000) / 60_000 + 0.5).rounded(.down))
        if min < 1 { return "any moment" }
        let d = min / 1440, h = (min % 1440) / 60, m = min % 60
        let parts = d > 0 ? ["\(d) d", h > 0 ? "\(h) h" : nil] : [h > 0 ? "\(h) h" : nil, m > 0 ? "\(m) min" : nil]
        return "in " + parts.compactMap { $0 }.joined(separator: " ")
    }

    /// Custom hours and minutes as typed; blank or unreadable counts as 0.
    static func customMinutes(hours: String, minutes: String) -> Int {
        (Int(hours.trimmingCharacters(in: .whitespaces)) ?? 0) * 60 + (Int(minutes.trimmingCharacters(in: .whitespaces)) ?? 0)
    }
}
