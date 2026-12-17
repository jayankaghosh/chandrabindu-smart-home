import AppIntents

/// Shortcuts shows an error's text as is; this carries the hub message there.
struct SpokenError: Error, CustomLocalizedStringResourceConvertible {
    let text: String
    var localizedStringResource: LocalizedStringResource { "\(text)" }
}

/// Connects with the app's current hub and session, turning any failure into words Siri can say.
func withHub<T>(_ work: (IntentHub) async throws -> T) async throws -> T {
    do { return try await work(IntentHub.connect()) }
    catch { throw SpokenError(text: error.localizedDescription) }
}

struct RoutineEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation { "Routine" }
    static var defaultQuery: RoutineQuery { RoutineQuery() }
    let id: String
    let name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct RoutineQuery: EntityStringQuery {
    func suggestedEntities() async throws -> [RoutineEntity] {
        try await withHub { try await $0.routines() }.map { RoutineEntity(id: $0.id, name: $0.name) }
    }
    func entities(for identifiers: [String]) async throws -> [RoutineEntity] {
        try await suggestedEntities().filter { identifiers.contains($0.id) }
    }
    func entities(matching string: String) async throws -> [RoutineEntity] {
        try await suggestedEntities().filter { $0.name.localizedCaseInsensitiveContains(string) }
    }
}

struct ShortcutEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation { "Home shortcut" }
    static var defaultQuery: ShortcutQuery { ShortcutQuery() }
    let id: String
    let name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct ShortcutQuery: EntityStringQuery {
    func suggestedEntities() async throws -> [ShortcutEntity] {
        try await withHub { try await $0.shortcuts() }.map { ShortcutEntity(id: $0.id, name: $0.name) }
    }
    func entities(for identifiers: [String]) async throws -> [ShortcutEntity] {
        try await suggestedEntities().filter { identifiers.contains($0.id) }
    }
    func entities(matching string: String) async throws -> [ShortcutEntity] {
        try await suggestedEntities().filter { $0.name.localizedCaseInsensitiveContains(string) }
    }
}

struct ControlEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation { "Switch" }
    static var defaultQuery: ControlQuery { ControlQuery() }
    let id: String
    let control: IntentControl
    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(control.title)", synonyms: control.spokenNames.map { "\($0)" })
    }

    init(_ control: IntentControl) { id = control.id; self.control = control }
}

struct ControlQuery: EntityStringQuery {
    func suggestedEntities() async throws -> [ControlEntity] {
        try await withHub { try await $0.controls() }.map(ControlEntity.init)
    }
    func entities(for identifiers: [String]) async throws -> [ControlEntity] {
        try await suggestedEntities().filter { identifiers.contains($0.id) }
    }
    func entities(matching string: String) async throws -> [ControlEntity] {
        // Every word must match, like the web's command bar ("kitchen light").
        // Spaces are ignored so "strip light" finds "striplight".
        let words = string.split(separator: " ")
        return try await suggestedEntities().filter { e in
            let title = e.control.title.replacingOccurrences(of: " ", with: "")
            return words.allSatisfy { title.localizedCaseInsensitiveContains($0) }
        }
    }
}
