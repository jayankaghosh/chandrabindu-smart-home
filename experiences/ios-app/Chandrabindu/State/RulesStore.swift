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
        // Siri learns routine and shortcut names for its phrases.
        if routines != nil || shortcuts != nil { HomeShortcuts.updateAppShortcutParameters() }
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

    /// Create or update a switch group (SleekSwitchGroups.tsx editor rules).
    func saveGroup(id: String?, name: String, members: [SwitchGroupMember]) async -> String? {
        let name = name.trimmingCharacters(in: .whitespaces)
        if name.isEmpty { return "Give the group a name" }
        if members.count < 2 { return "Add at least two switches" }
        let body: [String: Any] = ["name": name, "members": members.map { ["deviceId": $0.deviceId, "code": $0.code] }]
        return await write { client in
            if let id { try await client.send("/api/switch-groups/\(id)", method: "PUT", body: body) }
            else { try await client.send("/api/switch-groups", body: body) }
        }
    }

    func deleteGroup(_ id: String) async -> String? {
        await write { try await $0.send("/api/switch-groups/\(id)", method: "DELETE") }
    }

    /// Downloads one routine/automation/shortcut as <timestamp>.cnbdu in a temp folder, for the share sheet.
    func exportItem(kind: String, id: String) async -> URL? {
        guard let client = home.client else { return nil }
        let q = id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? id
        do {
            let (data, suggested) = try await client.download("/api/items/export?kind=\(kind)&id=\(q)")
            let name = suggested ?? "\(ISO8601DateFormatter().string(from: Date()).replacingOccurrences(of: ":", with: "-")).cnbdu"
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("export", isDirectory: true)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let url = dir.appendingPathComponent(name)
            try data.write(to: url, options: .atomic)
            return url
        } catch {
            home.handle(error)
            return nil
        }
    }

    /// Imports a .cnbdu item as a new record; the text matches the web's notice.
    func importItem(kind: String, data: Data) async -> (text: String, ok: Bool) {
        guard let client = home.client else { return ("Import failed", false) }
        struct Result: Decodable { var name: String?; var warnings: [String]? }
        do {
            let raw = try await client.sendRaw("/api/items/import?kind=\(kind)", data: data)
            let r = try? JSONDecoder().decode(Result.self, from: raw)
            await load()
            return ((["Imported \"\(r?.name ?? "item")\"."] + (r?.warnings ?? [])).joined(separator: " "), true)
        } catch {
            if case .unreachable? = error as? HubError { home.onLost() }
            return (error.localizedDescription, false)
        }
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

    /// The members All on / All off may switch, like Nebula's setAll: plain Boolean switches
    /// still on this hub, never protected, super-protected, the panel lock, a locked room or
    /// Bluetooth (a member can have been protected after it joined, or come in by import).
    func groupTargets(_ group: SwitchGroup) -> [SwitchGroupMember] {
        group.members.filter { m in
            guard let (room, device) = home.locate(m.deviceId),
                  let fn = device.functions.first(where: { $0.code == m.code }) else { return false }
            return fn.type == "Boolean" && fn.protected != true && fn.superProtected != true
                && !Controls.isChildLock(fn) && !room.isBlocked && device.bluetooth != true
        }
    }

    /// Turns a group's switchable members on or off (the gateway keeps them in step anyway).
    func setGroup(_ group: SwitchGroup, on: Bool) async {
        await withTaskGroup(of: Void.self) { tasks in
            for m in groupTargets(group) {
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
