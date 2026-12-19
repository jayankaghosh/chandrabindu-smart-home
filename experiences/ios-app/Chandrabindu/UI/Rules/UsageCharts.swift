import Charts
import SwiftUI

// The Usage screen's charts (components/sleek/UsageCharts.tsx): one series each, so no legend,
// a recessive grid, and a touch-and-drag readout on every chart.

private let plotHeight: CGFloat = 140

/// "9:40 PM" within two days, else "18 Dec".
private func axisTime(_ d: Date, span: TimeInterval) -> String {
    let f = DateFormatter()
    f.setLocalizedDateFormatFromTemplate(span > 2 * Energy.day ? "d MMM" : "h:mm a")
    return f.string(from: d)
}

private struct Readout: View {
    let text: String
    @Environment(\.sleek) private var s
    var body: some View {
        Text(text).font(.caption).monospacedDigit()
            .foregroundStyle(s.dark ? Tw.slate900 : .white)
            .padding(.horizontal, 8).padding(.vertical, 4)
            .background((s.dark ? Color.white : Tw.slate900).opacity(0.9), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
    }
}

private struct Foot: View {
    let left: String, right: String
    var body: some View {
        HStack { Text(left); Spacer(); Text(right) }.font(.system(size: 11)).foregroundStyle(Tw.slate400)
    }
}

private struct Empty: View {
    @Environment(\.sleek) private var s
    var body: some View {
        Text("Not enough readings in this range yet.").font(.subheadline).foregroundStyle(s.muted)
            .frame(maxWidth: .infinity).padding(.vertical, 24)
    }
}

/// A line over time with a low-high band; `area` fills under the line from zero (watts),
/// otherwise the axis zooms to the data (volts). Points without a value leave a gap.
struct TimeChart: View {
    struct Point: Hashable { let at: Date; let value: Double?; let low: Double?; let high: Double? }
    let points: [Point]
    let unit: String
    var area = false
    let label: String
    /// Spans of time to tint amber (voltage problems).
    var shade: [(start: Date, end: Date)] = []
    @Environment(\.sleek) private var s
    @State private var selected: Date?
    /// The readout stays a moment after the finger lifts, so it isn't hidden under it while dragging.
    @State private var shown: Date?

    /// Points with a value, each tagged with its unbroken run so a gap splits the line.
    private var runs: [(p: Point, run: Int)] {
        var run = 0, out: [(Point, Int)] = []
        for p in points {
            if p.value == nil { run += 1 } else { out.append((p, run)) }
        }
        return out
    }

    private var nearest: Point? {
        guard let shown else { return nil }
        return points.min { abs($0.at.timeIntervalSince(shown)) < abs($1.at.timeIntervalSince(shown)) }
    }

    private func num(_ v: Double) -> String { Energy.number(v) }

    var body: some View {
        if points.count < 2 || !points.contains(where: { $0.value != nil }) {
            Empty()
        } else {
            let line = area ? (s.dark ? Color.white : Tw.amber500) : (s.dark ? Color.white : Tw.sky500)
            let band = area ? (s.dark ? Color.white.opacity(0.1) : Tw.amber400.opacity(0.15)) : (s.dark ? Color.white.opacity(0.15) : Tw.sky400.opacity(0.2))
            let span = points[points.count - 1].at.timeIntervalSince(points[0].at)
            let domain = area ? nil : Energy.voltDomain(points.flatMap { [$0.value, $0.low, $0.high] })
            VStack(spacing: 6) {
                Chart {
                    let first = points[0].at, last = points[points.count - 1].at, sliver = span / 150
                    ForEach(Array(shade.enumerated()), id: \.offset) { _, sp in
                        // At least a sliver, so a few seconds' dip still shows on a week.
                        let b = min(max(sp.end, sp.start.addingTimeInterval(sliver), first.addingTimeInterval(sliver)), last)
                        let a = max(min(sp.start, b.addingTimeInterval(-sliver)), first)
                        RectangleMark(xStart: .value("From", a), xEnd: .value("To", b))
                            .foregroundStyle(s.dark ? Tw.amber300.opacity(0.15) : Tw.amber400.opacity(0.2))
                    }
                    ForEach(runs, id: \.p.at) { item in
                        if let lo = item.p.low, let hi = item.p.high {
                            AreaMark(x: .value("Time", item.p.at), yStart: .value("Low", lo), yEnd: .value("High", hi), series: .value("Run", "band\(item.run)"))
                                .foregroundStyle(band).interpolationMethod(.monotone)
                        }
                    }
                    if area {
                        ForEach(runs, id: \.p.at) { item in
                            AreaMark(x: .value("Time", item.p.at), y: .value(unit, item.p.value ?? 0), series: .value("Run", "fill\(item.run)"))
                                .foregroundStyle(s.dark ? Color.white.opacity(0.2) : Tw.amber400.opacity(0.3)).interpolationMethod(.monotone)
                        }
                    }
                    ForEach(runs, id: \.p.at) { item in
                        LineMark(x: .value("Time", item.p.at), y: .value(unit, item.p.value ?? 0), series: .value("Run", "line\(item.run)"))
                            .foregroundStyle(line).lineStyle(StrokeStyle(lineWidth: 2, lineJoin: .round)).interpolationMethod(.monotone)
                    }
                    if let h = nearest {
                        RuleMark(x: .value("Time", h.at))
                            .foregroundStyle(Tw.slate400.opacity(0.6)).lineStyle(StrokeStyle(lineWidth: 1))
                            .annotation(position: .top, spacing: 4, overflowResolution: .init(x: .fit(to: .chart), y: .disabled)) {
                                Readout(text: readout(h))
                            }
                    }
                }
                .chartYScale(domain: domain ?? (0...niceMax(points.compactMap { $0.high ?? $0.value }.max() ?? 1)))
                .chartXScale(domain: points[0].at...points[points.count - 1].at)
                .chartXAxis(.hidden)
                .chartYAxis {
                    AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { v in
                        AxisGridLine().foregroundStyle(s.dark ? Color.white.opacity(0.1) : Tw.slate400.opacity(0.15))
                        AxisValueLabel { if let d = v.as(Double.self) { Text("\(num(d)) \(unit)").font(.system(size: 10)).foregroundStyle(Tw.slate400) } }
                    }
                }
                .chartXSelection(value: $selected)
                .task(id: selected) {
                    if let selected { shown = selected; return }
                    try? await Task.sleep(for: .seconds(3))
                    if !Task.isCancelled { shown = nil }
                }
                .frame(height: plotHeight)
                .accessibilityLabel(label)
                Foot(left: axisTime(points[0].at, span: span), right: axisTime(points[points.count - 1].at, span: span))
            }
        }
    }

    private func readout(_ h: Point) -> String {
        var t = "\(Energy.stamp(h.at.timeIntervalSince1970 * 1000)) · " + (h.value.map { "\(num($0)) \(unit)" } ?? "no reading")
        if let lo = h.low, let hi = h.high { t += area ? " (peak \(num(hi)) \(unit))" : " (range \(num(lo))–\(num(hi)) \(unit))" }
        return t
    }
}

/// 1, 2, 2.5, 5 or 10 times a power of ten, at or above `v` (niceMax).
func niceMax(_ v: Double) -> Double {
    guard v > 0 else { return 1 }
    let p = pow(10, floor(log10(v)))
    return [1, 2, 2.5, 5, 10].map { $0 * p }.first { $0 >= v } ?? v
}

/// Bars, one per day.
struct DayBars: View {
    let days: [EnergyReport.Day]
    @Environment(\.sleek) private var s
    @State private var selected: String?
    @State private var shown: String?

    var body: some View {
        VStack(spacing: 6) {
            Chart {
                ForEach(days, id: \.date) { d in
                    BarMark(x: .value("Day", d.date), y: .value("kWh", max(d.kwh, niceMax(days.map(\.kwh).max() ?? 0.01) * 0.015)))
                        .foregroundStyle(d.kwh == 0 ? (s.dark ? Color.white.opacity(0.1) : Tw.slate300.opacity(0.4))
                                         : d.date == shown ? (s.dark ? Color.white : Tw.amber600) : (s.dark ? Color.white.opacity(0.7) : Tw.amber400))
                        .cornerRadius(3)
                        .annotation(position: .top, spacing: 4, overflowResolution: .init(x: .fit(to: .chart), y: .disabled)) {
                            if d.date == shown { Readout(text: "\(Energy.dateLabel(d.date)) · \(Energy.number(d.kwh, digits: 2)) kWh") }
                        }
                }
            }
            .chartYScale(domain: 0...niceMax(days.map(\.kwh).max() ?? 0.01))
            .chartXAxis(.hidden)
            .chartYAxis {
                AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { v in
                    AxisGridLine().foregroundStyle(s.dark ? Color.white.opacity(0.1) : Tw.slate400.opacity(0.15))
                    AxisValueLabel { if let d = v.as(Double.self) { Text("\(Energy.number(d, digits: 1)) kWh").font(.system(size: 10)).foregroundStyle(Tw.slate400) } }
                }
            }
            .chartXSelection(value: $selected)
            .task(id: selected) {
                if let selected { shown = selected; return }
                try? await Task.sleep(for: .seconds(3))
                if !Task.isCancelled { shown = nil }
            }
            .frame(height: plotHeight)
            .accessibilityLabel("Units used per day")
            if let first = days.first, let last = days.last { Foot(left: Energy.dateLabel(first.date), right: Energy.dateLabel(last.date)) }
        }
    }
}

/// A strip across the range: green on grid, each power cut amber.
struct PowerStrip: View {
    let from: Double, to: Double
    let cuts: [EnergyReport.PowerCut]
    @Environment(\.sleek) private var s

    var body: some View {
        let span = (to - from) / 1000
        VStack(spacing: 6) {
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    s.dark ? Tw.emerald400.opacity(0.6) : Tw.emerald500.opacity(0.7)
                    ForEach(Array(Energy.strip(from: from, to: to, cuts: cuts).enumerated()), id: \.offset) { _, c in
                        (s.dark ? Tw.amber400 : Tw.amber500)
                            .frame(width: max((c.end - c.start) * g.size.width, 3))
                            .offset(x: min(c.start * g.size.width, g.size.width - 3))
                    }
                }
            }
            .frame(height: 24)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .accessibilityElement().accessibilityLabel("On grid, with \(cuts.count) power \(cuts.count == 1 ? "cut" : "cuts") marked")
            HStack(spacing: 8) {
                Text(axisTime(Date(timeIntervalSince1970: from / 1000), span: span))
                Spacer()
                key(Tw.emerald500, "On grid")
                key(Tw.amber500, "On battery")
                Spacer()
                Text(axisTime(Date(timeIntervalSince1970: to / 1000), span: span))
            }
            .font(.system(size: 11)).foregroundStyle(Tw.slate400)
        }
    }

    private func key(_ c: Color, _ label: String) -> some View {
        HStack(spacing: 4) { RoundedRectangle(cornerRadius: 2).fill(c).frame(width: 8, height: 8); Text(label) }
    }
}

/// Horizontal bars: the most-used switches by time on.
struct TopBars: View {
    let rows: [Usage.TopRow]
    @Environment(\.sleek) private var s

    var body: some View {
        let top = max(rows.map(\.ms).max() ?? 1, 1)
        VStack(spacing: 10) {
            ForEach(rows, id: \.key) { r in
                VStack(spacing: 3) {
                    HStack(spacing: 12) {
                        Text(r.label).lineLimit(1).truncationMode(.tail).foregroundStyle(s.dark ? Tw.slate200 : Tw.slate700)
                        Spacer(minLength: 0)
                        Text(r.sub).monospacedDigit().foregroundStyle(s.muted).layoutPriority(1)
                    }
                    .font(.subheadline)
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(s.dark ? Color.white.opacity(0.1) : Tw.slate300.opacity(0.3))
                            Capsule().fill(s.dark ? Color.white.opacity(0.8) : Tw.emerald500).frame(width: max(r.ms / top, 0.01) * g.size.width)
                        }
                    }
                    .frame(height: 8)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}
