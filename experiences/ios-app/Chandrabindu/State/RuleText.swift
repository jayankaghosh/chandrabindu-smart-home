import Foundation

/// Plain-words rule conditions and actions (components/nebula/panels/describe.ts).
struct RuleText {
    let rooms: [Room]
    let routines: [EnrichedRoutine]

    private func lookup(_ deviceId: String, _ code: String) -> (label: String, fn: DeviceFunction?) {
        for r in rooms {
            if let d = r.devices.first(where: { $0.id == deviceId }) {
                let fn = d.functions.first { $0.code == code }
                return (fn?.name ?? d.name, fn)
            }
        }
        return ("A missing switch", nil)
    }

    private func value(_ fn: DeviceFunction?, _ v: JSONValue) -> String {
        if let fn { return Controls.valueLabel(fn, v) }
        switch v {
        case .bool(let b): return b ? "true" : "false"
        case .number(let n): return n == n.rounded() ? String(Int(n)) : String(n)
        case .string(let s): return s
        case .null: return "null"
        }
    }

    private func sun(_ event: String, _ offset: Int?) -> String {
        let name = event == "sunrise" ? "Sunrise" : "Sunset"
        guard let offset, offset != 0 else { return name }
        return "\(name) \(offset > 0 ? "+" : "−")\(abs(offset))m"
    }

    private func point(_ p: WindowPoint) -> String {
        switch p {
        case .time(let t): return t
        case .sun(let e, let o): return sun(e, o)
        }
    }

    private func device(_ c: DeviceCondition) -> String {
        let l = lookup(c.deviceId, c.code)
        return "\(l.label) is \(value(l.fn, c.value))"
    }

    func describe(_ c: AutomationCondition) -> String {
        switch c {
        case .device(let d): return device(d)
        case .time(let t): return "At \(t)"
        case .sun(let e, let o): return "At \(sun(e, o))"
        }
    }

    func describe(_ c: ShortcutCondition) -> String {
        switch c {
        case .device(let d): return device(d)
        case .group(let scope, let kind, let state):
            let place = scope == "house" ? "the house" : (rooms.first { $0.id == scope }?.name ?? "a missing room")
            let what = kind == "lights" ? "lights" : "switches"
            return state == "allOff" ? "All \(what) in \(place) off" : "Any \(kind == "lights" ? "light" : "switch") in \(place) on"
        case .window(let from, let to): return "Between \(point(from)) and \(point(to))"
        }
    }

    func describe(_ a: AutomationAction) -> String {
        switch a {
        case .routine(let id): return "Run \(routines.first { $0.id == id }?.name ?? "a missing routine")"
        case .device(let id, let code, let v):
            let l = lookup(id, code)
            return "\(l.label) → \(value(l.fn, v))"
        }
    }
}
