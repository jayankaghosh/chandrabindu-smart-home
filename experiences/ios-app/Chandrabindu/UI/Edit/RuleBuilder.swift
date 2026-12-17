import SwiftUI

/// Any IF clause either builder can hold: automations use device/time/sun,
/// shortcuts use device/group/window.
enum RuleCondition: Hashable {
    case device(DeviceCondition)
    case time(String)
    case sun(event: String, offsetMin: Int?)
    case group(scope: String, kind: String, state: String)
    case window(from: WindowPoint, to: WindowPoint)

    init(_ c: AutomationCondition) {
        switch c {
        case .device(let d): self = .device(d)
        case .time(let t): self = .time(t)
        case .sun(let e, let o): self = .sun(event: e, offsetMin: o)
        }
    }

    init(_ c: ShortcutCondition) {
        switch c {
        case .device(let d): self = .device(d)
        case .group(let s, let k, let st): self = .group(scope: s, kind: k, state: st)
        case .window(let f, let t): self = .window(from: f, to: t)
        }
    }

    var automation: AutomationCondition? {
        switch self {
        case .device(let d): return .device(d)
        case .time(let t): return .time(t)
        case .sun(let e, let o): return .sun(event: e, offsetMin: o)
        default: return nil
        }
    }

    var shortcut: ShortcutCondition? {
        switch self {
        case .device(let d): return .device(d)
        case .group(let s, let k, let st): return .group(scope: s, kind: k, state: st)
        case .window(let f, let t): return .window(from: f, to: t)
        default: return nil
        }
    }
}

/// IF/THEN builder for automations and shortcuts (SleekAutomationBuilder.tsx).
struct RuleBuilder: View {
    enum Mode { case automation, shortcut }

    /// Everything the builder edits, and the exact JSON body the web sends.
    struct Model {
        var mode: Mode
        var editingId: String?
        var name = ""
        var match = "all"
        var conditions: [RuleCondition] = []
        var actions: [AutomationAction] = []
        var apiEnabled = false

        init(mode: Mode) { self.mode = mode }

        init(automation a: Automation, duplicate: Bool) {
            mode = .automation
            editingId = duplicate ? nil : a.id
            name = duplicate ? "Copy of \(a.name)" : a.name
            match = a.match
            conditions = a.conditions.map(RuleCondition.init)
            actions = a.actions
        }

        init(shortcut s: Shortcut, duplicate: Bool) {
            mode = .shortcut
            editingId = duplicate ? nil : s.id
            name = duplicate ? "Copy of \(s.name)" : s.name
            match = s.match
            conditions = s.conditions.map(RuleCondition.init)
            actions = s.actions
            apiEnabled = s.apiEnabled
        }

        var noun: String { mode == .shortcut ? "shortcut" : "automation" }

        var problem: String? {
            if name.trimmingCharacters(in: .whitespaces).isEmpty { return "Give the \(noun) a name" }
            if mode == .automation && conditions.isEmpty { return "Add at least one IF condition" }
            if actions.isEmpty { return "Add at least one THEN action" }
            return nil
        }

        /// Replace the row at `index` (edit in place) or append.
        mutating func put(_ c: RuleCondition, at index: Int?) {
            if let index, conditions.indices.contains(index) { conditions[index] = c } else { conditions.append(c) }
        }

        mutating func put(_ a: AutomationAction, at index: Int?) {
            if let index, actions.indices.contains(index) { actions[index] = a } else { actions.append(a) }
        }

        var body: [String: Any] {
            func plain<T: Encodable>(_ v: T) -> Any {
                (try? JSONSerialization.jsonObject(with: JSONEncoder().encode(v), options: [.fragmentsAllowed])) ?? NSNull()
            }
            var b: [String: Any] = ["name": name.trimmingCharacters(in: .whitespaces), "match": match, "actions": plain(actions)]
            if mode == .shortcut {
                b["conditions"] = plain(conditions.compactMap(\.shortcut))
                b["apiEnabled"] = apiEnabled
            } else {
                b["conditions"] = plain(conditions.compactMap(\.automation))
            }
            return b
        }
    }

    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let rules: RulesStore
    @State var model: Model
    @State private var editingCond: Int?
    @State private var editingAct: Int?
    @State private var condKind: ConditionComposer.Kind = .device
    @State private var actKind = 0 // 0 device, 1 routine
    @State private var saving = false
    @State private var error: String?

    private var isEdit: Bool { model.editingId != nil }
    private var title: String {
        isEdit ? "Edit \(model.noun)" : model.name.hasPrefix("Copy of ") ? "Duplicate \(model.noun)" : "New \(model.noun)"
    }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 18) {
                        VStack(alignment: .leading, spacing: 6) {
                            heading(model.mode == .shortcut ? "Shortcut name" : "Automation name", tint: s.faint)
                            SleekField(placeholder: model.mode == .shortcut ? "e.g. Welcome home" : "e.g. Evening lights", text: $model.name)
                        }
                        if model.mode == .shortcut {
                            Toggle(isOn: $model.apiEnabled) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Accessible via API").font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                                    Text("Run it from a URL with the shortcut token, e.g. from an iPhone Shortcut.").font(.caption).foregroundStyle(s.muted)
                                }
                            }
                            .tint(Tw.emerald500).padding(14).glass(s, radius: 16)
                        }
                        ifSection.id("if")
                        thenSection.id("then")
                        if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
                    }
                    .padding(20).frame(maxWidth: 640).frame(maxWidth: .infinity)
                }
                .onChange(of: editingCond) { _, i in if i != nil { withAnimation { proxy.scrollTo("cond-composer", anchor: .bottom) } } }
                .onChange(of: editingAct) { _, i in if i != nil { withAnimation { proxy.scrollTo("act-composer", anchor: .bottom) } } }
            }
            .background { SleekBackground() }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else { Button(isEdit ? "Save changes" : "Save \(model.noun)", action: save).fontWeight(.semibold) }
                }
            }
        }
    }

    // MARK: IF

    private var ifSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                heading("If", tint: s.dark ? Tw.brand400 : Tw.brand600)
                Picker("Match", selection: $model.match) {
                    Text("match all").tag("all"); Text("match any").tag("any")
                }
                .pickerStyle(.segmented).frame(width: 200)
            }
            if model.conditions.isEmpty && model.mode == .shortcut {
                Text("No conditions: it runs every time it's triggered.").font(.caption).foregroundStyle(s.muted)
            }
            ForEach(Array(model.conditions.enumerated()), id: \.offset) { i, c in
                ClauseRow(text: describe(c), editing: editingCond == i,
                          onEdit: { editCondition(i) },
                          onRemove: { model.conditions.remove(at: i); editingCond = adjust(editingCond, removed: i) })
            }
            Picker("Condition kind", selection: Binding(get: { condKind }, set: { condKind = $0; editingCond = nil })) {
                ForEach(ConditionComposer.kinds(model.mode), id: \.self) { Text($0.label).tag($0) }
            }
            .pickerStyle(.segmented)
            ConditionComposer(kind: condKind, rooms: rules.home.rooms,
                              initial: editingCond.map { model.conditions[$0] }, editing: editingCond != nil) { c in
                model.put(c, at: editingCond); editingCond = nil
            }
            .id("\(condKind)-\(editingCond ?? -1)")
            Color.clear.frame(height: 1).id("cond-composer")
        }
    }

    private func editCondition(_ i: Int) {
        switch model.conditions[i] {
        case .device: condKind = .device
        case .time: condKind = .time
        case .sun: condKind = .sun
        case .group: condKind = .group
        case .window: condKind = .window
        }
        editingCond = i
    }

    // MARK: THEN

    private var thenSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            heading("Then", tint: s.dark ? Tw.emerald400 : Tw.emerald600)
            ForEach(Array(model.actions.enumerated()), id: \.offset) { i, a in
                ClauseRow(text: rules.text.describe(a), editing: editingAct == i,
                          onEdit: { if case .routine = a { actKind = 1 } else { actKind = 0 }; editingAct = i },
                          onRemove: { model.actions.remove(at: i); editingAct = adjust(editingAct, removed: i) })
            }
            Picker("Action kind", selection: Binding(get: { actKind }, set: { actKind = $0; editingAct = nil })) {
                Text("Device").tag(0); Text("Routine").tag(1)
            }
            .pickerStyle(.segmented)
            Group {
                if actKind == 0 {
                    let initial: RoutineAction? = editingAct.flatMap {
                        if case .device(let d, let c, let v) = model.actions[$0] { return RoutineAction(deviceId: d, code: c, value: v) }
                        return nil
                    }
                    ActionPicker(rooms: rules.home.rooms, initial: initial, addLabel: editingAct == nil ? "Add action" : "Update action") { a in
                        model.put(.device(deviceId: a.deviceId, code: a.code, value: a.value), at: editingAct); editingAct = nil
                    }
                } else {
                    RoutineChooser(routines: rules.routines, editing: editingAct != nil,
                                   initial: editingAct.flatMap { if case .routine(let id) = model.actions[$0] { return id }; return nil }) { id in
                        model.put(.routine(id), at: editingAct); editingAct = nil
                    }
                }
            }
            .id("\(actKind)-\(editingAct ?? -1)")
            Color.clear.frame(height: 1).id("act-composer")
        }
    }

    // MARK: helpers

    private func describe(_ c: RuleCondition) -> String {
        if let a = c.automation { return rules.text.describe(a) }
        if let sc = c.shortcut { return rules.text.describe(sc) }
        return ""
    }

    private func adjust(_ idx: Int?, removed: Int) -> Int? {
        guard let idx, idx != removed else { return nil }
        return idx > removed ? idx - 1 : idx
    }

    private func heading(_ t: String, tint: Color) -> some View {
        Text(t.uppercased()).font(.caption.weight(.semibold)).tracking(0.6).foregroundStyle(tint)
    }

    private func save() {
        if let p = model.problem { error = p; return }
        saving = true; error = nil
        Task {
            error = await rules.saveRule(model)
            saving = false
            if error == nil { dismiss() }
        }
    }
}

/// A clause in the IF or THEN list, with edit and remove.
struct ClauseRow: View {
    @Environment(\.sleek) private var s
    let text: String
    let editing: Bool
    let onEdit: () -> Void
    let onRemove: () -> Void

    var body: some View {
        HStack(spacing: 10) {
            Text(text).font(.subheadline).foregroundStyle(s.text).lineLimit(2)
            Spacer()
            Button(action: onEdit) { Image(systemName: "pencil") }.accessibilityLabel("Edit")
            Button(role: .destructive, action: onRemove) { Image(systemName: "trash") }.accessibilityLabel("Remove")
        }
        .foregroundStyle(s.faint)
        .padding(.horizontal, 14).padding(.vertical, 12)
        .glass(s, radius: 16, bg: editing ? Tw.brand500.opacity(0.12) : nil)
    }
}

/// THEN "run a routine" composer.
struct RoutineChooser: View {
    @Environment(\.sleek) private var s
    let routines: [EnrichedRoutine]
    let editing: Bool
    let onAdd: (String) -> Void
    @State private var pick: String

    init(routines: [EnrichedRoutine], editing: Bool, initial: String?, onAdd: @escaping (String) -> Void) {
        self.routines = routines; self.editing = editing; self.onAdd = onAdd
        _pick = State(initialValue: initial ?? routines.first?.id ?? "")
    }

    var body: some View {
        if routines.isEmpty {
            Text("No routines yet. Create one under Routines first.").font(.subheadline).foregroundStyle(s.muted)
        } else {
            VStack(spacing: 10) {
                Picker("Routine", selection: $pick) { ForEach(routines) { Text($0.name).tag($0.id) } }
                    .pickerStyle(.menu).frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 8).frame(minHeight: 50)
                    .background(s.fieldBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                PrimaryButton(title: editing ? "Update action" : "Add action", icon: "plus", enabled: !pick.isEmpty) { onAdd(pick) }
            }
            .padding(14).glass(s, radius: 20)
        }
    }
}

/// One open builder sheet.
struct RuleTarget: Identifiable {
    let id = UUID()
    let model: RuleBuilder.Model
}

/// A rule that asked to be deleted (name for the confirm, id for the call).
struct RuleDeletion: Identifiable {
    let id: String
    let name: String
    let mode: RuleBuilder.Mode
}

extension View {
    /// The builder cover plus the delete confirm, shared by Automations and Shortcuts.
    func ruleEditing(rules: RulesStore, target: Binding<RuleTarget?>, deleting: Binding<RuleDeletion?>) -> some View {
        modifier(RuleEditingHost(rules: rules, target: target, deleting: deleting))
    }
}

private struct RuleEditingHost: ViewModifier {
    let rules: RulesStore
    @Binding var target: RuleTarget?
    @Binding var deleting: RuleDeletion?
    @State private var error: String?

    func body(content: Content) -> some View {
        content
            .fullScreenCover(item: $target) { RuleBuilder(rules: rules, model: $0.model) }
            .confirmationDialog("Delete \(deleting?.mode == .shortcut ? "shortcut" : "automation") \"\(deleting?.name ?? "")\"?",
                                isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                                titleVisibility: .visible, presenting: deleting) { d in
                Button("Delete", role: .destructive) { Task { error = await rules.deleteRule(d.mode, id: d.id) } }
            }
            .alert("Couldn't delete", isPresented: Binding(get: { error != nil }, set: { if !$0 { error = nil } })) {} message: { Text(error ?? "") }
    }
}
