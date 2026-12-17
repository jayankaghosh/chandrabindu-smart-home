import Foundation

// Routines, automations, shortcuts and switch groups, as lib/types.ts defines them.
// Encoding must round-trip what the web app writes, so the hub accepts edits.

struct RoutineAction: Codable, Hashable {
    var deviceId: String
    var code: String
    var value: JSONValue
    var delayMs: Int?

    var body: [String: Any] {
        var b: [String: Any] = ["deviceId": deviceId, "code": code, "value": value.any]
        if let delayMs { b["delayMs"] = delayMs }
        return b
    }
}

struct Routine: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var actions: [RoutineAction]
}

/// A routine action with display labels resolved by the hub (GET /api/routines).
struct EnrichedRoutineAction: Codable, Hashable {
    var deviceId: String
    var code: String
    var value: JSONValue
    var delayMs: Int?
    var roomName: String?
    var deviceName: String?
    var controlName: String?
    var type: String?
    var valueLabel: String?

    var plain: RoutineAction { RoutineAction(deviceId: deviceId, code: code, value: value, delayMs: delayMs) }
}

struct EnrichedRoutine: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var actions: [EnrichedRoutineAction]
}
struct RoutinesResponse: Decodable { let routines: [EnrichedRoutine] }

struct DeviceCondition: Codable, Hashable {
    var deviceId: String
    var code: String
    var value: JSONValue
}

private enum Keys: String, CodingKey {
    case type, deviceId, code, value, time, event, offsetMin, routineId, scope, kind, state, from, to
}

/// IF/WHEN of an automation. A condition with no `type` is a device guard (legacy rules).
enum AutomationCondition: Codable, Hashable {
    case device(DeviceCondition)
    case time(String)
    case sun(event: String, offsetMin: Int?)

    var isTrigger: Bool { if case .device = self { return false }; return true }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        switch try c.decodeIfPresent(String.self, forKey: .type) {
        case "time": self = .time(try c.decode(String.self, forKey: .time))
        case "sun": self = .sun(event: try c.decode(String.self, forKey: .event),
                               offsetMin: try c.decodeIfPresent(Int.self, forKey: .offsetMin))
        default: self = .device(try DeviceCondition(from: decoder))
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Keys.self)
        switch self {
        case .device(let d):
            try c.encode("device", forKey: .type)
            try c.encode(d.deviceId, forKey: .deviceId); try c.encode(d.code, forKey: .code); try c.encode(d.value, forKey: .value)
        case .time(let t):
            try c.encode("time", forKey: .type); try c.encode(t, forKey: .time)
        case .sun(let event, let offset):
            try c.encode("sun", forKey: .type); try c.encode(event, forKey: .event)
            try c.encodeIfPresent(offset, forKey: .offsetMin)
        }
    }
}

/// THEN of an automation or shortcut.
enum AutomationAction: Codable, Hashable {
    case device(deviceId: String, code: String, value: JSONValue)
    case routine(String)

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        if try c.decodeIfPresent(String.self, forKey: .type) == "routine" {
            self = .routine(try c.decode(String.self, forKey: .routineId))
        } else {
            self = .device(deviceId: try c.decode(String.self, forKey: .deviceId),
                           code: try c.decode(String.self, forKey: .code),
                           value: try c.decode(JSONValue.self, forKey: .value))
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Keys.self)
        switch self {
        case .device(let id, let code, let value):
            try c.encode("device", forKey: .type)
            try c.encode(id, forKey: .deviceId); try c.encode(code, forKey: .code); try c.encode(value, forKey: .value)
        case .routine(let id):
            try c.encode("routine", forKey: .type); try c.encode(id, forKey: .routineId)
        }
    }
}

struct Automation: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var enabled: Bool
    var match: String = "all"
    var conditions: [AutomationCondition]
    var actions: [AutomationAction]
}
extension Automation {
    private enum CodingKeys: String, CodingKey { case id, name, enabled, match, conditions, actions }
    // Older records may lack match/enabled; default them instead of failing the whole list.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        enabled = try c.decodeIfPresent(Bool.self, forKey: .enabled) ?? true
        match = try c.decodeIfPresent(String.self, forKey: .match) ?? "all"
        conditions = try c.decodeIfPresent([AutomationCondition].self, forKey: .conditions) ?? []
        actions = try c.decodeIfPresent([AutomationAction].self, forKey: .actions) ?? []
    }
}
struct AutomationsResponse: Decodable { let automations: [Automation] }

/// A point in the day for a shortcut's time window.
enum WindowPoint: Codable, Hashable {
    case time(String)
    case sun(event: String, offsetMin: Int?)

    private enum K: String, CodingKey { case kind, time, event, offsetMin }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        if try c.decode(String.self, forKey: .kind) == "sun" {
            self = .sun(event: try c.decode(String.self, forKey: .event), offsetMin: try c.decodeIfPresent(Int.self, forKey: .offsetMin))
        } else {
            self = .time(try c.decode(String.self, forKey: .time))
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: K.self)
        switch self {
        case .time(let t): try c.encode("time", forKey: .kind); try c.encode(t, forKey: .time)
        case .sun(let e, let o): try c.encode("sun", forKey: .kind); try c.encode(e, forKey: .event); try c.encodeIfPresent(o, forKey: .offsetMin)
        }
    }
}

enum ShortcutCondition: Codable, Hashable {
    case device(DeviceCondition)
    /// scope: "house" or a room id; kind: lights | switches; state: allOff | anyOn
    case group(scope: String, kind: String, state: String)
    case window(from: WindowPoint, to: WindowPoint)

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        switch try c.decodeIfPresent(String.self, forKey: .type) {
        case "group": self = .group(scope: try c.decode(String.self, forKey: .scope),
                                   kind: try c.decode(String.self, forKey: .kind),
                                   state: try c.decode(String.self, forKey: .state))
        case "window": self = .window(from: try c.decode(WindowPoint.self, forKey: .from),
                                     to: try c.decode(WindowPoint.self, forKey: .to))
        default: self = .device(try DeviceCondition(from: decoder))
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Keys.self)
        switch self {
        case .device(let d):
            try c.encode("device", forKey: .type)
            try c.encode(d.deviceId, forKey: .deviceId); try c.encode(d.code, forKey: .code); try c.encode(d.value, forKey: .value)
        case .group(let scope, let kind, let state):
            try c.encode("group", forKey: .type)
            try c.encode(scope, forKey: .scope); try c.encode(kind, forKey: .kind); try c.encode(state, forKey: .state)
        case .window(let from, let to):
            try c.encode("window", forKey: .type); try c.encode(from, forKey: .from); try c.encode(to, forKey: .to)
        }
    }
}

struct Shortcut: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var match: String = "all"
    var conditions: [ShortcutCondition]
    var actions: [AutomationAction]
    var apiEnabled: Bool = false
}
extension Shortcut {
    private enum CodingKeys: String, CodingKey { case id, name, match, conditions, actions, apiEnabled }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decode(String.self, forKey: .name)
        match = try c.decodeIfPresent(String.self, forKey: .match) ?? "all"
        conditions = try c.decodeIfPresent([ShortcutCondition].self, forKey: .conditions) ?? []
        actions = try c.decodeIfPresent([AutomationAction].self, forKey: .actions) ?? []
        apiEnabled = try c.decodeIfPresent(Bool.self, forKey: .apiEnabled) ?? false
    }
}
struct ShortcutsResponse: Decodable { let shortcuts: [Shortcut] }

struct ShortcutConditionResult: Decodable, Hashable {
    var label: String?
    var met: Bool?
}

/// POST /api/shortcuts/[id]/run
struct ShortcutRunResult: Decodable {
    var ran: Bool?
    var conditionsMet: Bool?
    var done: Int?
    var failed: Int?
    var skippedProtected: Int?
    var message: String?
    var conditions: [ShortcutConditionResult]?
}

struct SwitchGroupMember: Codable, Hashable {
    var deviceId: String
    var code: String
}

struct SwitchGroup: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var members: [SwitchGroupMember]
}
struct SwitchGroupsResponse: Decodable { let groups: [SwitchGroup] }

// Insights (lib/types.ts InsightReport)
struct InsightSection: Codable, Hashable { var icon: String; var title: String; var bullets: [String] }
struct RecommendedAction: Codable, Hashable {
    var deviceId: String; var code: String; var value: JSONValue
    var deviceName: String?; var controlName: String?; var valueLabel: String?
}
struct RecommendedRoutine: Codable, Hashable { var name: String; var description: String?; var actions: [RecommendedAction] }
struct InsightReport: Codable, Hashable {
    var headline: String
    var sections: [InsightSection]
    var recommendedRoutines: [RecommendedRoutine]?
}
