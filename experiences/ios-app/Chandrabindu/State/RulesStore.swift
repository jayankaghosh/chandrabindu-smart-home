import Foundation
import Observation

/// Routines, automations, shortcuts and switch groups, loaded on demand by their screens.
@MainActor
@Observable
final class RulesStore {
    struct ShortcutOutcome {
        var text: String
        var ok: Bool
        var conditions: [ShortcutConditionResult] = []
    }

    private(set) var routines: [EnrichedRoutine] = []
    private(set) var automations: [Automation] = []
    private(set) var shortcuts: [Shortcut] = []
    private(set) var groups: [SwitchGroup] = []
    private(set) var loaded = false
    var shortcutToken: String?
    let home: HomeStore

    init(home: HomeStore) { self.home = home }

    var text: RuleText { RuleText(rooms: home.rooms, routines: routines) }

    func load() async {
        guard let client = home.client else { return }
        async let r: RoutinesResponse? = try? client.get("/api/routines")
        async let a: AutomationsResponse? = try? client.get("/api/automations")
        async let s: ShortcutsResponse? = try? client.get("/api/shortcuts")
        async let g: SwitchGroupsResponse? = try? client.get("/api/switch-groups")
        let (routines, automations, shortcuts, groups) = await (r, a, s, g)
        if let routines { self.routines = routines.routines }
        if let automations { self.automations = automations.automations }
        if let shortcuts { self.shortcuts = shortcuts.shortcuts }
        if let groups { self.groups = groups.groups }
        if home.isAdmin, shortcutToken == nil {
            struct TokenResponse: Decodable { let token: String? }
            shortcutToken = (try? await client.get("/api/shortcuts/token") as TokenResponse)?.token
        }
        loaded = true
    }

    /// Create (id nil) or update a routine. Returns a message on failure (SleekRoutineBuilder.tsx).
    func saveRoutine(id: String?, name: String, actions: [RoutineAction]) async -> String? {
        let name = name.trimmingCharacters(in: .whitespaces)
        if name.isEmpty { return "Give the routine a name" }
        if actions.isEmpty { return "Add at least one action" }
        let body: [String: Any] = ["name": name, "actions": actions.map(\.body)]
        return await write { client in
            if let id { try await client.send("/api/routines/\(id)", method: "PUT", body: body) }
            else { try await client.send("/api/routines", body: body) }
        }
    }

    /// Create or update an automation or shortcut from the builder's model.
    func saveRule(_ m: RuleBuilder.Model) async -> String? {
        if let p = m.problem { return p }
        let base = m.mode == .shortcut ? "/api/shortcuts" : "/api/automations"
        return await write { client in
            if let id = m.editingId { try await client.send("\(base)/\(id)", method: "PUT", body: m.body) }
            else { try await client.send(base, body: m.body) }
        }
    }

    func deleteRule(_ mode: RuleBuilder.Mode, id: String) async -> String? {
        await write { try await $0.send("\(mode == .shortcut ? "/api/shortcuts" : "/api/automations")/\(id)", method: "DELETE") }
    }

    func deleteRoutine(_ id: String) async -> String? {
        await write { try await $0.send("/api/routines/\(id)", method: "DELETE") }
    }

    /// Runs a hub write, reloads the lists, returns the hub's message on failure.
    func write(_ work: (HubClient) async throws -> Void) async -> String? {
        guard let client = home.client else { return nil }
        do {
            try await work(client)
            await load()
            return nil
        } catch {
            if case .unreachable? = error as? HubError { home.onLost() }
            if case .unauthorized? = error as? HubError { home.onUnauthorized() }
            return error.localizedDescription
        }
    }

    /// Runs a routine; returns "3 done · 1 failed · 2 locked" like the web.
    func runRoutine(_ id: String) async -> String {
        guard let r: CountsResponse = await home.perform({ try await $0.call("/api/routines/\(id)/run", timeout: 120) }) else { return "Failed" }
        var bits = ["\(r.ok ?? 0) done"]
        if let f = r.failed, f > 0 { bits.append("\(f) failed") }
        if let l = r.ignoredLocked, l > 0 { bits.append("\(l) locked") }
        return bits.joined(separator: " · ")
    }

    func runShortcut(_ id: String) async -> ShortcutOutcome {
        guard let client = home.client else { return ShortcutOutcome(text: "Failed", ok: false) }
        do {
            let r: ShortcutRunResult = try await client.call("/api/shortcuts/\(id)/run", timeout: 120)
            if r.ran == true { return ShortcutOutcome(text: r.message ?? "Done", ok: true, conditions: r.conditions ?? []) }
            return ShortcutOutcome(text: "Conditions not met", ok: false, conditions: r.conditions ?? [])
        } catch {
            home.handle(error)
            return ShortcutOutcome(text: error.localizedDescription, ok: false)
        }
    }

    func setAutomationEnabled(_ id: String, _ enabled: Bool) async {
        await home.perform { try await $0.send("/api/automations/\(id)", method: "PUT", body: ["enabled": enabled]) }
        await load()
    }

    func setShortcutAPI(_ id: String, _ enabled: Bool) async {
        await home.perform { try await $0.send("/api/shortcuts/\(id)", method: "PUT", body: ["apiEnabled": enabled]) }
        await load()
    }

    /// Turns every member of a group on or off (the gateway keeps them in step anyway).
    func setGroup(_ group: SwitchGroup, on: Bool) async {
        await withTaskGroup(of: Void.self) { tasks in
            for m in group.members {
                tasks.addTask { await self.home.send(m.deviceId, m.code, .bool(on)) }
            }
        }
    }

    func runURL(shortcutId: String, address: String) -> String? {
        guard let token = shortcutToken,
              let encoded = token.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(CharacterSet(charactersIn: "-._~"))) else { return nil }
        return "\(address)/api/shortcuts/\(shortcutId)/run?shortcut_token=\(encoded)"
    }

    func memberLabel(_ m: SwitchGroupMember) -> String {
        for r in home.rooms {
            if let d = r.devices.first(where: { $0.id == m.deviceId }) {
                return "\(d.name) · \(d.functions.first { $0.code == m.code }?.name ?? m.code)"
            }
        }
        return "? · \(m.code)"
    }
}
