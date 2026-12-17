import SwiftUI

/// What a builder opens on: a new record, an edit, or a copy saved as new.
struct BuilderTarget<Item>: Identifiable {
    enum Mode { case create, edit, duplicate }
    let mode: Mode
    let item: Item?
    let id = UUID()
}

/// Full-screen routine builder (SleekRoutineBuilder.tsx): name + ordered actions,
/// each composed with ActionPicker; rows edit in place, keeping their position.
struct RoutineBuilder: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let rules: RulesStore
    let target: BuilderTarget<EnrichedRoutine>

    @State private var name: String
    @State private var actions: [RoutineAction]
    @State private var editingIndex: Int?
    @State private var saving = false
    @State private var error: String?

    init(rules: RulesStore, target: BuilderTarget<EnrichedRoutine>) {
        self.rules = rules
        self.target = target
        let r = target.item
        _name = State(initialValue: r.map { target.mode == .duplicate ? "Copy of \($0.name)" : $0.name } ?? "")
        _actions = State(initialValue: r?.actions.map { a in var p = a.plain; p.delayMs = a.delayMs ?? 0; return p } ?? [])
    }

    private var isEdit: Bool { target.mode == .edit }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        heading("Routine name")
                        SleekField(placeholder: "e.g. Movie night", text: $name)
                    }
                    if !actions.isEmpty {
                        VStack(spacing: 8) { ForEach(Array(actions.enumerated()), id: \.offset) { i, a in row(i, a) } }
                    }
                    HStack {
                        heading(editingIndex.map { "Editing action \($0 + 1)" } ?? "Add an action")
                        Spacer()
                        if editingIndex != nil { Button("Cancel edit") { editingIndex = nil }.font(.caption.weight(.medium)) }
                    }
                    ActionPicker(rooms: rules.home.rooms, initial: editingIndex.map { actions[$0] },
                                 addLabel: editingIndex == nil ? "Add action" : "Update action", showDelay: true) { a in
                        if let i = editingIndex { actions[i] = a } else { actions.append(a) }
                        editingIndex = nil
                    }
                    .id(editingIndex ?? -1)
                    Color.clear.frame(height: 1).id("picker-end")
                    if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
                }
                .padding(20).frame(maxWidth: 640).frame(maxWidth: .infinity)
            }
            .onChange(of: editingIndex) { _, i in
                if i != nil { withAnimation { proxy.scrollTo("picker-end", anchor: .bottom) } }
            }
            }
            .background { SleekBackground() }
            .navigationTitle(isEdit ? "Edit routine" : target.mode == .duplicate ? "Duplicate routine" : "New routine")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else { Button(isEdit ? "Save changes" : "Save routine", action: save).fontWeight(.semibold) }
                }
            }
        }
    }

    private func heading(_ t: String) -> some View {
        Text(t.uppercased()).font(.caption.weight(.semibold)).tracking(0.6).foregroundStyle(s.faint)
    }

    private func row(_ i: Int, _ a: RoutineAction) -> some View {
        let device = rules.home.rooms.flatMap(\.devices).first { $0.id == a.deviceId }
        let fn = device?.functions.first { $0.code == a.code }
        return HStack(spacing: 10) {
            (Text(device?.name ?? "?").foregroundStyle(s.faint) + Text(" \(fn?.name ?? a.code) ").foregroundStyle(s.text)
             + Text("→ ").foregroundStyle(s.faint) + Text(fn.map { Controls.valueLabel($0, a.value) } ?? a.value.string).fontWeight(.semibold).foregroundStyle(s.title)
             + Text((a.delayMs ?? 0) > 0 ? "  · after \(a.delayMs!)ms" : "").font(.caption).foregroundStyle(s.faint))
                .font(.subheadline).lineLimit(2)
            Spacer()
            Button { editingIndex = i } label: { Image(systemName: "pencil") }.accessibilityLabel("Edit action")
            Button(role: .destructive) {
                actions.remove(at: i)
                if let e = editingIndex { editingIndex = e == i ? nil : (e > i ? e - 1 : e) }
            } label: { Image(systemName: "trash") }.accessibilityLabel("Remove action")
        }
        .foregroundStyle(s.faint)
        .padding(.horizontal, 14).padding(.vertical, 12)
        .glass(s, radius: 16, bg: editingIndex == i ? Tw.brand500.opacity(0.12) : nil)
    }

    private func save() {
        saving = true; error = nil
        Task {
            error = await rules.saveRoutine(id: isEdit ? target.item?.id : nil, name: name, actions: actions)
            saving = false
            if error == nil { dismiss() }
        }
    }
}

/// Edit / Duplicate / Delete icons on a card in Edit Mode.
struct CardEditActions: View {
    let name: String
    var export: (rules: RulesStore, kind: String, id: String)?
    let onEdit: () -> Void
    let onDuplicate: () -> Void
    let onDelete: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            IconButton(symbol: "pencil", label: "Edit \(name)", action: onEdit)
            IconButton(symbol: "doc.on.doc", label: "Duplicate \(name)", action: onDuplicate)
            if let export { ExportButton(rules: export.rules, kind: export.kind, id: export.id, name: name) }
            IconButton(symbol: "trash", label: "Delete \(name)", action: onDelete).foregroundStyle(.red)
        }
    }
}
