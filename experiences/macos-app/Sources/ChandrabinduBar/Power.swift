import Foundation

/// Power-monitoring plugs and the mains plug (lib/powerReadings.ts, components/sleek/SleekReadings.tsx).
enum Power {
    /// The model type the hub gives read-only readings, so every "controllable" filter skips them.
    static let readingType = "Reading"

    /// Readings shown for a plug. Energy is a per-report increment, not a total, so it's left out.
    static func readings(_ d: UiDevice) -> [DeviceFunction] {
        d.functions.filter { $0.type == readingType && $0.code != "add_ele" }
    }

    static func reading(_ d: UiDevice, _ code: String) -> DeviceFunction? {
        d.functions.first { $0.type == readingType && $0.code == code }
    }

    /// The plug's on/off switch (not its button lock).
    static func switchFn(_ d: UiDevice) -> DeviceFunction? {
        d.functions.first { $0.type == "Boolean" && !Controls.isChildLock($0) }
    }

    /// Only the superadmin (username exactly "admin") may switch the mains plug off; the hub says the same.
    static func canSwitchMains(username: String?) -> Bool { username == "admin" }

    /// Turning the mains plug on is always allowed; off only for the superadmin.
    static func mainsCommandAllowed(on: Bool, username: String?) -> Bool { on || canSwitchMains(username: username) }

    /// The mains plug lives in the panel header only: rooms leave it out, and a room left empty
    /// by that goes too (a room that was empty already stays, like the web).
    static func withoutMains(_ rooms: [Room], _ mainsId: String?) -> [Room] {
        guard let mainsId else { return rooms }
        return rooms.compactMap { r in
            let kept = r.devices.filter { $0.id != mainsId }
            if kept.isEmpty && !r.devices.isEmpty { return nil }
            return Room(id: r.id, name: r.name, devices: kept, locked: r.locked, unlocked: r.unlocked)
        }
    }

    /// "45.6 W", "231 V", "210 mA" / "1.24 A"; "–" when there is no value yet (formatReading).
    static func format(_ fn: DeviceFunction, _ raw: JSONValue?) -> String {
        guard case .number(let n)? = raw, n.isFinite else { return "–" }
        let v = n / pow(10, fn.scale ?? 0)
        let unit = fn.unit ?? (fn.code == "add_ele" ? "kWh" : "")
        if unit == "mA" && v >= 1000 { return String(format: "%.2f A", v / 1000) }
        if unit == "V" { return "\(Int(v.rounded())) V" }
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US")
        f.numberStyle = .decimal
        f.roundingMode = .halfUp
        let digits = v == 0 || v >= 100 ? 0 : 1
        f.minimumFractionDigits = digits
        f.maximumFractionDigits = digits
        return "\(f.string(from: NSNumber(value: v)) ?? "\(v)") \(unit)".trimmingCharacters(in: .whitespaces)
    }
}

/// The mains plug's state: reported unreachable means the grid is out (useMainsState).
struct MainsWatch {
    /// The hub already waits 5 s of silence from the plug; this only rides out a flicker on the live stream.
    var grace: TimeInterval = 0.5

    enum State: Equatable { case grid, off, out, checking }

    /// When the plug stopped answering, nil while it answers (or isn't known yet).
    private(set) var downSince: Date?

    mutating func observe(reachable: Bool?, now: Date) {
        if reachable == false { downSince = downSince ?? now } else { downSince = nil }
    }

    /// `switchOn` false while reachable = the grid is there but the plug isn't passing it on.
    func state(reachable: Bool?, switchOn: Bool?, now: Date) -> State {
        if reachable == true { return switchOn == false ? .off : .grid }
        if let d = downSince, now.timeIntervalSince(d) >= grace { return .out }
        return .checking
    }

    /// When "checking" turns into "out", if the plug is down.
    var outAt: Date? { downSince.map { $0.addingTimeInterval(grace) } }
}

/// Power cut / power back, from the mains states seen on the live stream. The first settled
/// state is the baseline, so starting the app during a cut doesn't announce it as new.
struct PowerAlerts {
    enum Alert: Equatable {
        case cut, restored

        var title: String { self == .cut ? "Power cut" : "Power is back" }

        func body(house: String, since: Date?) -> String {
            switch self {
            case .cut:
                let at = since.map { " since \($0.formatted(date: .omitted, time: .shortened))" } ?? ""
                return "The mains is out at \(house)\(at). The house is running on the inverter."
            case .restored:
                return "The grid supply is back at \(house). The house is off the inverter."
            }
        }
    }

    private var wasOut: Bool?

    mutating func next(_ state: MainsWatch.State) -> Alert? {
        if state == .checking { return nil }
        let out = state == .out
        defer { wasOut = out }
        guard let was = wasOut, was != out else { return nil }
        return out ? .cut : .restored
    }
}
