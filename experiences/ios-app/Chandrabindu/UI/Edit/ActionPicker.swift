import SwiftUI

/// Big-button room → device → control → value picker shared by the routine,
/// automation and group builders (SleekActionPicker.tsx). Never offers protected,
/// super-protected or panel-lock controls, nor Bluetooth devices.
struct ActionPicker: View {
    struct Candidate { let room: Room; let device: UiDevice; let fn: DeviceFunction }

    static func actionable(_ fn: DeviceFunction) -> Bool {
        Controls.controllable.contains(fn.type) && fn.protected != true && fn.superProtected != true && !Controls.isChildLock(fn)
    }

    static func candidates(rooms: [Room]) -> [Candidate] {
        rooms.flatMap { r in r.devices.filter { $0.bluetooth != true }.flatMap { d in
            d.functions.filter(actionable).map { Candidate(room: r, device: d, fn: $0) }
        } }
    }

    /// Rooms with at least one actionable control, devices filtered the same way.
    static func usableRooms(_ rooms: [Room]) -> [Room] {
        rooms.compactMap { r in
            let devices = r.devices.filter { $0.bluetooth != true && $0.functions.contains(where: actionable) }
            return devices.isEmpty ? nil : Room(id: r.id, name: r.name, devices: devices, locked: r.locked, unlocked: r.unlocked)
        }
    }

    static func defaultValue(_ fn: DeviceFunction?) -> JSONValue {
        guard let fn else { return .bool(true) }
        switch fn.type {
        case "Enum": return .string(fn.range?.first ?? "")
        case "Integer": return .number(fn.max ?? fn.min ?? 0)
        default: return .bool(true)
        }
    }

    @Environment(\.sleek) private var s
    let rooms: [Room]
    var addLabel = "Add action"
    var showDelay = false
    var showValue = true
    let onAdd: (RoutineAction) -> Void

    @State private var roomId: String
    @State private var deviceId: String
    @State private var code: String
    @State private var value: JSONValue
    @State private var delayMs: Int

    init(rooms: [Room], initial: RoutineAction? = nil, addLabel: String = "Add action", showDelay: Bool = false,
         showValue: Bool = true, onAdd: @escaping (RoutineAction) -> Void) {
        let usable = Self.usableRooms(rooms)
        self.rooms = usable
        self.addLabel = addLabel
        self.showDelay = showDelay
        self.showValue = showValue
        self.onAdd = onAdd
        let room = initial.flatMap { i in usable.first { $0.devices.contains { $0.id == i.deviceId } } } ?? usable.first
        let device = room?.devices.first { $0.id == initial?.deviceId } ?? room?.devices.first
        let fn = device?.functions.filter(Self.actionable).first { $0.code == initial?.code } ?? device?.functions.first(where: Self.actionable)
        _roomId = State(initialValue: room?.id ?? "")
        _deviceId = State(initialValue: device?.id ?? "")
        _code = State(initialValue: fn?.code ?? "")
        _value = State(initialValue: initial?.value ?? Self.defaultValue(fn))
        _delayMs = State(initialValue: initial?.delayMs ?? 0)
    }

    private var room: Room? { rooms.first { $0.id == roomId } }
    private var device: UiDevice? { room?.devices.first { $0.id == deviceId } }
    private var fns: [DeviceFunction] { device?.functions.filter(Self.actionable) ?? [] }
    private var fn: DeviceFunction? { fns.first { $0.code == code } }

    var body: some View {
        if rooms.isEmpty {
            Text("No controllable devices to add.").font(.subheadline).foregroundStyle(s.muted)
        } else {
            VStack(alignment: .leading, spacing: 12) {
                menu("Room", selection: roomId, options: rooms.map { ($0.id, $0.name) }) { id in
                    roomId = id
                    let d = room?.devices.first
                    deviceId = d?.id ?? ""
                    selectControl(d?.functions.first(where: Self.actionable))
                }
                menu("Device", selection: deviceId, options: (room?.devices ?? []).map { ($0.id, $0.name) }) { id in
                    deviceId = id
                    selectControl(device?.functions.first(where: Self.actionable))
                }
                menu("Control", selection: code, options: fns.map { ($0.code, $0.name) }) { c in
                    selectControl(fns.first { $0.code == c })
                }
                if showValue, let fn { ValueEditor(fn: fn, value: $value) }
                HStack(spacing: 10) {
                    if showDelay {
                        HStack(spacing: 6) {
                            Image(systemName: "clock").foregroundStyle(s.faint)
                            TextField("0", value: $delayMs, format: .number).keyboardType(.numberPad).frame(width: 64)
                                .foregroundStyle(s.text)
                            Text("ms").font(.caption).foregroundStyle(s.faint)
                        }
                        .padding(.horizontal, 12).frame(height: 50)
                        .background(s.fieldBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .accessibilityLabel("Delay before this action, in milliseconds")
                    }
                    PrimaryButton(title: addLabel, icon: "plus", enabled: !code.isEmpty) {
                        onAdd(RoutineAction(deviceId: deviceId, code: code, value: value, delayMs: showDelay ? max(0, delayMs) : nil))
                    }
                }
            }
            .padding(14).glass(s, radius: 20)
        }
    }

    private func selectControl(_ f: DeviceFunction?) {
        code = f?.code ?? ""
        value = Self.defaultValue(f)
    }

    private func menu(_ title: String, selection: String, options: [(String, String)], onPick: @escaping (String) -> Void) -> some View {
        Menu {
            ForEach(options, id: \.0) { id, name in
                Button { onPick(id) } label: { if id == selection { Label(name, systemImage: "checkmark") } else { Text(name) } }
            }
        } label: {
            HStack {
                Text(title).font(.caption.weight(.semibold)).foregroundStyle(s.faint).frame(width: 64, alignment: .leading)
                Text(options.first { $0.0 == selection }?.1 ?? "Choose").foregroundStyle(s.text).lineLimit(1)
                Spacer()
                Image(systemName: "chevron.up.chevron.down").font(.caption).foregroundStyle(s.faint)
            }
            .padding(.horizontal, 14).frame(minHeight: 50)
            .background(s.fieldBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
    }
}

/// Boolean → On/Off, Enum → one button per option, Integer → slider with a live label.
struct ValueEditor: View {
    @Environment(\.sleek) private var s
    let fn: DeviceFunction
    @Binding var value: JSONValue

    var body: some View {
        switch fn.type {
        case "Boolean":
            HStack(spacing: 8) {
                choice("On", selected: value.bool == true) { value = .bool(true) }
                choice("Off", selected: value.bool == false) { value = .bool(false) }
            }
        case "Enum":
            FlowRow(spacing: 8) {
                ForEach(fn.range ?? [], id: \.self) { o in
                    choice(Controls.enumLabel(o, fn), selected: value.string == o) { value = .string(o) }
                }
            }
        default:
            let lo = fn.min ?? 0, hi = fn.max ?? 100
            let step = (fn.step ?? 0) > 0 ? fn.step! : 1
            HStack(spacing: 12) {
                Slider(value: Binding(get: { value.number ?? lo }, set: { value = .number(($0 / step).rounded() * step) }), in: lo...max(hi, lo + 1))
                    .tint(Tw.brand500)
                Text("\(Int(value.number ?? lo))").font(.subheadline.monospacedDigit().weight(.semibold)).foregroundStyle(s.title)
                    .frame(minWidth: 44, alignment: .trailing)
            }
        }
    }

    private func choice(_ label: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label).font(.subheadline.weight(.semibold))
                .foregroundStyle(selected ? s.primaryFg : (s.dark ? Tw.slate300 : Tw.slate600))
                .frame(maxWidth: .infinity, minHeight: 44)
                .background(selected ? AnyShapeStyle(s.primaryBg) : AnyShapeStyle(s.chipBg), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(selected ? .clear : s.glassBorder))
        }
        .buttonStyle(PressableStyle(scale: 0.95))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
