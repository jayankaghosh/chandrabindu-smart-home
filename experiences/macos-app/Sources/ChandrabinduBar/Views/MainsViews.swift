import SwiftUI

// The mains plug in the panel header (components/sleek/SleekReadings.tsx MainsButton,
// MainsBanner, MainsPopup): a bolt with a status dot, an amber line while the house is on the
// inverter, and the readings with the superadmin's switch, opened inline.

private func isOnInverter(_ s: MainsWatch.State) -> Bool { s == .out || s == .off }

private func shortTime(_ d: Date?) -> String {
    d.map { $0.formatted(date: .omitted, time: .shortened) } ?? ""
}

/// Bolt + status dot + live watts and volts. Click to open the readings.
struct MainsButton: View {
    @EnvironmentObject var state: AppState
    let device: UiDevice
    @State private var hovering = false

    var body: some View {
        let s = state.mainsState
        Button {
            withAnimation(.easeOut(duration: 0.15)) { state.mainsExpanded.toggle() }
        } label: {
            HStack(spacing: 5) {
                ZStack(alignment: .topTrailing) {
                    Image(systemName: "bolt.fill")
                        .font(.system(size: 12.5, weight: .medium))
                        .foregroundStyle(isOnInverter(s) ? Color.orange : Color.secondary)
                        .frame(width: 14, height: 16)
                    Circle()
                        .fill(isOnInverter(s) ? Color.orange : s == .grid ? Color.green : Color.secondary.opacity(0.6))
                        .frame(width: 6, height: 6)
                        .offset(x: 3, y: -1)
                }
                if s == .grid, !readout.isEmpty {
                    Text(readout)
                        .font(.system(size: 10.5, weight: .semibold).monospacedDigit())
                        .foregroundStyle(.secondary)
                }
            }
            .padding(.horizontal, 6)
            .frame(height: 26)
            .background(RoundedRectangle(cornerRadius: 7)
                .fill(Color.primary.opacity(hovering || state.mainsExpanded ? 0.09 : 0)))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .help(label)
    }

    private var readout: String {
        let values = state.values[device.id] ?? [:]
        return ["cur_power", "cur_voltage"].compactMap { code in
            Power.reading(device, code).flatMap { fn in values[code] == nil ? nil : Power.format(fn, values[code]) }
        }.joined(separator: " · ")
    }

    private var label: String {
        switch state.mainsState {
        case .out: return "Mains out, on inverter"
        case .off: return "Mains plug switched off, on inverter"
        case .grid: return "Mains power: on grid"
        case .checking: return "Mains power: checking"
        }
    }
}

/// Shown only while the grid is out (after the grace) or the plug is switched off.
struct MainsBanner: View {
    @EnvironmentObject var state: AppState

    var body: some View {
        if isOnInverter(state.mainsState) {
            Button {
                withAnimation(.easeOut(duration: 0.15)) { state.mainsExpanded = true }
            } label: {
                let at = shortTime(state.mainsDownSince)
                Label(state.mainsState == .off ? "Mains plug switched off · on inverter"
                      : "Mains out · on inverter\(at.isEmpty ? "" : " since \(at)")",
                      systemImage: "battery.100percent.bolt")
                    .font(.system(size: 11.5, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 5)
                    .background(Color.orange)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }
}

/// The mains readings, live while open, with the superadmin-only switch.
struct MainsPanel: View {
    @EnvironmentObject var state: AppState
    let device: UiDevice
    @State private var confirm = false

    var body: some View {
        let values = state.values[device.id] ?? [:]
        let readings = Power.readings(device)
        let power = readings.first { $0.code == "cur_power" }
        let ordered = (power.map { [$0] } ?? []) + readings.filter { $0.code != "cur_power" }
        let s = state.mainsState

        VStack(alignment: .leading, spacing: 8) {
            HStack {
                SectionLabel(text: "Mains power")
                Text(device.name).font(.system(size: 10.5)).foregroundStyle(.tertiary).lineLimit(1)
                Spacer()
            }
            if !ordered.isEmpty {
                HStack(spacing: 6) {
                    ForEach(ordered) { fn in
                        VStack(alignment: .leading, spacing: 1) {
                            Text(fn.name).font(.system(size: 10.5)).foregroundStyle(.secondary)
                            Text(Power.format(fn, values[fn.code]))
                                .font(.system(size: fn.code == "cur_power" ? 17 : 14, weight: .semibold).monospacedDigit())
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 6)
                        .background(RoundedRectangle(cornerRadius: 8).fill(Color.primary.opacity(0.05)))
                    }
                }
            }
            HStack(alignment: .top, spacing: 6) {
                Circle()
                    .fill(isOnInverter(s) ? Color.orange : s == .grid ? Color.green : Color.secondary.opacity(0.6))
                    .frame(width: 6, height: 6)
                    .padding(.top, 4)
                Text(note).font(.system(size: 10.5)).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            if state.mains != nil && s != .out { switchRow(on: s != .off) }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(Color.primary.opacity(0.025))
        .onChange(of: s) { _, _ in confirm = false }
    }

    private var note: String {
        switch state.mainsState {
        case .out:
            let at = shortTime(state.mainsDownSince)
            return "The mains plug can't be reached\(at.isEmpty ? "" : " since \(at)"), so the grid supply is out. The house is running on the inverter."
        case .off: return "The mains plug is switched off, so the house is running on the inverter."
        case .grid: return "On grid. Live, updating every second."
        case .checking: return "Checking the mains plug…"
        }
    }

    @ViewBuilder
    private func switchRow(on: Bool) -> some View {
        if confirm {
            VStack(alignment: .leading, spacing: 6) {
                Text("Turn the mains plug off? The inverter stops taking power from the grid and the house runs on battery until you turn it back on here.")
                    .font(.system(size: 11)).fixedSize(horizontal: false, vertical: true)
                HStack {
                    Spacer()
                    Button("Cancel") { confirm = false }.controlSize(.small)
                    Button { confirm = false; state.setMains(on: false) } label: { Label("Turn off", systemImage: "power") }
                        .controlSize(.small)
                        .buttonStyle(.borderedProminent)
                        .tint(.red)
                }
            }
        } else {
            HStack(spacing: 6) {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Mains plug").font(.system(size: 10.5)).foregroundStyle(.secondary)
                    Text(on ? "On" : "Off").font(.system(size: 12, weight: .semibold))
                }
                Spacer()
                if state.isPending(device.id + "::" + (state.mains?.code ?? "")) { ProgressView().controlSize(.mini) }
                if state.isSuperadmin {
                    Button {
                        if on { confirm = true } else { state.setMains(on: true) }
                    } label: {
                        Label(on ? "Turn off" : "Turn on", systemImage: "power")
                    }
                    .controlSize(.small)
                    .buttonStyle(.borderedProminent)
                    .tint(on ? Color.secondary : brand)
                    .disabled(state.appLocked || state.setupIncomplete)
                } else {
                    Label("Only the superadmin can switch it", systemImage: "checkmark.shield")
                        .font(.system(size: 10.5))
                        .foregroundStyle(.secondary)
                }
            }
        }
    }
}
