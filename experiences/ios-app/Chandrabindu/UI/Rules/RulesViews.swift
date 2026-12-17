import SwiftUI
import UIKit

/// Empty-state block used by the list screens.
struct EmptyState: View {
    @Environment(\.sleek) private var s
    let symbol: String
    let title: String
    var detail: String?
    var tint: Color?

    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: symbol).font(.system(size: 30, weight: .semibold))
                .foregroundStyle(tint ?? s.faint)
                .frame(width: 72, height: 72)
                .background((tint ?? s.faint).opacity(0.15), in: Circle())
            Text(title).font(.headline).foregroundStyle(s.title)
            if let detail { Text(detail).font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center).frame(maxWidth: 320) }
        }
        .frame(maxWidth: .infinity).padding(.vertical, 48)
    }
}

/// The big Run button with a result line that fades back to "Run".
struct RunButton: View {
    let busy: Bool
    let result: (text: String, ok: Bool)?
    let action: () -> Void

    var body: some View {
        PrimaryButton(title: result?.text ?? "Run",
                      icon: result == nil ? "play.fill" : (result!.ok ? "checkmark" : "exclamationmark.circle"),
                      busy: busy, action: action)
    }
}

/// Small uppercase heading + chips, for WHEN / IF / THEN.
struct RuleSection: View {
    @Environment(\.sleek) private var s
    let heading: String
    let tint: Color
    let lines: [String]

    var body: some View {
        if !lines.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text(heading.uppercased()).font(.system(size: 11, weight: .semibold)).tracking(0.6).foregroundStyle(tint)
                FlowLeft(spacing: 6) {
                    ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                        Text(line).font(.subheadline).foregroundStyle(s.dark ? Tw.slate200 : Tw.slate700)
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(s.chipBg, in: Capsule())
                    }
                }
            }
        }
    }
}

/// Left-aligned wrapping row (chips keep their natural width).
struct FlowLeft: Layout {
    var spacing: CGFloat = 6
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, maxX: CGFloat = 0
        for v in subviews {
            let size = v.sizeThatFits(ProposedViewSize(width: width, height: nil))
            if x > 0 && x + size.width > width { x = 0; y += row + spacing; row = 0 }
            x += size.width + spacing; row = max(row, size.height); maxX = max(maxX, x - spacing)
        }
        return CGSize(width: proposal.width ?? maxX, height: y + row)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, row: CGFloat = 0
        for v in subviews {
            let size = v.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil))
            if x > bounds.minX && x + size.width > bounds.maxX { x = bounds.minX; y += row + spacing; row = 0 }
            v.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(width: min(size.width, bounds.width), height: size.height))
            x += size.width + spacing; row = max(row, size.height)
        }
    }
}

private let cardColumns = [GridItem(.adaptive(minimum: 300), spacing: 14)]

// MARK: - Favourites

struct FavouritesView: View {
    let store: HomeStore

    var body: some View {
        let entries = store.rooms.flatMap { room in
            room.devices.filter { $0.bluetooth != true }.flatMap { d in
                d.functions.filter { Controls.controllable.contains($0.type) && store.isFavourite(d.id, $0.code) }
                    .map { (room: room, device: d, fn: $0) }
            }
        }
        if entries.isEmpty {
            EmptyState(symbol: "star", title: "No favourites yet",
                       detail: "Open a room and tap the star on any switch to pin it here.", tint: Tw.amber500)
        } else {
            TileGrid(items: entries.map { FavItem(room: $0.room, device: $0.device, fn: $0.fn) }, wide: { $0.fn.type != "Boolean" }) { e in
                ControlTile(store: store, fn: e.fn, device: e.device, room: e.room,
                            caption: "\(e.device.name) · \(e.room.name)\(e.room.isBlocked ? " · 🔒" : "")")
            }
        }
    }

    struct FavItem: Identifiable {
        let room: Room, device: UiDevice, fn: DeviceFunction
        var id: String { device.id + "::" + fn.code }
    }
}

// MARK: - Routines

struct RoutinesView: View {
    @Environment(\.sleek) private var s
    let rules: RulesStore
    @State private var busy: String?
    @State private var results: [String: (text: String, ok: Bool)] = [:]
    @State private var builder: BuilderTarget<EnrichedRoutine>?
    @State private var deleting: EnrichedRoutine?
    @State private var deleteError: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if rules.home.canEdit {
                PrimaryButton(title: "New routine", icon: "plus") { builder = .init(mode: .create, item: nil) }.frame(maxWidth: 260)
                ImportButton(rules: rules, kind: "routine")
            }
            if !rules.loaded { ProgressView().frame(maxWidth: .infinity).padding(.top, 60) }
            else if rules.routines.isEmpty { EmptyState(symbol: "wand.and.stars", title: "No routines yet") }
            else {
                LazyVGrid(columns: cardColumns, spacing: 14) {
                    ForEach(rules.routines) { r in card(r) }
                }
            }
        }
        .fullScreenCover(item: $builder) { RoutineBuilder(rules: rules, target: $0) }
        .confirmationDialog("Delete routine \"\(deleting?.name ?? "")\"?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { r in
            Button("Delete", role: .destructive) { Task { deleteError = await rules.deleteRoutine(r.id) } }
        }
        .alert("Couldn't delete", isPresented: Binding(get: { deleteError != nil }, set: { if !$0 { deleteError = nil } })) {} message: { Text(deleteError ?? "") }
    }

    private func card(_ r: EnrichedRoutine) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(r.name).font(.title3.weight(.semibold)).foregroundStyle(s.title)
                    Text("\(r.actions.count) action\(r.actions.count == 1 ? "" : "s")").font(.subheadline).foregroundStyle(s.muted)
                }
                Spacer()
                if rules.home.canEdit {
                    CardEditActions(name: r.name, export: (rules, "routine", r.id), onEdit: { builder = .init(mode: .edit, item: r) },
                                    onDuplicate: { builder = .init(mode: .duplicate, item: r) }, onDelete: { deleting = r })
                }
            }
            RuleSection(heading: "Then", tint: s.dark ? Tw.emerald400 : Tw.emerald600,
                        lines: r.actions.prefix(6).map { "\($0.controlName ?? $0.code) → \($0.valueLabel ?? "")" }
                            + (r.actions.count > 6 ? ["+\(r.actions.count - 6) more"] : []))
            RunButton(busy: busy == r.id, result: results[r.id]) { run(r) }
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading).glass(s)
    }

    private func run(_ r: EnrichedRoutine) {
        busy = r.id
        Task {
            let text = await rules.runRoutine(r.id)
            busy = nil
            results[r.id] = (text, text != "Failed")
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            results[r.id] = nil
        }
    }
}

// MARK: - Automations

struct AutomationsView: View {
    @Environment(\.sleek) private var s
    let rules: RulesStore
    @State private var busy: String?
    @State private var target: RuleTarget?
    @State private var deleting: RuleDeletion?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if rules.home.canEdit {
                PrimaryButton(title: "New automation", icon: "plus") { target = RuleTarget(model: .init(mode: .automation)) }.frame(maxWidth: 260)
                ImportButton(rules: rules, kind: "automation")
            }
            if !rules.loaded { ProgressView().frame(maxWidth: .infinity).padding(.top, 60) }
            else if rules.automations.isEmpty { EmptyState(symbol: "bolt", title: "No automations yet") }
            else {
                LazyVGrid(columns: cardColumns, spacing: 14) {
                    ForEach(rules.automations) { a in card(a) }
                }
            }
        }
        .ruleEditing(rules: rules, target: $target, deleting: $deleting)
    }

    private func card(_ a: Automation) -> some View {
        let text = rules.text
        let triggers = a.conditions.filter(\.isTrigger).map(text.describe)
        let guards = a.conditions.filter { !$0.isTrigger }.map(text.describe)
        return VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(a.name).font(.title3.weight(.semibold)).foregroundStyle(s.title).lineLimit(2)
                    Text(a.enabled ? "Active" : "Disabled").font(.caption.weight(.medium)).foregroundStyle(s.faint)
                }
                Spacer()
                Button {
                    busy = a.id
                    Task { await rules.setAutomationEnabled(a.id, !a.enabled); busy = nil }
                } label: {
                    Group {
                        if busy == a.id { ProgressView() } else { Image(systemName: "power").font(.system(size: 17, weight: .semibold)) }
                    }
                    .foregroundStyle(a.enabled ? (s.dark ? Tw.emerald400 : Tw.emerald600) : Tw.slate500)
                    .frame(width: 44, height: 44)
                    .background(a.enabled ? (s.dark ? Color.white.opacity(0.1) : Tw.emerald500.opacity(0.15)) : (s.dark ? Color.white.opacity(0.1) : Tw.slate200.opacity(0.7)),
                                in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(PressableStyle())
                .disabled(!rules.home.isAdmin || busy == a.id)
                .opacity(rules.home.isAdmin ? 1 : 0.4)
                .accessibilityLabel(a.enabled ? "Disable \(a.name)" : "Enable \(a.name)")
            }
            if rules.home.canEdit {
                CardEditActions(name: a.name, export: (rules, "automation", a.id),
                                onEdit: { target = RuleTarget(model: .init(automation: a, duplicate: false)) },
                                onDuplicate: { target = RuleTarget(model: .init(automation: a, duplicate: true)) },
                                onDelete: { deleting = RuleDeletion(id: a.id, name: a.name, mode: .automation) })
            }
            VStack(alignment: .leading, spacing: 10) {
                RuleSection(heading: "When", tint: s.dark ? Tw.sky400 : Tw.sky500, lines: triggers)
                RuleSection(heading: guards.count > 1 ? "If \(a.match == "all" ? "all match" : "any match")" : "If",
                            tint: s.dark ? Tw.slate300 : Tw.brand600, lines: guards)
                RuleSection(heading: "Then", tint: s.dark ? Tw.emerald400 : Tw.emerald600, lines: a.actions.map(text.describe))
            }
            .padding(12).frame(maxWidth: .infinity, alignment: .leading)
            .background(s.dark ? Color.white.opacity(0.05) : Color.white.opacity(0.4), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading).glass(s)
        .opacity(a.enabled ? 1 : 0.6)
    }
}

// MARK: - Shortcuts

struct ShortcutsView: View {
    @Environment(\.sleek) private var s
    @Environment(\.hubAddress) private var address
    let rules: RulesStore
    @State private var busy: String?
    @State private var results: [String: RulesStore.ShortcutOutcome] = [:]
    @State private var copied: String?
    @State private var target: RuleTarget?
    @State private var deleting: RuleDeletion?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if rules.home.canEdit {
                PrimaryButton(title: "New shortcut", icon: "plus") { target = RuleTarget(model: .init(mode: .shortcut)) }.frame(maxWidth: 260)
                ImportButton(rules: rules, kind: "shortcut")
            }
            if !rules.loaded { ProgressView().frame(maxWidth: .infinity).padding(.top, 60) }
            else if rules.shortcuts.isEmpty {
                EmptyState(symbol: "command", title: "No shortcuts yet",
                           detail: "A shortcut checks its IF when you run it, and only then does its THEN. Run it here or from a URL, e.g. an iPhone Shortcut when you get home.")
            } else {
                LazyVGrid(columns: cardColumns, spacing: 14) {
                    ForEach(rules.shortcuts) { sc in card(sc) }
                }
            }
        }
        .ruleEditing(rules: rules, target: $target, deleting: $deleting)
    }

    private func card(_ sc: Shortcut) -> some View {
        let text = rules.text
        let result = results[sc.id]
        let summary = (sc.conditions.isEmpty ? "Always" : "If \(sc.match == "all" ? "all" : "any") of \(sc.conditions.count) condition\(sc.conditions.count == 1 ? "" : "s")")
            + " · \(sc.actions.count) action\(sc.actions.count == 1 ? "" : "s")"
        return VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(sc.name).font(.title3.weight(.semibold)).foregroundStyle(s.title).lineLimit(2)
                    Text(summary).font(.subheadline).foregroundStyle(s.muted)
                }
                Spacer()
                if sc.apiEnabled {
                    Label("API", systemImage: "globe").font(.caption.weight(.semibold))
                        .foregroundStyle(s.dark ? Tw.sky400 : Color(hex: 0x0369A1))
                        .padding(.horizontal, 10).padding(.vertical, 4).background(Tw.sky500.opacity(0.15), in: Capsule())
                }
            }
            if rules.home.canEdit {
                CardEditActions(name: sc.name, export: (rules, "shortcut", sc.id),
                                onEdit: { target = RuleTarget(model: .init(shortcut: sc, duplicate: false)) },
                                onDuplicate: { target = RuleTarget(model: .init(shortcut: sc, duplicate: true)) },
                                onDelete: { deleting = RuleDeletion(id: sc.id, name: sc.name, mode: .shortcut) })
            }
            VStack(alignment: .leading, spacing: 10) {
                RuleSection(heading: "If", tint: s.dark ? Tw.slate300 : Tw.brand600, lines: sc.conditions.map(text.describe))
                RuleSection(heading: "Then", tint: s.dark ? Tw.emerald400 : Tw.emerald600, lines: sc.actions.map(text.describe))
            }
            RunButton(busy: busy == sc.id, result: result.map { ($0.text, $0.ok) }) { run(sc) }
            if let result, !result.ok, !result.conditions.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(Array(result.conditions.enumerated()), id: \.offset) { _, c in
                        Label(c.label ?? "Condition", systemImage: c.met == true ? "checkmark.circle.fill" : "xmark.circle.fill")
                            .font(.subheadline)
                            .foregroundStyle(c.met == true ? Tw.emerald500 : s.danger)
                    }
                }
            }
            if rules.home.canEdit { apiBox(sc) }
        }
        .padding(20).frame(maxWidth: .infinity, alignment: .leading).glass(s)
    }

    private func apiBox(_ sc: Shortcut) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle("Accessible via API", isOn: Binding(get: { sc.apiEnabled }, set: { on in
                busy = sc.id
                Task { await rules.setShortcutAPI(sc.id, on); busy = nil }
            }))
            .font(.subheadline.weight(.medium)).tint(Tw.emerald500)
            if sc.apiEnabled {
                if let address, let url = rules.runURL(shortcutId: sc.id, address: address) {
                    Button {
                        UIPasteboard.general.string = url
                        copied = sc.id
                        Task { try? await Task.sleep(nanoseconds: 2_000_000_000); if copied == sc.id { copied = nil } }
                    } label: {
                        Label(copied == sc.id ? "Copied" : url, systemImage: copied == sc.id ? "checkmark" : "link")
                            .font(.caption.monospaced()).lineLimit(1).truncationMode(.middle)
                            .foregroundStyle(s.muted)
                            .padding(10).frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.black.opacity(0.04), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(.plain)
                } else {
                    Text("Set a shortcut token in Settings → Shortcut API first.").font(.caption).foregroundStyle(s.dark ? Tw.amber400 : Tw.amber600)
                }
            }
        }
        .padding(12)
        .background(s.dark ? Color.white.opacity(0.05) : Color.white.opacity(0.4), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func run(_ sc: Shortcut) {
        busy = sc.id
        Task {
            let r = await rules.runShortcut(sc.id)
            busy = nil
            results[sc.id] = r
            UINotificationFeedbackGenerator().notificationOccurred(r.ok ? .success : .warning)
            try? await Task.sleep(nanoseconds: 4_500_000_000)
            if results[sc.id]?.text == r.text { results[sc.id] = nil }
        }
    }
}

// MARK: - Switch groups

struct SwitchGroupsView: View {
    @Environment(\.sleek) private var s
    let rules: RulesStore
    @State private var busy: String?
    @State private var editor: BuilderTarget<SwitchGroup>?
    @State private var deleting: SwitchGroup?
    @State private var deleteError: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            if rules.home.canEdit {
                PrimaryButton(title: "New group", icon: "plus") { editor = .init(mode: .create, item: nil) }.frame(maxWidth: 260)
            }
            list
        }
        .fullScreenCover(item: $editor) { SwitchGroupEditor(rules: rules, target: $0) }
        .confirmationDialog("Delete group \"\(deleting?.name ?? "")\"?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { g in
            Button("Delete", role: .destructive) { Task { deleteError = await rules.deleteGroup(g.id) } }
        }
        .alert("Couldn't delete", isPresented: Binding(get: { deleteError != nil }, set: { if !$0 { deleteError = nil } })) {} message: { Text(deleteError ?? "") }
    }

    @ViewBuilder private var list: some View {
        if !rules.loaded { ProgressView().frame(maxWidth: .infinity).padding(.top, 60) }
        else if rules.groups.isEmpty {
            EmptyState(symbol: "link", title: "No switch groups yet", detail: rules.home.canEdit ? "Create one to keep switches in sync." : nil)
        } else {
            VStack(spacing: 14) {
                ForEach(rules.groups) { g in
                    let onCount = g.members.filter { rules.home.value($0.deviceId, $0.code)?.bool == true }.count
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Text(g.name).font(.title3.weight(.semibold)).foregroundStyle(s.title)
                            Spacer()
                            Text(onCount == 0 ? "All off" : onCount == g.members.count ? "All on" : "\(onCount) of \(g.members.count) on")
                                .font(.caption.weight(.semibold)).foregroundStyle(s.muted)
                        }
                        if rules.home.canEdit {
                            CardEditActions(name: g.name, onEdit: { editor = .init(mode: .edit, item: g) },
                                            onDuplicate: { editor = .init(mode: .duplicate, item: g) }, onDelete: { deleting = g })
                        }
                        FlowLeft(spacing: 8) {
                            ForEach(Array(g.members.enumerated()), id: \.offset) { _, m in
                                Text(rules.memberLabel(m)).font(.subheadline).foregroundStyle(s.dark ? Tw.slate200 : Tw.slate700)
                                    .padding(.horizontal, 12).padding(.vertical, 5)
                                    .background(s.chipBg, in: Capsule()).overlay(Capsule().stroke(s.glassBorder))
                            }
                        }
                        HStack(spacing: 10) {
                            GhostButton(title: "All off", icon: "poweroff") { set(g, false) }
                            PrimaryButton(title: "All on", icon: "power", busy: busy == g.id) { set(g, true) }
                        }
                        .disabled(busy == g.id || rules.home.appLocked)
                    }
                    .padding(20).frame(maxWidth: .infinity, alignment: .leading).glass(s, radius: 28)
                }
            }
        }
    }

    private func set(_ g: SwitchGroup, _ on: Bool) {
        busy = g.id
        Task { await rules.setGroup(g, on: on); busy = nil }
    }
}
