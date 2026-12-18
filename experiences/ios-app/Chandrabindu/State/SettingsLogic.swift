import Foundation

/// The value of GET /api/super-protected.
struct LifelineStatus: Decodable {
    struct Value: Decodable { var deviceId: String?; var code: String?; var none: Bool? }
    var configured: Bool
    var value: Value?
}

/// Pure rules behind the Settings panels (components/Settings.tsx and its children).
enum SettingsLogic {
    static func passwordProblem(new: String, confirm: String) -> String? {
        new == confirm ? nil : "New passwords don't match"
    }

    /// Whole seconds left on a pairing code (DevicePairing.tsx countdown).
    static func remaining(expiresAt: Double, now: Date = Date()) -> Int {
        max(0, Int((expiresAt / 1000 - now.timeIntervalSince1970).rounded(.up)))
    }

    static func mmss(_ seconds: Int) -> String { "\(seconds / 60):" + String(format: "%02d", seconds % 60) }

    /// GoodnightSettings.tsx: rooms with devices, in the saved order, new ones at the end.
    static func goodnightRows(rooms: [Room], order: [String]) -> [Room] {
        let pos = Dictionary(order.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
        return rooms.enumerated().filter { !$0.element.devices.isEmpty }
            .sorted { (pos[$0.element.id] ?? 1_000_000 + $0.offset) < (pos[$1.element.id] ?? 1_000_000 + $1.offset) }
            .map(\.element)
    }

    /// PUT /api/location body: both blank clears; nil when the numbers aren't a valid place.
    static func locationBody(lat: String, lng: String) -> [String: Any]? {
        let la = lat.trimmingCharacters(in: .whitespaces), ln = lng.trimmingCharacters(in: .whitespaces)
        if la.isEmpty && ln.isEmpty { return ["clear": true] }
        guard let a = Double(la), let b = Double(ln), (-90...90).contains(a), (-180...180).contains(b) else { return nil }
        return ["lat": a, "lng": b]
    }

    /// Plugs that can be the mains: anything reporting power readings (MainsSettings.tsx).
    static func mainsOptions(_ rooms: [Room]) -> [(deviceId: String, label: String)] {
        rooms.flatMap { room in room.devices.filter(Power.hasReadings).map { (deviceId: $0.id, label: "\(room.name) · \($0.name)") } }
    }

    /// The "Current:" line of MainsSettings.tsx.
    static func mainsLabel(_ mains: MainsRef?, options: [(deviceId: String, label: String)]) -> String {
        guard let mains else { return "None" }
        return options.first { $0.deviceId == mains.deviceId }?.label ?? "A device that is no longer in the catalog"
    }

    /// The "Current:" line of SuperProtectedSettings.tsx.
    static func lifelineLabel(_ s: LifelineStatus, options: [HomeStore.LifelineOption]) -> String {
        guard s.configured, let v = s.value else { return "Not set yet" }
        if v.none == true { return "Main switch is not a smart switch" }
        return options.first { $0.deviceId == v.deviceId && $0.code == v.code }?.label ?? "A switch that is no longer in the catalog"
    }
}

/// GET/PUT /api/insights/config. Hubs older than local-model support send only hasKey/enabled/available/model.
struct AiStatus: Decodable {
    struct Local: Decodable { var baseUrl: String; var model: String }
    var provider: String?
    var hasKey: Bool
    var configured: Bool?
    var enabled: Bool
    var available: Bool
    var model: String
    var openrouterModel: String?
    var local: Local?

    var activeProvider: String { provider ?? "openrouter" }
    var isConfigured: Bool { configured ?? hasKey }
    var supportsLocal: Bool { provider != nil }
}
