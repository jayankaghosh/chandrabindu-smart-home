import SwiftUI

/// Composes one IF clause of the chosen kind (the composers in SleekAutomationBuilder.tsx).
struct ConditionComposer: View {
    enum Kind: Hashable {
        case device, time, sun, group, window
        var label: String {
            switch self {
            case .device: return "Device"
            case .time: return "Time"
            case .sun: return "Sun"
            case .group: return "All / any"
            case .window: return "Time window"
            }
        }
    }

    static func kinds(_ mode: RuleBuilder.Mode) -> [Kind] {
        mode == .automation ? [.device, .time, .sun] : [.device, .group, .window]
    }

    @Environment(\.sleek) private var s
    let kind: Kind
    let rooms: [Room]
    let editing: Bool
    let onAdd: (RuleCondition) -> Void

    @State private var time: Date
    @State private var sunEvent: String
    @State private var sunOffset: Int
    @State private var groupScope: String
    @State private var groupKind: String
    @State private var groupState: String
    @State private var from: WindowPoint
    @State private var to: WindowPoint
    private let deviceInitial: RoutineAction?

    init(kind: Kind, rooms: [Room], initial: RuleCondition?, editing: Bool, onAdd: @escaping (RuleCondition) -> Void) {
        self.kind = kind; self.rooms = rooms; self.editing = editing; self.onAdd = onAdd
        var t = "18:00", ev = "sunset", off = 0, scope = "house", gk = "lights", gs = "allOff"
        var f = WindowPoint.sun(event: "sunset", offsetMin: 0), tt = WindowPoint.sun(event: "sunrise", offsetMin: 0)
        var dev: RoutineAction?
        switch initial {
        case .time(let v)?: t = v
        case .sun(let e, let o)?: ev = e; off = o ?? 0
        case .group(let sc, let k, let st)?: scope = sc; gk = k; gs = st
        case .window(let a, let b)?: f = a; tt = b
        case .device(let d)?: dev = RoutineAction(deviceId: d.deviceId, code: d.code, value: d.value)
        case nil: break
        }
        _time = State(initialValue: Self.date(t))
        _sunEvent = State(initialValue: ev); _sunOffset = State(initialValue: off)
        _groupScope = State(initialValue: scope); _groupKind = State(initialValue: gk); _groupState = State(initialValue: gs)
        _from = State(initialValue: f); _to = State(initialValue: tt)
        deviceInitial = dev
    }

    static func date(_ hhmm: String) -> Date {
        let p = hhmm.split(separator: ":").compactMap { Int($0) }
        return Calendar.current.date(bySettingHour: p.first ?? 18, minute: p.count > 1 ? p[1] : 0, second: 0, of: Date()) ?? Date()
    }

    static func hhmm(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }

    private var addLabel: String { editing ? "Update condition" : "Add condition" }

    var body: some View {
        switch kind {
        case .device:
            ActionPicker(rooms: rooms, initial: deviceInitial, addLabel: addLabel) { a in
                onAdd(.device(DeviceCondition(deviceId: a.deviceId, code: a.code, value: a.value)))
            }
        case .time:
            card {
                DatePicker("At", selection: $time, displayedComponents: .hourAndMinute)
                PrimaryButton(title: addLabel, icon: "plus") { onAdd(.time(Self.hhmm(time))) }
            }
        case .sun:
            card {
                Picker("Event", selection: $sunEvent) { Text("Sunrise").tag("sunrise"); Text("Sunset").tag("sunset") }.pickerStyle(.segmented)
                OffsetStepper(value: $sunOffset)
                PrimaryButton(title: addLabel, icon: "plus") { onAdd(.sun(event: sunEvent, offsetMin: sunOffset)) }
            }
        case .group:
            card {
                Picker("State", selection: $groupState) { Text("All").tag("allOff"); Text("Any").tag("anyOn") }.pickerStyle(.segmented)
                Picker("Kind", selection: $groupKind) { Text("lights").tag("lights"); Text("switches").tag("switches") }.pickerStyle(.segmented)
                Picker("In", selection: $groupScope) {
                    Text("the whole house").tag("house")
                    ForEach(rooms) { Text($0.name).tag($0.id) }
                }
                Text(groupState == "allOff" ? "are off" : "is on").font(.subheadline).foregroundStyle(s.muted)
                PrimaryButton(title: addLabel, icon: "plus") { onAdd(.group(scope: groupScope, kind: groupKind, state: groupState)) }
            }
        case .window:
            card {
                PointEditor(label: "Between", point: $from)
                PointEditor(label: "and", point: $to)
                PrimaryButton(title: addLabel, icon: "plus") { onAdd(.window(from: from, to: to)) }
            }
        }
    }

    private func card<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 12, content: content)
            .foregroundStyle(s.text)
            .padding(14).glass(s, radius: 20)
    }
}

/// ± minutes from sunrise/sunset.
struct OffsetStepper: View {
    @Environment(\.sleek) private var s
    @Binding var value: Int

    var body: some View {
        Stepper(value: $value, in: -720...720, step: 5) {
            Text(value == 0 ? "Exactly" : value > 0 ? "\(value) min after" : "\(-value) min before").monospacedDigit()
        }
        .accessibilityLabel("Offset in minutes (negative = before)")
    }
}

/// A window end: a clock time, or sunrise/sunset with an offset.
struct PointEditor: View {
    let label: String
    @Binding var point: WindowPoint

    private var choice: String {
        if case .sun(let e, _) = point { return e }
        return "time"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
            Text(label).font(.subheadline.weight(.semibold))
            Spacer()
            Picker(label, selection: Binding(get: { choice }, set: { v in
                if v == "time" { if case .sun = point { point = .time("18:00") } }
                else {
                    var off = 0
                    if case .sun(_, let o) = point { off = o ?? 0 }
                    point = .sun(event: v, offsetMin: off)
                }
            })) {
                Text("a time").tag("time"); Text("sunset").tag("sunset"); Text("sunrise").tag("sunrise")
            }
            .labelsHidden()
            }
            switch point {
            case .time(let t):
                DatePicker("Time", selection: Binding(get: { ConditionComposer.date(t) }, set: { point = .time(ConditionComposer.hhmm($0)) }),
                           displayedComponents: .hourAndMinute)
            case .sun(let e, let o):
                OffsetStepper(value: Binding(get: { o ?? 0 }, set: { point = .sun(event: e, offsetMin: $0) }))
            }
        }
    }
}
