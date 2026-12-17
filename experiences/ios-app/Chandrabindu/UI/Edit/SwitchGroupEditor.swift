import SwiftUI

/// Create, edit or duplicate a switch group (SleekSwitchGroups.tsx editor): name + at least two Boolean switches.
struct SwitchGroupEditor: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let rules: RulesStore
    let target: BuilderTarget<SwitchGroup>
    @State private var name: String
    @State private var members: [SwitchGroupMember]
    @State private var editingIndex: Int?
    @State private var saving = false
    @State private var error: String?

    init(rules: RulesStore, target: BuilderTarget<SwitchGroup>) {
        self.rules = rules
        self.target = target
        _name = State(initialValue: target.item.map { target.mode == .duplicate ? "Copy of \($0.name)" : $0.name } ?? "")
        _members = State(initialValue: target.item?.members ?? [])
    }

    private var isEdit: Bool { target.mode == .edit }

    /// Only Boolean switches can be grouped; the picker drops protected ones itself.
    private var switchRooms: [Room] {
        rules.home.rooms.map { r in
            Room(id: r.id, name: r.name,
                 devices: r.devices.map { d in UiDevice(id: d.id, name: d.name, roomId: d.roomId, bluetooth: d.bluetooth, functions: d.functions.filter { $0.type == "Boolean" }) },
                 locked: r.locked, unlocked: r.unlocked)
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    VStack(alignment: .leading, spacing: 6) {
                        heading("Group name")
                        SleekField(placeholder: "e.g. Hall lights", text: $name)
                    }
                    Text("Turning any of these on turns them all on; turning any off turns them all off.")
                        .font(.subheadline).foregroundStyle(s.muted)
                    ForEach(Array(members.enumerated()), id: \.offset) { i, m in
                        ClauseRow(text: rules.memberLabel(m), editing: editingIndex == i,
                                  onEdit: { editingIndex = i },
                                  onRemove: {
                                      members.remove(at: i)
                                      if let e = editingIndex { editingIndex = e == i ? nil : (e > i ? e - 1 : e) }
                                  })
                    }
                    heading(editingIndex.map { "Editing switch \($0 + 1)" } ?? "Add a switch")
                    ActionPicker(rooms: switchRooms,
                                 initial: editingIndex.map { RoutineAction(deviceId: members[$0].deviceId, code: members[$0].code, value: .bool(true)) },
                                 addLabel: editingIndex == nil ? "Add switch" : "Update switch", showValue: false) { a in
                        let m = SwitchGroupMember(deviceId: a.deviceId, code: a.code)
                        let dupe = members.enumerated().contains { $0.offset != editingIndex && $0.element == m }
                        if !dupe {
                            if let i = editingIndex { members[i] = m } else { members.append(m) }
                        }
                        editingIndex = nil
                    }
                    .id(editingIndex ?? -1)
                    if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
                }
                .padding(20).frame(maxWidth: 640).frame(maxWidth: .infinity)
            }
            .background { SleekBackground() }
            .navigationTitle(isEdit ? "Edit group" : target.mode == .duplicate ? "Duplicate group" : "New group")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else { Button(isEdit ? "Save changes" : "Save group", action: save).fontWeight(.semibold) }
                }
            }
        }
    }

    private func heading(_ t: String) -> some View {
        Text(t.uppercased()).font(.caption.weight(.semibold)).tracking(0.6).foregroundStyle(s.faint)
    }

    private func save() {
        saving = true; error = nil
        Task {
            error = await rules.saveGroup(id: isEdit ? target.item?.id : nil, name: name, members: members)
            saving = false
            if error == nil { dismiss() }
        }
    }
}
