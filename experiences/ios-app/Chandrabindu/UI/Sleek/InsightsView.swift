import SwiftUI

/// Insights (components/Insights.tsx): cached reports per timeframe, admins generate new ones.
struct InsightsView: View {
    @Environment(\.sleek) private var s
    @State private var model: InsightsModel
    let openSettings: () -> Void
    var reloads = 0

    init(store: HomeStore, reloads: Int = 0, openSettings: @escaping () -> Void) {
        self.reloads = reloads
        _model = State(initialValue: InsightsModel(home: store))
        self.openSettings = openSettings
    }

    private var isAdmin: Bool { model.home.isAdmin }

    var body: some View {
        VStack(spacing: 14) {
            if model.index?.available == false {
                unavailable
            } else {
                controls
                if !model.analyses.isEmpty { timeframes }
                if let e = model.error { Text(e).font(.subheadline).foregroundStyle(s.danger).frame(maxWidth: .infinity, alignment: .leading) }
                reportCard
            }
        }
        .frame(maxWidth: 720).frame(maxWidth: .infinity)
        .task(id: reloads) { await model.load() }
    }

    private var unavailable: some View {
        VStack(spacing: 14) {
            EmptyState(symbol: "key.fill",
                       title: !isAdmin ? "No insights yet" : model.index?.hasKey == true ? "AI features are turned off" : "Add an OpenRouter API key",
                       detail: !isAdmin ? "AI features are off. Ask an admin to enable them, then insights will show up here."
                           : model.index?.hasKey == true ? "Insights, Assistant and routine suggestions are disabled. Turn them back on in Settings → AI features."
                           : "Insights uses an LLM (via OpenRouter) to analyze your action logs. Add your key in Settings → AI features to get started.",
                       tint: Tw.brand500)
            if isAdmin { PrimaryButton(title: "Open settings", icon: "gearshape", action: openSettings).frame(maxWidth: 260) }
        }
        .padding(20).glass(s)
    }

    private var controls: some View {
        HStack(spacing: 10) {
            Text(isAdmin ? "Analyze the last" : "Show the last").font(.subheadline).foregroundStyle(s.muted)
            Menu {
                ForEach(InsightsModel.dayOptions, id: \.self) { d in
                    Button(Self.daysText(d)) { Task { await model.select(days: d) } }
                }
            } label: {
                HStack(spacing: 4) { Text(Self.daysText(model.days)); Image(systemName: "chevron.up.chevron.down").font(.caption) }
                    .font(.subheadline.weight(.medium)).foregroundStyle(s.title)
                    .padding(.horizontal, 12).padding(.vertical, 8).glass(s, radius: 12)
            }
            Spacer()
            if isAdmin {
                Button { Task { await model.analyze() } } label: {
                    HStack(spacing: 6) {
                        if model.analyzing { ProgressView().tint(.white) } else { Image(systemName: model.freshForSelected ? "arrow.clockwise" : "sparkles") }
                        Text(model.analyzing ? "Analyzing…" : model.freshForSelected ? "Reanalyze" : "Analyze")
                    }
                    .font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(LinearGradient(colors: [Tw.brand500, Tw.brand400], startPoint: .leading, endPoint: .trailing), in: Capsule())
                }
                .buttonStyle(PressableStyle()).disabled(model.analyzing)
            }
        }
    }

    private var timeframes: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("ANALYZED TIMEFRAMES").font(.caption2.weight(.semibold)).foregroundStyle(s.faint)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(model.analyses) { a in
                        let active = model.current?.key == a.key
                        Button { Task { await model.view(a.key) } } label: {
                            HStack(spacing: 6) {
                                Circle().fill(a.date == model.today ? Tw.emerald500 : Tw.slate300).frame(width: 6, height: 6)
                                Text("Last \(a.days)d · \(Self.shortDate(a.date))")
                            }
                            .font(.caption.weight(.medium)).foregroundStyle(active ? s.title : s.muted)
                            .padding(.horizontal, 12).padding(.vertical, 7)
                            .glass(s, radius: 12, bg: active ? Tw.brand500.opacity(0.15) : nil)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private var reportCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            if model.analyzing || model.viewing {
                HStack(spacing: 8) {
                    ProgressView()
                    Text(model.analyzing ? "Analyzing \(Self.daysText(model.days)) of activity…" : "Loading…")
                }
                .font(.subheadline).foregroundStyle(s.muted).frame(maxWidth: .infinity).padding(.vertical, 60)
            } else if let r = model.current {
                meta(r)
                if let report = r.report {
                    ReportBody(report: report)
                    if !report.recommended.isEmpty { RecommendedList(model: model, routines: report.recommended) }
                } else if let text = r.text, !text.isEmpty {
                    Text(.init(text)).font(.subheadline).foregroundStyle(s.text)
                }
            } else if model.index != nil {
                EmptyState(symbol: "sparkles", title: "No analysis for the last \(Self.daysText(model.days)) today",
                           detail: isAdmin ? "Tap Analyze to generate it, or pick an earlier one above." : "Ask an admin to generate it, or pick an earlier one above.",
                           tint: Tw.brand500)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 60)
            }
        }
        .padding(20).glass(s)
    }

    private func meta(_ r: InsightResult) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(([ "Last \(r.days) days", r.logLines.map { "\($0) log lines" }, r.model, "generated \(Self.shortDate(r.date))" ] as [String?])
                    .compactMap { $0 }.joined(separator: " · "))
                .font(.caption).foregroundStyle(s.faint)
            if r.date != model.today {
                Text("Window has shifted, reanalyze for today").font(.caption.weight(.medium)).foregroundStyle(Tw.amber600)
                    .padding(.horizontal, 8).padding(.vertical, 3).background(Tw.amber400.opacity(0.2), in: Capsule())
            }
        }
    }

    static func daysText(_ d: Int) -> String { d == 1 ? "1 day" : "\(d) days" }

    static func shortDate(_ iso: String) -> String {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX")
        guard let d = f.date(from: iso) else { return iso }
        return d.formatted(.dateTime.day().month(.abbreviated))
    }
}

/// Headline and icon sections; bullets keep the report's **bold** markup.
private struct ReportBody: View {
    @Environment(\.sleek) private var s
    let report: InsightReport

    private static let icons: [String: (String, Color)] = [
        "activity": ("waveform.path.ecg", Tw.indigo500), "device": ("switch.2", Tw.sky500), "room": ("house", Tw.violet500),
        "clock": ("clock", Tw.amber500), "trend": ("chart.line.uptrend.xyaxis", Tw.cyan500), "forecast": ("binoculars", Tw.blue500),
        "good": ("hand.thumbsup", Tw.emerald500), "bad": ("hand.thumbsdown", Tw.rose500), "alert": ("exclamationmark.triangle", Tw.rose500),
        "suggestion": ("lightbulb", Tw.indigo500), "routine": ("wand.and.stars", Tw.fuchsia500), "energy": ("leaf", Tw.emerald500),
        "info": ("info.circle", Tw.slate500),
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if !report.headline.isEmpty {
                Text(.init(report.headline)).font(.body.weight(.medium)).foregroundStyle(s.title)
            }
            ForEach(Array(report.sections.enumerated()), id: \.offset) { _, sec in
                let (icon, tint) = Self.icons[sec.icon] ?? Self.icons["info"]!
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 10) {
                        Image(systemName: icon).font(.system(size: 15, weight: .semibold)).foregroundStyle(s.dark ? Tw.slate200 : tint)
                            .frame(width: 32, height: 32).background((s.dark ? Color.white : tint).opacity(s.dark ? 0.1 : 0.15), in: RoundedRectangle(cornerRadius: 10))
                        Text(sec.title).font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                    }
                    ForEach(Array(sec.bullets.enumerated()), id: \.offset) { _, b in
                        HStack(alignment: .firstTextBaseline, spacing: 10) {
                            Circle().fill(Tw.brand500.opacity(0.7)).frame(width: 6, height: 6)
                            Text(.init(b)).font(.subheadline).foregroundStyle(s.text)
                        }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Suggested routines with one-tap "Create routine" for admins.
private struct RecommendedList: View {
    @Environment(\.sleek) private var s
    let model: InsightsModel
    let routines: [RecommendedRoutine]
    @State private var state: [Int: String] = [:]   // "busy", "done", or the hub's message

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Recommended Routines", systemImage: "wand.and.stars").font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
            ForEach(Array(routines.enumerated()), id: \.offset) { i, r in
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(r.name).font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                            if let d = r.description { Text(d).font(.caption).foregroundStyle(s.muted) }
                        }
                        Spacer()
                        if model.home.isAdmin { createButton(i, r) }
                    }
                    ForEach(Array(r.actions.enumerated()), id: \.offset) { _, a in
                        Text("\(a.deviceName ?? a.deviceId) · \(a.controlName ?? a.code) → \(a.valueLabel ?? a.value.string)")
                            .font(.caption).foregroundStyle(s.muted)
                    }
                    if let msg = state[i], msg != "busy", msg != "done" { Text(msg).font(.caption).foregroundStyle(s.danger) }
                }
                .padding(14).glass(s, radius: 16)
            }
        }
    }

    @ViewBuilder private func createButton(_ i: Int, _ r: RecommendedRoutine) -> some View {
        if state[i] == "done" {
            Label("Created", systemImage: "checkmark").font(.caption.weight(.semibold)).foregroundStyle(Tw.emerald600)
        } else {
            Button {
                state[i] = "busy"
                Task { state[i] = await model.createRoutine(r) ?? "done" }
            } label: {
                HStack(spacing: 4) {
                    if state[i] == "busy" { ProgressView().controlSize(.small) } else { Image(systemName: "plus") }
                    Text("Create routine")
                }
                .font(.caption.weight(.semibold)).foregroundStyle(Tw.brand600)
                .padding(.horizontal, 10).padding(.vertical, 6).background(Tw.brand500.opacity(0.12), in: Capsule())
            }
            .buttonStyle(.plain).disabled(state[i] == "busy")
        }
    }
}
