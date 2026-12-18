import SwiftUI

/// GET /api/usage shapes and formatting (components/sleek/SleekUsage.tsx).
enum Usage {
    struct Control: Decodable, Hashable { let code: String; let name: String; let protected: Bool; let onMs: Double; let offMs: Double; let toggles: Int; let hasData: Bool }
    struct Device: Decodable, Hashable { let id: String; let name: String; let controls: [Control] }
    struct RoomUsage: Decodable, Hashable, Identifiable { let id: String; let name: String; let devices: [Device] }
    struct Response: Decodable { let rooms: [RoomUsage] }

    static func duration(_ ms: Double) -> String {
        let s = Int((ms / 1000).rounded())
        let h = s / 3600, m = (s % 3600) / 60
        if h > 0 { return "\(h)h \(m)m" }
        if m > 0 { return "\(m)m" }
        return "\(s)s"
    }
}

/// One screen for a range: power used through the mains plug and what it cost, power cuts,
/// the billing cycle, and on/off time per switch.
struct UsageView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    var reloads = 0
    @State private var range = "1d"
    @State private var customFrom = Date().addingTimeInterval(-6 * Energy.day)
    @State private var customTo = Date()
    @State private var energy: EnergyReport?
    @State private var rooms: [Usage.RoomUsage]?
    @State private var loaded = false
    @State private var error: String?

    private var span: (from: Date, to: Date) { Energy.span(range: range, customFrom: customFrom, customTo: customTo) }
    private var spanDays: Double { max(span.to.timeIntervalSince(span.from) / Energy.day, 1.0 / 24) }
    /// Reload whenever the range or a custom date changes.
    private var key: String {
        range == "custom" ? "custom \(Calendar.current.startOfDay(for: customFrom)) \(Calendar.current.startOfDay(for: customTo))" : range
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Energy.ranges, id: \.key) { r in chip(r.label, key: r.key) }
                    chip("Custom", key: "custom")
                }
            }
            if range == "custom" {
                VStack(spacing: 8) {
                    DatePicker("From", selection: $customFrom, in: ...Date(), displayedComponents: .date)
                    DatePicker("To", selection: $customTo, in: ...Date(), displayedComponents: .date)
                }
                .padding(14).glass(s, radius: 20)
            }
            if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
            if !loaded {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 50)
            } else {
                if let energy, let r = energy.range { powerUsed(energy, r) }
                if let energy {
                    cuts(energy)
                    cycle(energy)
                }
                switches
            }
        }
        .task(id: key) {
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(60))
            }
        }
        .onChange(of: reloads) { Task { await load() } }
    }

    // MARK: Cards

    private func powerUsed(_ e: EnergyReport, _ r: EnergyReport.Range) -> some View {
        card {
            heading("Power used")
            FlowRow(spacing: 16) {
                stat("Used", Energy.kwh(r.units))
                stat("Cost", Energy.rupees(r.bill.total))
                if spanDays >= 2 { stat("Per day", Energy.kwh(r.units / spanDays)) }
            }
            Text(note(e, r)).font(.caption).foregroundStyle(s.muted)
            if spanDays >= 2, let first = r.days.first, let last = r.days.last {
                let top = max(r.days.map(\.kwh).max() ?? 0, 0.01)
                HStack(alignment: .bottom, spacing: 3) {
                    ForEach(r.days, id: \.date) { d in
                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .fill(d.kwh > 0
                                  ? AnyShapeStyle(LinearGradient(colors: s.dark ? [.white.opacity(0.7), .white] : [Tw.amber500, Tw.amber300], startPoint: .bottom, endPoint: .top))
                                  : AnyShapeStyle((s.dark ? Color.white.opacity(0.1) : Tw.slate300.opacity(0.4))))
                            .frame(maxWidth: .infinity)
                            .frame(height: max(d.kwh / top * 112, 2))
                    }
                }
                .frame(height: 112, alignment: .bottom)
                .padding(.top, 8)
                .accessibilityElement().accessibilityLabel("Units per day")
                HStack {
                    Text(Energy.dateLabel(first.date))
                    Spacer()
                    Text(Energy.dateLabel(last.date))
                }
                .font(.system(size: 11)).foregroundStyle(Tw.slate400)
            }
        }
    }

    private func note(_ e: EnergyReport, _ r: EnergyReport.Range) -> String {
        var text = r.bill.free
            ? "Within the free units for this many days."
            : "Energy \(Energy.rupees(r.bill.energy)) · fixed \(Energy.rupees(r.bill.fixed)) · tax \(Energy.rupees(r.bill.tax)), with the monthly fixed charge counted for \(spanDays < 1 ? "\(Int((spanDays * 24).rounded())) hours" : "\(Int(spanDays.rounded())) of 30 days")."
        if let since = e.recordingSince, since > span.from.timeIntervalSince1970 * 1000 {
            text += " Recording started \(Energy.stamp(since)), so earlier time shows nothing."
        }
        text += e.isMains
            ? " Measured by the mains plug feeding the inverter: backed-up circuits plus battery charging, not loads wired straight to the board."
            : " Measured by the first power-monitoring plug; choose the mains plug in Settings to track the house supply."
        return text
    }

    private func cuts(_ e: EnergyReport) -> some View {
        let from = span.from.timeIntervalSince1970 * 1000, to = span.to.timeIntervalSince1970 * 1000
        let list = e.cuts.filter { $0.start >= from && $0.start < to }
        let total = list.reduce(0) { $0 + $1.minutes }
        return card {
            Label { heading("Power cuts") } icon: { Image(systemName: "battery.100percent.bolt").font(.system(size: 12)).foregroundStyle(Tw.slate400) }
            if list.isEmpty {
                Label { Text("None recorded in this range.") } icon: { Image(systemName: "bolt.fill").foregroundStyle(Tw.emerald500) }
                    .font(.subheadline).foregroundStyle(s.muted)
            } else {
                Text("\(list.count) \(list.count == 1 ? "cut" : "cuts"), \(Energy.minutes(total)) on the inverter in total.")
                    .font(.subheadline).foregroundStyle(s.text)
                ForEach(list.prefix(8), id: \.start) { c in
                    HStack {
                        Text(Energy.stamp(c.start))
                        Spacer()
                        Text(Energy.minutes(c.minutes))
                    }
                    .font(.subheadline).monospacedDigit().foregroundStyle(s.muted)
                }
            }
        }
    }

    private func cycle(_ e: EnergyReport) -> some View {
        card {
            heading("This billing cycle · \(Energy.dateLabel(e.cycle.start)) to \(Energy.dateLabel(e.cycle.end))")
            FlowRow(spacing: 16) {
                stat("Bill so far", Energy.rupees(e.cycle.bill.total), sub: Energy.kwh(e.cycle.units), size: 22)
                stat("At this rate, full cycle", Energy.rupees(e.cycle.projectedBill.total), sub: Energy.kwh(e.cycle.projectedUnits), size: 22)
            }
            Text("Rates from Settings › Electricity tariff.").font(.caption).foregroundStyle(s.muted)
        }
    }

    @ViewBuilder private var switches: some View {
        heading("Switches, on and off time").padding(.horizontal, 4)
        if let rooms, !rooms.isEmpty {
            ForEach(rooms) { room in
                VStack(alignment: .leading, spacing: 8) {
                    Text(room.name.uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.6).foregroundStyle(s.faint).padding(.horizontal, 4)
                    ForEach(room.devices, id: \.id) { d in
                        ForEach(d.controls, id: \.code) { c in row(d, c) }
                    }
                }
            }
        } else {
            Text("No switch activity for this range yet. History records going forward once the gateway is running.")
                .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center)
                .frame(maxWidth: .infinity).padding(.vertical, 30)
        }
    }

    // MARK: Pieces

    private func card<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8, content: content)
            .padding(16).frame(maxWidth: .infinity, alignment: .leading).glass(s, radius: 22)
    }

    private func heading(_ text: String) -> some View {
        Text(text.uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.6).foregroundStyle(Tw.slate400)
    }

    private func stat(_ label: String, _ value: String, sub: String? = nil, size: CGFloat = 28) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(label).font(.subheadline).foregroundStyle(s.muted)
            Text(value).font(.system(size: size, weight: .semibold)).monospacedDigit().foregroundStyle(s.title).lineLimit(1).minimumScaleFactor(0.7)
            if let sub { Text(sub).font(.subheadline).monospacedDigit().foregroundStyle(s.muted) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func chip(_ label: String, key: String) -> some View {
        let active = range == key
        return Button { range = key } label: {
            Text(label).font(.subheadline.weight(.medium))
                .foregroundStyle(active ? (s.dark ? Tw.slate900 : .white) : (s.dark ? Tw.slate300 : Tw.slate600))
                .padding(.horizontal, 14).padding(.vertical, 7)
                .background(active ? (s.dark ? Color.white : Tw.slate900) : s.chipBg, in: Capsule())
                .overlay(Capsule().stroke(active ? .clear : s.glassBorder))
        }
        .buttonStyle(PressableStyle(scale: 0.95))
    }

    private func row(_ d: Usage.Device, _ c: Usage.Control) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 4) {
                Text("\(d.name) · \(c.name)").font(.subheadline.weight(.semibold)).foregroundStyle(s.title).lineLimit(2)
                if c.protected { Text("[P]").font(.caption).foregroundStyle(Tw.amber500) }
            }
            HStack(spacing: 12) {
                Text(c.hasData ? "\(c.toggles) toggle\(c.toggles == 1 ? "" : "s")" : "no activity recorded").font(.caption).foregroundStyle(s.muted)
                Spacer()
                Label(Usage.duration(c.onMs), systemImage: "power").font(.subheadline.weight(.medium))
                    .foregroundStyle(s.dark ? Tw.emerald400 : Tw.emerald600)
                Text("off \(Usage.duration(c.offMs))").font(.subheadline).foregroundStyle(s.faint)
            }
        }
        .padding(.horizontal, 16).padding(.vertical, 12).glass(s, radius: 16)
    }

    private func load() async {
        guard let client = store.client else { return }
        let (from, to) = span
        let q = "from=\(Int(from.timeIntervalSince1970 * 1000))&to=\(Int(to.timeIntervalSince1970 * 1000))"
        do {
            async let e: EnergyResponse = client.get("/api/energy?\(q)", timeout: 30)
            async let u: Usage.Response = client.get("/api/usage?\(q)", timeout: 30)
            let (er, ur) = try await (e, u)
            energy = er.report
            rooms = ur.rooms
            error = nil
        } catch {
            if error is CancellationError { return }
            store.handleTransport(error)
            self.error = "Couldn't load usage."
        }
        loaded = true
    }
}
