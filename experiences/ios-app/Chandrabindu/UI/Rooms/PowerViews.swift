import SwiftUI
import UIKit

// Power plugs and the mains plug (components/sleek/SleekReadings.tsx, SleekPlugCard.tsx).

/// A small "⚡ 412 W" chip; tap for the full readings.
struct ReadingsChip: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let device: UiDevice
    let onOpen: () -> Void

    var body: some View {
        if let power = Power.readings(device).first(where: { $0.code == "cur_power" }) {
            Button(action: onOpen) {
                HStack(spacing: 6) {
                    Image(systemName: "bolt.fill").font(.system(size: 11)).foregroundStyle(s.dark ? .white : Tw.amber500)
                    Text(Power.format(power, store.value(device.id, power.code))).monospacedDigit()
                    Image(systemName: "arrow.up.left.and.arrow.down.right").font(.system(size: 10)).foregroundStyle(Tw.slate400)
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(s.dark ? Tw.slate200 : Tw.slate600)
                .padding(.horizontal, 10).padding(.vertical, 5)
                .background(s.dark ? Color.white.opacity(0.1) : Color.black.opacity(0.04), in: Capsule())
                .opacity(store.offline.contains(device.id) ? 0.5 : 1)
            }
            .buttonStyle(PressableStyle(scale: 0.95))
            .accessibilityLabel("\(device.name) power readings")
        }
    }
}

/// One device's live readings. While it is open it asks the hub to re-measure every second.
struct ReadingsSheet<Extra: View>: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    let device: UiDevice
    var title = "Power readings"
    var note: String?
    @ViewBuilder var extra: () -> Extra

    var body: some View {
        let readings = Power.readings(device)
        let power = readings.first { $0.code == "cur_power" }
        let reachable = store.reachable(device.id)
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title.uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.6).foregroundStyle(Tw.slate400)
                        Text(device.name).font(.title3.weight(.semibold)).foregroundStyle(s.title)
                    }
                    Spacer()
                    Button { dismiss() } label: {
                        Image(systemName: "xmark").font(.system(size: 15, weight: .semibold)).foregroundStyle(s.muted)
                            .frame(width: 36, height: 36)
                            .background(s.dark ? Color.white.opacity(0.1) : Color.black.opacity(0.04), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .accessibilityLabel("Close")
                }
                .padding(.bottom, 8)
                if let power {
                    box {
                        Text(power.name).font(.subheadline).foregroundStyle(s.muted)
                        Text(Power.format(power, store.value(device.id, power.code)))
                            .font(.system(size: 36, weight: .semibold)).monospacedDigit().foregroundStyle(s.title)
                    }
                }
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                    ForEach(readings.filter { $0 != power }) { f in
                        box {
                            Text(f.name).font(.subheadline).foregroundStyle(s.muted)
                            Text(Power.format(f, store.value(device.id, f.code)))
                                .font(.system(size: 24, weight: .semibold)).monospacedDigit().foregroundStyle(s.title)
                        }
                    }
                }
                extra()
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Circle().fill(reachable == false ? Tw.amber500 : reachable == true ? Tw.emerald500 : Tw.slate400).frame(width: 8, height: 8)
                    Text(note ?? (reachable == false ? "Not reachable right now" : reachable == true ? "Live, updating every second" : "Waiting for the device"))
                        .font(.subheadline).foregroundStyle(s.muted)
                }
                .padding(.top, 4)
            }
            .padding(24)
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(s.dark ? Tw.slate900 : .white)
        .task(id: device.id) {
            while !Task.isCancelled {
                await store.watchReadings(device.id)
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }

    private func box<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 2, content: content)
            .padding(18).frame(maxWidth: .infinity, alignment: .leading)
            .background(s.dark ? Color.white.opacity(0.06) : Color.black.opacity(0.03), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}

extension ReadingsSheet where Extra == EmptyView {
    init(store: HomeStore, device: UiDevice) {
        self.init(store: store, device: device, extra: { EmptyView() })
    }
}

/// A one-outlet smart plug as one card: name, on/off, readings chip, button lock and star.
struct PlugCard: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let device: UiDevice
    let room: Room
    let onEdit: () -> Void
    let onReadings: () -> Void
    @State private var confirm: Bool?
    @State private var scheduling = false

    var body: some View {
        if let sw = Power.switchFn(device) {
            let offline = store.offline.contains(device.id)
            let on = store.value(device.id, sw.code)?.bool == true
            let lit = on && !offline
            let alwaysOn = sw.superProtected == true
            let blocked = offline || alwaysOn || (sw.protected == true && !store.isAdmin)
            let fg: Color = lit ? (s.dark ? Tw.slate900 : .white) : s.title
            let status = offline ? "Not reachable" : alwaysOn ? (device.mains == true ? "On · mains, always on" : "On · always on") : on ? "On" : "Off"
            VStack(spacing: 0) {
                HStack(spacing: 12) {
                    Image(systemName: lit ? "powerplug.fill" : "powerplug").font(.system(size: 22, weight: .semibold))
                        .foregroundStyle(lit ? fg : (s.dark ? Tw.slate300 : Tw.slate500))
                        .frame(width: 48, height: 48)
                        .background(lit ? (s.dark ? Tw.slate900.opacity(0.1) : .white.opacity(0.25)) : (s.dark ? .white.opacity(0.1) : Tw.slate200.opacity(0.7)),
                                    in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 6) {
                            Text(device.name).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                            if store.canEdit {
                                Button(action: onEdit) { Image(systemName: "pencil").font(.system(size: 13, weight: .semibold)).opacity(0.7) }
                                    .accessibilityLabel("Edit \(device.name)")
                            }
                        }
                        Text(status).font(.subheadline).foregroundStyle(lit ? fg.opacity(0.9) : s.faint)
                    }
                    Spacer(minLength: 8)
                    if alwaysOn {
                        Image(systemName: "checkmark.shield").font(.system(size: 20, weight: .semibold))
                            .frame(width: 48, height: 48).background(Color.black.opacity(0.1), in: Circle())
                            .accessibilityLabel("Can't be turned off")
                    } else {
                        Button { toggle(sw, on: on) } label: {
                            Image(systemName: "power").font(.system(size: 20, weight: .semibold))
                                .foregroundStyle(lit ? fg : (s.dark ? Tw.slate200 : Tw.slate600))
                                .frame(width: 48, height: 48)
                                .background(lit ? (s.dark ? Tw.slate900.opacity(0.1) : .white.opacity(0.25)) : (s.dark ? .white.opacity(0.1) : Tw.slate200.opacity(0.7)), in: Circle())
                        }
                        .buttonStyle(PressableStyle(scale: 0.92))
                        .disabled(blocked).opacity(blocked ? 0.5 : 1)
                        .accessibilityLabel(on ? "Turn \(device.name) off" : "Turn \(device.name) on")
                    }
                }
                .foregroundStyle(fg)
                .padding(16)

                HStack(spacing: 8) {
                    ReadingsChip(store: store, device: device, onOpen: onReadings)
                    if let lockFn = device.functions.first(where: Controls.isChildLock) {
                        PanelLockToggle(locked: store.value(device.id, lockFn.code)?.bool == true, isAdmin: store.isAdmin,
                                        disabled: offline, single: true) { next in
                            Task { await store.send(device.id, lockFn.code, .bool(next)) }
                        }
                    }
                    Spacer()
                    let fav = store.isFavourite(device.id, sw.code)
                    Button { Task { await store.toggleFavourite(device.id, sw.code) } } label: {
                        Image(systemName: fav ? "star.fill" : "star").font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(fav ? Tw.amber400 : (s.dark ? Tw.slate300 : Tw.slate600))
                            .frame(width: 32, height: 32)
                    }
                    .accessibilityLabel(fav ? "Remove from favourites" : "Add to favourites")
                }
                .padding(.horizontal, 16).padding(.vertical, 8)
                .background(s.dark ? Tw.slate900.opacity(0.85) : Color.white.opacity(0.85))
            }
            .background(background(lit))
            .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
            .shadow(color: lit && !s.dark ? Tw.emerald500.opacity(0.25) : .clear, radius: 14, y: 6)
            .contextMenu {
                if !room.isBlocked, Schedules.target(device, sw) != nil {
                    Button("Schedule…", systemImage: "alarm") { scheduling = true }
                }
            }
            .overlay(alignment: .topTrailing) {
                if Schedules.target(device, sw) != nil { ScheduleBadge(count: store.scheduleCount(device.id, sw.code)).offset(x: 6, y: -6) }
            }
            .frame(maxWidth: 460, alignment: .leading)
            .sheet(isPresented: $scheduling) { ScheduleSheet(store: store, device: device, target: sw) }
            .alert("Protected plug", isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } })) {
                Button("Cancel", role: .cancel) {}
                Button("Yes") { if let v = confirm { send(sw, v) } }
            } message: {
                Text("“\(device.name)” is protected. Turn it \(confirm == true ? "on" : "off")?")
            }
        }
    }

    @ViewBuilder private func background(_ lit: Bool) -> some View {
        if lit {
            LinearGradient(colors: s.dark ? [.white, Tw.slate200] : [Tw.emerald500, Tw.teal500], startPoint: .topLeading, endPoint: .bottomTrailing)
        } else {
            Rectangle().fill(s.tileOffBg).background(.ultraThinMaterial)
                .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).stroke(s.tileOffBorder, lineWidth: 1))
        }
    }

    private func toggle(_ sw: DeviceFunction, on: Bool) {
        if let reason = store.block(sw, device, room, newValue: .bool(!on)) { store.lastError = reason.message; return }
        if sw.protected == true { confirm = !on } else { send(sw, !on) }
    }

    private func send(_ sw: DeviceFunction, _ v: Bool) {
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        Task { await store.send(device.id, sw.code, .bool(v)) }
    }
}

// MARK: - Mains

/// The words the mains button, banner and sheet use for each state.
extension MainsWatch.State {
    var label: String {
        switch self {
        case .out: return "Mains out, on inverter"
        case .off: return "Mains plug switched off, on inverter"
        case .grid: return "Mains power: on grid"
        case .checking: return "Mains power: checking"
        }
    }
    var dot: Color { self == .out || self == .off ? Tw.amber500 : self == .grid ? Tw.emerald500 : Tw.slate400 }
}

private func clock(_ d: Date?) -> String { d.map { $0.formatted(date: .omitted, time: .shortened) } ?? "" }

/// Top-bar button on every screen: a bolt with a status dot, and the voltage where there is room.
struct MainsButton: View {
    @Environment(\.sleek) private var s
    @Environment(\.horizontalSizeClass) private var sizeClass
    let store: HomeStore
    var big = false
    @State private var open = false

    var body: some View {
        if let device = store.mainsDevice {
            let st = store.mainsState
            let volts = device.functions.first { $0.code == "cur_voltage" }
            Button { open = true } label: {
                HStack(spacing: 6) {
                    Image(systemName: "bolt.fill").foregroundStyle(st == .out || st == .off ? Tw.amber500 : s.iconFg)
                    if sizeClass == .regular, st == .grid, let volts {
                        Text(Power.format(volts, store.value(device.id, volts.code))).font(.caption.weight(.semibold)).monospacedDigit()
                            .foregroundStyle(s.iconFg)
                    }
                }
                .font(.system(size: big ? 20 : 15, weight: .medium))
                .padding(.horizontal, sizeClass == .regular && st == .grid && volts != nil ? 12 : 0)
                .frame(minWidth: big ? 48 : 40, minHeight: big ? 48 : 40)
                .glass(s, radius: big ? 16 : 12)
                .overlay(alignment: .topTrailing) {
                    Circle().fill(st.dot).frame(width: 8, height: 8)
                        .overlay(Circle().stroke(s.dark ? Tw.slate900 : .white, lineWidth: 2))
                        .offset(x: -6, y: 6)
                }
            }
            .buttonStyle(PressableStyle(scale: 0.92))
            .accessibilityLabel(st.label)
            .sheet(isPresented: $open) { MainsSheet(store: store, device: device) }
        }
    }
}

/// A slim amber strip under the header, only while the grid is out or the plug is switched off.
struct MainsBanner: View {
    let store: HomeStore
    @State private var open = false

    var body: some View {
        let st = store.mainsState
        if let device = store.mainsDevice, st == .out || st == .off {
            let at = clock(store.mainsDownSince)
            Button { open = true } label: {
                Label(st == .off ? "Mains plug switched off · on inverter" : "Mains out · on inverter\(at.isEmpty ? "" : " since \(at)")",
                      systemImage: "battery.100percent.bolt")
                    .font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                    .frame(maxWidth: .infinity).padding(.horizontal, 16).padding(.vertical, 6)
                    .background(Tw.amber500)
            }
            .sheet(isPresented: $open) { MainsSheet(store: store, device: device) }
        }
    }
}

/// A slim amber strip while the mains voltage is out of range, with the live reading
/// (PowerQualityBanner.tsx). Closing it hides it until the next problem.
struct PowerQualityBanner: View {
    let store: HomeStore

    var body: some View {
        if let q = store.quality, q.start != store.qualityDismissed {
            HStack(spacing: 8) {
                Image(systemName: "waveform.path.ecg")
                Text("\(q.label): \(Int(q.voltage.rounded())) V").monospacedDigit()
                Spacer(minLength: 0)
                Button { store.qualityDismissed = q.start } label: {
                    Image(systemName: "xmark").font(.system(size: 12, weight: .bold)).frame(width: 28, height: 28).contentShape(Rectangle())
                }
                .accessibilityLabel("Hide until the next voltage problem")
            }
            .font(.subheadline.weight(.semibold)).foregroundStyle(.white)
            .padding(.leading, 16).padding(.trailing, 8).padding(.vertical, 2)
            .background(Tw.amber500.opacity(0.95))
            .accessibilityElement(children: .contain)
        }
    }
}

/// The mains readings, with Turn off (asks first) / Turn on for the superadmin only.
struct MainsSheet: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let device: UiDevice
    @State private var confirm = false
    @State private var estimates: [String: WattEstimate]?

    var body: some View {
        let st = store.mainsState
        let at = clock(store.mainsDownSince)
        ReadingsSheet(store: store, device: device, title: "Mains power", note: note(st, at)) {
            if st == .grid, let estimates { usingNow(estimates) }
            if let code = store.mains?.code, st != .out {
                switchRow(code: code, on: st != .off)
            }
        }
        .task { estimates = await store.wattage() }
    }

    /// The lights and fans on now by their learned wattage, and the rest of the mains reading.
    private func usingNow(_ est: [String: WattEstimate]) -> some View {
        let power = device.functions.first { $0.code == "cur_power" }
        let mainsW = power.flatMap { p in store.value(device.id, p.code)?.number.map { $0 / pow(10, p.scale ?? 0) } }
        let u = SwitchCost.usingNow(store.values, est, mainsId: device.id, mainsW: mainsW)
        return VStack(alignment: .leading, spacing: 2) {
            Text("Using now").font(.subheadline).foregroundStyle(s.muted)
            Text("Lights & fans ≈ \(u.watts) W" + (u.other.map { " · other ≈ \($0) W" } ?? ""))
                .font(.body.weight(.semibold)).monospacedDigit().foregroundStyle(s.title)
            if u.unknown > 0 {
                Text("\(u.unknown) switch\(u.unknown == 1 ? " is" : "es are") on whose wattage is still being learned.")
                    .font(.caption).foregroundStyle(s.muted)
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .background(s.dark ? Color.white.opacity(0.06) : Color.black.opacity(0.03), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .task {
            // Learned figures move slowly; once a minute is plenty.
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(60))
                if let e = await store.wattage() { estimates = e }
            }
        }
    }

    private func note(_ st: MainsWatch.State, _ at: String) -> String {
        switch st {
        case .out: return "The mains plug can't be reached\(at.isEmpty ? "" : " since \(at)"), so the grid supply is out. The house is running on the inverter."
        case .off: return "The mains plug is switched off, so the house is running on the inverter."
        case .grid: return "On grid. Live, updating every second."
        case .checking: return "Checking the mains plug…"
        }
    }

    private func switchRow(code: String, on: Bool) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if !confirm {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Mains plug").font(.subheadline).foregroundStyle(s.muted)
                        Text(on ? "On" : "Off").font(.body.weight(.semibold)).foregroundStyle(s.title)
                    }
                    Spacer()
                    if store.isSuperadmin {
                        if on {
                            GhostButton(title: "Turn off", icon: "power") { confirm = true }
                        } else {
                            PrimaryButton(title: "Turn on", icon: "power") { send(code, true) }.frame(maxWidth: 150)
                        }
                    } else {
                        Label("Only the superadmin can switch it", systemImage: "checkmark.shield")
                            .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.trailing)
                    }
                }
            } else {
                Text("Turn the mains plug off? The inverter stops taking power from the grid and the house runs on battery until you turn it back on here.")
                    .font(.subheadline).foregroundStyle(s.dark ? Tw.slate200 : Tw.slate700)
                HStack(spacing: 10) {
                    Spacer()
                    GhostButton(title: "Cancel", icon: "xmark") { confirm = false }
                    PrimaryButton(title: "Turn off", icon: "power") { send(code, false); confirm = false }.frame(maxWidth: 150)
                }
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading)
        .background(s.dark ? Color.white.opacity(0.06) : Color.black.opacity(0.03), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }

    private func send(_ code: String, _ on: Bool) {
        guard let fn = device.functions.first(where: { $0.code == code }),
              let room = store.allRooms.first(where: { $0.devices.contains { $0.id == device.id } }) else { return }
        if let reason = store.block(fn, device, room, newValue: .bool(on)) { store.lastError = reason.message; return }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        Task { await store.send(device.id, code, .bool(on)) }
    }
}
