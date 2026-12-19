import SwiftUI

/// GET /api/usage shapes and formatting (components/sleek/SleekUsage.tsx).
enum Usage {
    struct Control: Decodable, Hashable { let code: String; let name: String; let protected: Bool; let onMs: Double; let offMs: Double; let toggles: Int; let hasData: Bool }
    struct Device: Decodable, Hashable { let id: String; let name: String; let controls: [Control] }
    struct RoomUsage: Decodable, Hashable, Identifiable { let id: String; let name: String; let devices: [Device] }
    struct Response: Decodable { let rooms: [RoomUsage] }

    struct TopRow: Hashable { let key: String; let label: String; let ms: Double; let sub: String }

    /// The switches on longest in the range, most first (idle ones left out).
    static func topSwitches(_ rooms: [RoomUsage], limit: Int = 8) -> [TopRow] {
        rooms.flatMap { room in room.devices.flatMap { d in d.controls.map { c in
            TopRow(key: "\(d.id):\(c.code)", label: "\(room.name) · \(d.name) · \(c.name)", ms: c.onMs, sub: "\(duration(c.onMs)) on · \(c.toggles)×")
        } } }
        .filter { $0.ms > 0 }
        .sorted { $0.ms > $1.ms }
        .prefix(limit).map { $0 }
    }

    static func duration(_ ms: Double) -> String {
        let s = Int((ms / 1000).rounded())
        let h = s / 3600, m = (s % 3600) / 60
        if h > 0 { return "\(h)h \(m)m" }
        if m > 0 { return "\(m)m" }
        return "\(s)s"
    }
}

/// One screen for a range, as charts: power used and its cost, power cuts, wattage and voltage
/// over time, units per day, the billing cycle, and the most-used switches (every switch on request).
struct UsageView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    var reloads = 0
    @State private var range = "1d"
    @State private var customFrom = Date().addingTimeInterval(-6 * Energy.day)
    @State private var customTo = Date()
    @State private var energy: EnergyReport?
    @State private var hubDown: [HubOutage]?
    @State private var quality: [QualityEvent]?
    @State private var cost: SwitchCostReport?
    @State private var rooms: [Usage.RoomUsage]?
    @State private var loaded = false
    @State private var error: String?
    @State private var allCuts = false
    @State private var allSwitches = false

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
                if let energy, let r = energy.range { rangeCards(energy, r) }
                if let hubDown { hubCard(hubDown) }
                if let energy { cycle(energy) }
                if let cost { costCard(cost) }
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

    @ViewBuilder private func rangeCards(_ e: EnergyReport, _ r: EnergyReport.Range) -> some View {
        let cuts = r.power?.cuts ?? []
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
            tile("Used", Energy.kwh(r.units), spanDays >= 2 ? "\(Energy.kwh(r.units / spanDays)) a day" : nil)
            tile("Cost", Energy.rupees(r.bill.total), r.bill.free ? "within free units"
                 : "energy \(Energy.rupees(r.bill.energy)) · fixed \(Energy.rupees(r.bill.fixed)) · tax \(Energy.rupees(r.bill.tax))")
            if let p = r.power {
                tile("On battery", Energy.hm(p.batterySec), "on grid \(Energy.hm(p.gridSec))")
                tile("Power cuts", "\(cuts.count)", cuts.isEmpty ? "none" : "longest \(Energy.minutes(p.longestMin))")
            }
        }
        if r.power != nil { cutsCard(cuts) }
        if let series = r.series {
            card {
                heading("Wattage over time").padding(.bottom, 6)
                TimeChart(points: series.map { .init(at: date($0.at), value: $0.w, low: $0.w, high: $0.maxW) }, unit: "W", area: true,
                          label: "Average power over time, with peaks")
            }
            card {
                heading("Voltage over time").padding(.bottom, 6)
                TimeChart(points: series.map { .init(at: date($0.at), value: $0.v, low: $0.minV, high: $0.maxV) }, unit: "V",
                          label: "Average voltage over time, with its range",
                          shade: (quality ?? []).map { (date($0.start), date($0.end)) })
            }
        }
        if let quality { qualityCard(quality) }
        if spanDays >= 2, !r.days.isEmpty {
            card {
                heading("Units per day").padding(.bottom, 6)
                DayBars(days: r.days)
            }
        }
        Text(note(e)).font(.caption).foregroundStyle(s.muted).padding(.horizontal, 4)
    }

    private func date(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }

    private func note(_ e: EnergyReport) -> String {
        var text = e.isMains
            ? "Measured by the mains plug feeding the inverter: backed-up circuits plus battery charging, not loads wired straight to the board."
            : "Measured by the first power-monitoring plug; choose the mains plug in Settings to track the house supply."
        if let since = e.recordingSince, since > span.from.timeIntervalSince1970 * 1000 {
            text += " Recording started \(Energy.stamp(since)), so earlier time shows nothing."
        }
        return text
    }

    private func cutsCard(_ cuts: [EnergyReport.PowerCut]) -> some View {
        card {
            Label { heading("Power cuts") } icon: { Image(systemName: "battery.100percent.bolt").font(.system(size: 12)).foregroundStyle(Tw.slate400) }
                .padding(.bottom, 4)
            PowerStrip(from: span.from.timeIntervalSince1970 * 1000, to: span.to.timeIntervalSince1970 * 1000, cuts: cuts)
            if cuts.isEmpty {
                Label { Text("No power cuts recorded in this range.") } icon: { Image(systemName: "bolt.fill").foregroundStyle(Tw.emerald500) }
                    .font(.subheadline).foregroundStyle(s.muted).padding(.top, 4)
            } else {
                Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 6) {
                    GridRow {
                        Text("Power went"); Text("Came back")
                        Text("On battery").gridColumnAlignment(.trailing)
                    }
                    .font(.caption.weight(.medium)).foregroundStyle(Tw.slate400)
                    ForEach(allCuts ? cuts : Array(cuts.prefix(6)), id: \.start) { c in
                        Divider().overlay(s.dark ? Color.white.opacity(0.1) : Tw.slate400.opacity(0.15))
                        GridRow {
                            Text(Energy.stamp(c.start))
                            if let end = c.end { Text(Energy.stamp(end)) } else { Text("still out").foregroundStyle(s.dark ? Tw.amber400 : Tw.amber600) }
                            Text(Energy.minutes(c.minutes))
                        }
                        .font(.subheadline).monospacedDigit().foregroundStyle(s.text).lineLimit(1).minimumScaleFactor(0.75)
                    }
                }
                .padding(.top, 6)
                if cuts.count > 6 {
                    Button(allCuts ? "Show fewer" : "Show all \(cuts.count)") { allCuts.toggle() }
                        .font(.subheadline.weight(.medium)).foregroundStyle(s.dark ? Tw.slate300 : Tw.slate600).padding(.top, 2)
                }
            }
        }
    }

    private func hubCard(_ list: [HubOutage]) -> some View {
        card {
            heading("Hub downtime")
            Text("When the hub computer itself was off (its power went or it shut down). Nothing was switched or recorded meanwhile.")
                .font(.caption).foregroundStyle(s.muted).padding(.bottom, 2)
            if list.isEmpty {
                Text("The hub stayed on through this range.").font(.subheadline).foregroundStyle(s.muted)
            } else {
                Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 6) {
                    GridRow {
                        Text("Went down"); Text("Back on")
                        Text("Off for").gridColumnAlignment(.trailing)
                    }
                    .font(.caption.weight(.medium)).foregroundStyle(Tw.slate400)
                    ForEach(list, id: \.down) { o in
                        Divider().overlay(s.dark ? Color.white.opacity(0.1) : Tw.slate400.opacity(0.15))
                        GridRow {
                            Text(Energy.stamp(o.down)); Text(Energy.stamp(o.up)); Text(Energy.minutes(o.minutes))
                        }
                        .font(.subheadline).monospacedDigit().foregroundStyle(s.text).lineLimit(1).minimumScaleFactor(0.75)
                    }
                }
                .padding(.top, 4)
            }
        }
    }

    /// Mains voltage problems in the range, newest first (PowerQualityList.tsx).
    private func qualityCard(_ list: [QualityEvent]) -> some View {
        card {
            heading("Power quality").padding(.bottom, 4)
            if list.isEmpty {
                Label { Text("No voltage problems in this range.") } icon: { Image(systemName: "bolt.fill").foregroundStyle(Tw.emerald500) }
                    .font(.subheadline).foregroundStyle(s.muted)
            } else {
                Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 6) {
                    GridRow {
                        Text("Problem"); Text("Started"); Text("Lasted")
                        Text("Worst").gridColumnAlignment(.trailing)
                    }
                    .font(.caption.weight(.medium)).foregroundStyle(Tw.slate400)
                    ForEach(list, id: \.self) { e in
                        Divider().overlay(s.dark ? Color.white.opacity(0.1) : Tw.slate400.opacity(0.15))
                        GridRow {
                            Text(e.label); Text(Energy.stamp(e.start)); Text(e.lasted); Text("\(Int(e.extremeV.rounded())) V")
                        }
                        .font(.subheadline).monospacedDigit().foregroundStyle(s.text).lineLimit(1).minimumScaleFactor(0.7)
                    }
                }
            }
        }
    }

    /// "By switch": what each switch used and cost in the range, by room (SleekSwitchCost.tsx).
    private func costCard(_ r: SwitchCostReport) -> some View {
        let anyLearning = r.rooms.contains { $0.switches.contains(where: \.learning) }
        let anyFan = r.rooms.contains { $0.switches.contains(where: \.averaged) }
        let line = s.dark ? Color.white.opacity(0.1) : Tw.slate400.opacity(0.15)
        return card {
            Label { heading("By switch") } icon: { Image(systemName: "bolt").font(.system(size: 12)).foregroundStyle(Tw.slate400) }
            if r.rooms.isEmpty {
                Text("No switch was on in this range, or history isn't recorded yet.").font(.subheadline).foregroundStyle(s.muted)
            } else {
                Text("Smart switches \(Energy.kwh(r.switchesKwh)) · \(SwitchCost.rupees(r.switchesCost))").font(.subheadline).foregroundStyle(s.muted)
                ForEach(r.rooms) { room in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(room.name).lineLimit(1)
                            Spacer()
                            Text("\(Energy.kwh(room.kwh)) · \(SwitchCost.rupees(room.cost))").monospacedDigit()
                        }
                        .font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                        ForEach(room.switches, id: \.self) { sw in
                            Divider().overlay(line)
                            HStack(alignment: .top) {
                                VStack(alignment: .leading, spacing: 1) {
                                    Text("\(sw.deviceName) · \(sw.name)").font(.subheadline).foregroundStyle(s.text).lineLimit(1)
                                    Text(costNote(sw)).font(.caption).foregroundStyle(s.muted)
                                }
                                Spacer(minLength: 8)
                                if sw.watts == nil {
                                    Text("–").font(.subheadline).foregroundStyle(Tw.slate400)
                                } else {
                                    VStack(alignment: .trailing, spacing: 1) {
                                        Text(SwitchCost.rupees(sw.cost)).font(.subheadline).foregroundStyle(s.text)
                                        Text(Energy.kwh(sw.kwh)).font(.caption).foregroundStyle(s.muted)
                                    }
                                    .monospacedDigit()
                                }
                            }
                        }
                    }
                    .padding(.top, 6)
                }
            }
            if let other = r.other {
                Divider().overlay(s.dark ? Color.white.opacity(0.15) : Tw.slate400.opacity(0.25)).padding(.top, 6)
                HStack(alignment: .firstTextBaseline) {
                    Text("Other (not a smart switch)")
                    Spacer()
                    Text("\(Energy.kwh(other.kwh)) · \(SwitchCost.rupees(other.cost))").monospacedDigit()
                }
                .font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
            }
            Text("Wattage is learned from the mains plug each time a switch changes, at \(SwitchCost.rupees(r.rate)) a unit (energy and tax)."
                 + (anyLearning ? " Learning means fewer than 5 clean readings so far, so the figure may still move." : "")
                 + (anyFan ? " A fan speed with no reading yet uses the fan's average wattage." : "")
                 + " Fan time counts from when fan speeds started being recorded.")
                .font(.caption).foregroundStyle(s.muted).padding(.top, 4)
        }
    }

    private func costNote(_ sw: SwitchCostReport.Line) -> String {
        var t = "\(SwitchCost.duration(sw.onMs)) on · " + (sw.watts.map { "≈ \(Int($0.rounded())) W" } ?? "wattage not known yet")
        if sw.learning && sw.watts != nil { t += " · learning" }
        if sw.averaged { t += " · fan average" }
        return t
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
        let top = Usage.topSwitches(rooms ?? [])
        card {
            heading("Most used switches").padding(.bottom, 4)
            if top.isEmpty {
                Text("No switch was on in this range, or history isn't recorded yet.").font(.subheadline).foregroundStyle(s.muted)
            } else {
                TopBars(rows: top)
            }
            if let rooms, !rooms.isEmpty {
                Button { withAnimation(.snappy) { allSwitches.toggle() } } label: {
                    Label(allSwitches ? "Hide switch details" : "Every switch, in detail", systemImage: allSwitches ? "chevron.up" : "chevron.down")
                        .font(.subheadline.weight(.medium)).foregroundStyle(s.dark ? Tw.slate300 : Tw.slate600)
                }
                .padding(.top, 6)
            }
        }
        if allSwitches {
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
    }

    // MARK: Pieces

    private func card<C: View>(@ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 8, content: content)
            .padding(16).frame(maxWidth: .infinity, alignment: .leading).glass(s, radius: 22)
    }

    private func heading(_ text: String) -> some View {
        Text(text.uppercased()).font(.system(size: 13, weight: .semibold)).tracking(0.6).foregroundStyle(Tw.slate400)
    }

    private func tile(_ label: String, _ value: String, _ note: String?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.subheadline).foregroundStyle(s.muted)
            Text(value).font(.system(size: 22, weight: .semibold)).monospacedDigit().foregroundStyle(s.title).lineLimit(1).minimumScaleFactor(0.7)
            if let note { Text(note).font(.caption).foregroundStyle(s.muted).fixedSize(horizontal: false, vertical: true) }
            Spacer(minLength: 0)
        }
        .padding(16).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).glass(s, radius: 22)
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
            // Optional: an older hub without it, or a failure, just leaves the card out.
            async let c: SwitchCostReport? = try? client.get("/api/switch-cost?\(q)", timeout: 30)
            let (er, ur) = try await (e, u)
            energy = er.report
            hubDown = er.hubDown
            quality = er.quality
            cost = await c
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
