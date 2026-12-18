import Foundation

/// Why a Siri or Shortcuts action couldn't reach the house. The text is what Siri says.
enum IntentHubError: LocalizedError {
    case noHub
    case unreachable(String)
    case notHub
    case signedOut

    var errorDescription: String? {
        switch self {
        case .noHub: return "Open Chandrabindu and choose your home hub first."
        case .unreachable(let address): return "Can't reach your home at \(address). Has it moved, or do you have another address?"
        case .notHub: return "That address answered, but it isn't your Chandrabindu hub."
        case .signedOut: return "Open Chandrabindu and sign in first."
        }
    }
}

/// A switch Siri may turn on or off.
struct IntentControl: Hashable {
    let deviceId: String
    let code: String
    let name: String
    let room: String
    var id: String { "\(deviceId):\(code)" }
    var title: String { "\(room) \(name)" }

    /// What people say instead of the full title: the name without the room, and
    /// joined words split ("striplight" as "strip light"), so Siri can match them.
    var spokenNames: [String] {
        func split(_ s: String) -> String {
            s.replacingOccurrences(of: "([A-Za-z])(light|lamp|fan|bulb|plug|socket|switch)\\b", with: "$1 $2",
                                   options: [.regularExpression, .caseInsensitive])
        }
        var seen: Set<String> = [title.lowercased()]
        return [name, split(name), split(title)].filter { seen.insert($0.lowercased()).inserted }
    }
}

/// The hub as Siri and Shortcuts see it: the address the app last used and the
/// session stored for that hub. Runs outside the app's screens, so it keeps no state.
final class IntentHub {
    let client: HubClient

    private init(client: HubClient) { self.client = client }

    static func connect(servers: ServerStore = ServerStore(), configuration: URLSessionConfiguration = .default) async throws -> IntentHub {
        guard let address = servers.current else { throw IntentHubError.noHub }
        let client = HubClient(base: address, configuration: configuration)
        switch await client.probe() {
        case .unreachable: throw IntentHubError.unreachable(address)
        case .notHub: throw IntentHubError.notHub
        case .hub(let meta):
            // Keyed by the id the hub reports now, so a different hub never gets this token.
            guard let session = servers.session(for: servers.sessionKey(for: address, hubId: meta.hubId)) else {
                throw IntentHubError.signedOut
            }
            client.token = session.token
            return IntentHub(client: client)
        }
    }

    func routines() async throws -> [EnrichedRoutine] {
        let r: RoutinesResponse = try await client.get("/api/routines")
        return r.routines
    }

    func shortcuts() async throws -> [Shortcut] {
        let r: ShortcutsResponse = try await client.get("/api/shortcuts")
        return r.shortcuts
    }

    /// On/off switches only. Protected, the main network switch, the mains plug, panel locks,
    /// locked rooms and Bluetooth devices are left out (the hub refuses them anyway).
    func controls() async throws -> [IntentControl] {
        let r: RoomsResponse = try await client.get("/api/rooms")
        return HomeStore.withoutMains(r.rooms, r.mains?.deviceId).filter { !$0.isBlocked }.flatMap { room in
            room.devices.filter { $0.bluetooth != true && $0.mains != true }.flatMap { d in
                d.functions
                    .filter { $0.type == "Boolean" && $0.protected != true && $0.superProtected != true && !Controls.isChildLock($0) }
                    .map { IntentControl(deviceId: d.id, code: $0.code, name: $0.name.isEmpty ? d.name : $0.name, room: room.name) }
            }
        }
    }

    func runRoutine(_ id: String) async throws -> String {
        let r: CountsResponse = try await client.call("/api/routines/\(id)/run", timeout: 120)
        if (r.ok ?? 0) == 0, let f = r.failed, f > 0 { return "Nothing worked: \(f) failed. Check the devices are online." }
        var text = "Done: \(r.ok ?? 0) worked"
        if let f = r.failed, f > 0 { text += ", \(f) failed" }
        if let l = r.ignoredLocked, l > 0 { text += ", \(l) in locked rooms" }
        return text + "."
    }

    func runShortcut(_ id: String) async throws -> String {
        let r: ShortcutRunResult = try await client.call("/api/shortcuts/\(id)/run", timeout: 120)
        guard r.ran == true else { return "Nothing ran: its conditions aren't met right now." }
        return r.message ?? "Done."
    }

    func set(_ control: IntentControl, on: Bool) async throws -> String {
        try await client.send("/api/devices/\(control.deviceId)/commands", body: ["commands": [["code": control.code, "value": on]]])
        return "\(control.title) is \(on ? "on" : "off")."
    }

    func allOff() async throws -> String {
        let r: CountsResponse = try await client.call("/api/master", body: ["on": false], timeout: 120)
        let n = r.ok ?? 0
        var text = "Turned off \(n) switch\(n == 1 ? "" : "es")."
        if let f = r.failed, f > 0 { text += " \(f) didn't answer." }
        if let k = r.skippedProtected, k > 0 { text += " \(k) protected switch\(k == 1 ? "" : "es") stayed on." }
        return text
    }
}
