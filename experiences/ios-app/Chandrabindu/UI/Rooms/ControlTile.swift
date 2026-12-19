import SwiftUI
import UIKit

/// The one control tile used everywhere (components/sleek/SleekControlTile.tsx):
/// Boolean = the whole tile toggles, Enum = segmented buttons, Integer = slider.
struct ControlTile: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let fn: DeviceFunction
    let device: UiDevice
    let room: Room
    var caption: String?
    var showFavourite = true

    @State private var confirmValue: JSONValue?
    @State private var sliderValue: Double?
    @State private var scheduling = false

    private var value: JSONValue? { store.value(device.id, fn.code) }
    private var on: Bool { Controls.isOn(fn, value) }
    private var kind: Controls.Kind { Controls.kind(fn) }
    private var superProtected: Bool { fn.superProtected == true }
    private var isProtected: Bool { fn.protected == true }
    /// Disabled like the web: offline, super-protected, protected for non-admins, plus app-wide blocks.
    private var locked: Bool {
        superProtected || store.offline.contains(device.id) || (isProtected && !store.isAdmin)
            || store.appLocked || store.setupGateOpen || room.isBlocked
    }
    private var favourite: Bool { store.isFavourite(device.id, fn.code) }
    /// What "Schedule…" acts on (a dimmer's switch); nil hides it, as for a locked room.
    private var scheduleTarget: DeviceFunction? { room.isBlocked ? nil : Schedules.target(device, fn) }
    private var lit: LinearGradient {
        LinearGradient(colors: s.dark ? [.white, .white] : kind.gradient, startPoint: .topLeading, endPoint: .bottomTrailing)
    }
    private var litFg: Color { s.dark ? Tw.slate900 : .white }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let caption {
                Text(caption).font(.caption.weight(.medium)).foregroundStyle(s.muted).lineLimit(1).padding(.horizontal, 4)
            }
            tile
                .overlay { overlays }
                .overlay(alignment: .topLeading) { groupBadge }
                .overlay(alignment: .topTrailing) { favouriteStar }
                .overlay(alignment: .bottomTrailing) {
                    if let t = scheduleTarget { ScheduleBadge(count: store.scheduleCount(device.id, t.code)).offset(x: 6, y: 6) }
                }
                .contextMenu { menu }
        }
        .sheet(isPresented: $scheduling) {
            if let t = scheduleTarget { ScheduleSheet(store: store, device: device, target: t) }
        }
        .alert("Protected control", isPresented: Binding(get: { confirmValue != nil }, set: { if !$0 { confirmValue = nil } })) {
            Button("Cancel", role: .cancel) {}
            Button("Yes") { if let v = confirmValue { send(v) } }
        } message: {
            Text("“\(fn.name)” is protected. Set it to \(Controls.valueLabel(fn, confirmValue))?")
        }
    }

    // MARK: Tile bodies

    @ViewBuilder private var tile: some View {
        switch fn.type {
        case "Boolean": booleanTile
        case "Enum": wideTile { enumButtons }
        default: wideTile { slider }
        }
    }

    private var booleanTile: some View {
        Button { request(.bool(value?.bool != true)) } label: {
            VStack(alignment: .leading) {
                iconBox(size: 48)
                Spacer(minLength: 8)
                Text(fn.name).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                Text(on ? "On" : "Off").font(.subheadline).foregroundStyle(on ? litFg.opacity(0.9) : s.faint)
            }
            .foregroundStyle(on ? litFg : s.title)
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 140, maxHeight: 140, alignment: .leading)
            .background(background)
            .shadow(color: on && !s.dark ? kind.glow.opacity(0.45) : .clear, radius: 14, y: 6)
        }
        .buttonStyle(PressableStyle())
        .disabled(locked)
        .opacity(locked && !superProtected && !isProtected ? 0.5 : 1)
        .accessibilityLabel("\(fn.name), \(on ? "on" : "off")")
    }

    private func wideTile<C: View>(@ViewBuilder _ control: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                iconBox(size: 44)
                VStack(alignment: .leading, spacing: 1) {
                    Text(fn.name).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                    Text(Controls.valueLabel(fn, sliderValue.map { .number($0) } ?? value))
                        .font(.subheadline).foregroundStyle(on ? litFg.opacity(0.9) : s.faint)
                }
            }
            control()
        }
        .foregroundStyle(on ? litFg : s.title)
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(background)
        .shadow(color: on && !s.dark ? kind.glow.opacity(0.4) : .clear, radius: 14, y: 6)
        .disabled(locked)
    }

    private var enumButtons: some View {
        let options = fn.range ?? []
        return FlowRow(spacing: 8) {
            ForEach(options, id: \.self) { opt in
                let active = value?.string == opt
                Button { request(.string(opt)) } label: {
                    Text(Controls.enumLabel(opt, fn))
                        .font(.subheadline.weight(.semibold))
                        .frame(minWidth: 52).padding(.horizontal, 12).padding(.vertical, 12)
                        .frame(maxWidth: .infinity)
                        .foregroundStyle(enumFg(active))
                        .background(enumBg(active), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(PressableStyle(scale: 0.94))
            }
        }
        .padding(4)
        .background(on ? Color.black.opacity(0.15) : (s.dark ? Color.white.opacity(0.1) : Tw.slate100), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func enumFg(_ active: Bool) -> Color {
        if active { return on ? (s.dark ? .white : Tw.slate900) : s.primaryFg }
        return on ? (s.dark ? Tw.slate700 : .white.opacity(0.85)) : (s.dark ? Tw.slate300 : Tw.slate500)
    }

    private func enumBg(_ active: Bool) -> AnyShapeStyle {
        guard active else { return AnyShapeStyle(Color.clear) }
        if on { return AnyShapeStyle(s.dark ? Tw.slate800 : .white) }
        return AnyShapeStyle(s.primaryBg)
    }

    private var slider: some View {
        let lo = fn.min ?? 0, hi = max(fn.max ?? 100, (fn.min ?? 0) + 1)
        return Slider(value: Binding(get: { sliderValue ?? value?.number ?? lo }, set: { sliderValue = $0 }),
                      in: lo...hi, step: max(fn.step ?? 1, 1)) { editing in
            if !editing, let v = sliderValue { request(.number(v.rounded())) }
        }
        .tint(on ? litFg : Tw.brand500)
    }

    // MARK: Pieces

    private func iconBox(size: CGFloat) -> some View {
        Image(systemName: Controls.symbol(fn, on: on))
            .font(.system(size: size * 0.46, weight: .semibold))
            .foregroundStyle(on ? litFg : (s.dark ? Tw.slate300 : Tw.slate500))
            .frame(width: size, height: size)
            .background(on ? (s.dark ? Tw.slate900.opacity(0.1) : .white.opacity(0.25)) : (s.dark ? .white.opacity(0.1) : Tw.slate200.opacity(0.7)),
                        in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    @ViewBuilder private var background: some View {
        let shape = RoundedRectangle(cornerRadius: 26, style: .continuous)
        if on { shape.fill(lit) } else {
            shape.fill(s.tileOffBg).background(.ultraThinMaterial, in: shape).overlay(shape.stroke(s.tileOffBorder, lineWidth: 1))
        }
    }

    @ViewBuilder private var overlays: some View {
        let shape = RoundedRectangle(cornerRadius: 26, style: .continuous)
        if superProtected {
            VStack(spacing: 6) {
                Image(systemName: "checkmark.shield.fill").font(.system(size: 28)).foregroundStyle(Color(hex: 0x6EE7B7))
                Text("SUPER PROTECTED").font(.system(size: 13, weight: .bold)).tracking(0.5)
                Text("Powers the whole system. Cannot be turned off.").font(.system(size: 11, weight: .medium)).opacity(0.8).multilineTextAlignment(.center)
            }
            .foregroundStyle(.white).padding(12)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Tw.slate900.opacity(0.75), in: shape)
            .allowsHitTesting(false)
            .accessibilityLabel("Super-protected: powers the whole system, cannot be turned off")
        } else if isProtected {
            shape.fill(s.dark ? Tw.slate900.opacity(0.55) : Tw.slate400.opacity(0.5))
                .allowsHitTesting(false)
                .accessibilityLabel("Protected control")
        }
    }

    @ViewBuilder private var groupBadge: some View {
        if store.inGroup(device.id, fn.code) {
            Image(systemName: "link").font(.system(size: 11, weight: .bold)).foregroundStyle(Tw.indigo500)
                .frame(width: 24, height: 24).background(s.dark ? Tw.slate800 : .white, in: Circle())
                .shadow(color: .black.opacity(0.12), radius: 2, y: 1)
                .offset(x: -6, y: -6)
                .accessibilityLabel("In a switch group")
        }
    }

    @ViewBuilder private var favouriteStar: some View {
        if showFavourite {
            Button { Task { await store.toggleFavourite(device.id, fn.code) } } label: {
                Image(systemName: favourite ? "star.fill" : "star")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(favourite ? Tw.amber400 : (s.dark ? Tw.slate500 : Tw.slate400))
                    .frame(width: 32, height: 32)
                    .background(s.dark ? Tw.slate800 : .white, in: Circle())
                    .shadow(color: .black.opacity(0.15), radius: 4, y: 2)
            }
            .buttonStyle(PressableStyle(scale: 0.9))
            .offset(x: 6, y: -6)
            .accessibilityLabel(favourite ? "Remove favourite" : "Add favourite")
        }
    }

    @ViewBuilder private var menu: some View {
        if fn.type == "Boolean" && !locked {
            Button(on ? "Turn off" : "Turn on", systemImage: "power") { request(.bool(!on)) }
        }
        Button(favourite ? "Remove favourite" : "Add favourite", systemImage: favourite ? "star.slash" : "star") {
            Task { await store.toggleFavourite(device.id, fn.code) }
        }
        if scheduleTarget != nil {
            Button("Schedule…", systemImage: "alarm") { scheduling = true }
        }
    }

    // MARK: Commands

    /// Protected controls ask first (admins only reach here); everything else goes straight out.
    private func request(_ v: JSONValue) {
        if let reason = store.block(fn, device, room, newValue: v) {
            store.lastError = reason.message
            return
        }
        if isProtected && store.isAdmin { confirmValue = v; return }
        send(v)
    }

    private func send(_ v: JSONValue) {
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        Task {
            await store.send(device.id, fn.code, v)
            sliderValue = nil
        }
    }
}

/// Wraps children onto new lines when they don't fit (the web's flex-wrap).
struct FlowRow: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews)
        let height = rows.reduce(0) { $0 + $1.height } + spacing * CGFloat(max(rows.count - 1, 0))
        return CGSize(width: proposal.width ?? rows.map(\.width).max() ?? 0, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(width: bounds.width, subviews) {
            // Stretch each item in the row to share the width evenly, like flex-1.
            let each = (bounds.width - spacing * CGFloat(row.items.count - 1)) / CGFloat(row.items.count)
            var x = bounds.minX
            for i in row.items {
                subviews[i].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(width: each, height: row.height))
                x += each + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row { var items: [Int] = []; var width: CGFloat = 0; var height: CGFloat = 0 }

    private func arrange(width: CGFloat, _ subviews: Subviews) -> [Row] {
        var rows: [Row] = [], row = Row()
        for (i, v) in subviews.enumerated() {
            let size = v.sizeThatFits(.unspecified)
            if !row.items.isEmpty && row.width + spacing + size.width > width { rows.append(row); row = Row() }
            row.width += (row.items.isEmpty ? 0 : spacing) + size.width
            row.height = max(row.height, size.height)
            row.items.append(i)
        }
        if !row.items.isEmpty { rows.append(row) }
        return rows
    }
}
