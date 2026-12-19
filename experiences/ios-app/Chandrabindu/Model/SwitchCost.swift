import Foundation

// What each switch draws and costs (lib/switchCost.ts, GET /api/wattage, GET /api/switch-cost).

/// A control's wattage. Keys are "deviceId::code", or "deviceId::code::speed" for a fan speed.
struct WattEstimate: Decodable, Hashable {
    var watts: Double?
    /// "manual" (an admin's figure), "learned", or "learning" (too few readings yet).
    var source: String
    var count: Int
}
struct WattageResponse: Decodable { var estimates: [String: WattEstimate] }

struct SwitchCostReport: Decodable, Hashable {
    struct Line: Decodable, Hashable {
        var deviceId: String; var deviceName: String; var code: String; var name: String
        var onMs: Double; var watts: Double?; var kwh: Double; var cost: Double
        var learning: Bool; var averaged: Bool
    }
    struct RoomCost: Decodable, Hashable, Identifiable {
        var id: String; var name: String; var kwh: Double; var cost: Double; var switches: [Line]
    }
    struct Other: Decodable, Hashable { var kwh: Double; var cost: Double }
    var rate: Double
    var rooms: [RoomCost]
    var switchesKwh: Double
    var switchesCost: Double
    var other: Other?
}

enum SwitchCost {
    /// The mean of a fan's known speed wattages, or nil.
    static func fanAverage(_ est: [String: WattEstimate], _ deviceId: String, _ code: String) -> Double? {
        let prefix = "\(deviceId)::\(code)::"
        let ws = est.filter { $0.key.hasPrefix(prefix) }.compactMap(\.value.watts)
        return ws.isEmpty ? nil : ws.reduce(0, +) / Double(ws.count)
    }

    /// Live: watts of every control on now (fans by their current speed), how many on controls
    /// have no wattage yet, and the rest of the mains reading. The mains plug itself is left out.
    static func usingNow(_ values: [String: [String: JSONValue]], _ est: [String: WattEstimate], mainsId: String, mainsW: Double?)
        -> (watts: Int, unknown: Int, other: Int?) {
        var watts = 0.0, unknown = 0
        for (deviceId, codes) in values where deviceId != mainsId {
            for (code, v) in codes where code != Controls.childLockCode {
                let base = "\(deviceId)::\(code)"
                let key: String
                if v == .bool(true) { key = base }
                else if case .string(let s) = v, s != "0", !s.isEmpty, s.allSatisfy(\.isNumber) { key = "\(base)::\(s)" }
                else { continue }
                if let w = est[key]?.watts ?? (key != base ? fanAverage(est, deviceId, code) : nil) { watts += w } else { unknown += 1 }
            }
        }
        let total = Int(watts.rounded())
        return (total, unknown, mainsW.map { max(0, Int(($0 - Double(total)).rounded())) })
    }

    /// The manual wattage keys a device's edit sheet offers: "code" per switch, "code::speed" per fan speed.
    static func editKeys(_ device: UiDevice) -> [String] {
        device.functions.flatMap { f -> [String] in
            if f.type == "Boolean" && !Controls.isChildLock(f) { return [f.code] }
            if Controls.isFanLevel(f) { return (f.range ?? []).filter { $0 != "0" }.map { "\(f.code)::\($0)" } }
            return []
        }
    }

    static func rupees(_ n: Double) -> String { "₹" + Energy.number(n, digits: n < 10 ? 2 : 0) }

    /// "45m", "2h 5m".
    static func duration(_ ms: Double) -> String {
        let m = Int((ms / 60_000).rounded())
        return m >= 60 ? "\(m / 60)h \(m % 60)m" : "\(m)m"
    }
}
