import Foundation
import Observation

/// A signed-in account on one hub. The token is a 1-year hub session, so it
/// lives in the Keychain, never in UserDefaults.
struct StoredSession: Codable, Equatable {
    var token: String
    var username: String
    var role: String

    var isAdmin: Bool { role == "admin" }
}

/// The hub addresses this phone has used, and the session for each hub.
///
/// Sessions are keyed by the hub's id when it reports one, so a hub reached at
/// a new address keeps you signed in, and a different hub never receives
/// another hub's token. Hubs too old to report an id are keyed by address.
@Observable
final class ServerStore {
    private(set) var current: String?
    private(set) var history: [String]
    private let defaults: UserDefaults
    private let keychain: Keychain
    static let maxHistory = 20
    /// Tried on first launch, and pre-filled in the address box.
    static let defaultAddress = "http://192.168.68.68"

    init(defaults: UserDefaults = .standard, keychainService: String = "com.chandrabindu.home.session") {
        self.defaults = defaults
        keychain = Keychain(service: keychainService)
        current = defaults.string(forKey: "server.current")
        history = defaults.stringArray(forKey: "server.history") ?? []
    }

    /// "192.168.68.68/" -> "http://192.168.68.68". Nil when it can't be a hub URL.
    static func normalize(_ raw: String) -> String? {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !s.isEmpty, !s.contains(" ") else { return nil }
        let lower = s.lowercased()
        if lower.hasPrefix("http://") { s = "http://" + s.dropFirst(7) }
        else if lower.hasPrefix("https://") { s = "https://" + s.dropFirst(8) }
        else if s.contains("://") { return nil }
        else { s = "http://" + s }
        while s.hasSuffix("/") { s.removeLast() }
        guard let url = URL(string: s), let host = url.host, !host.isEmpty else { return nil }
        return s
    }

    /// Make this the current address and put it at the top of the history.
    func remember(_ address: String) {
        history.removeAll { $0 == address }
        history.insert(address, at: 0)
        if history.count > Self.maxHistory { history.removeLast(history.count - Self.maxHistory) }
        current = address
        save()
    }

    func forget(_ address: String) {
        history.removeAll { $0 == address }
        save()
    }

    func sessionKey(for address: String, hubId: String?) -> String {
        if let hubId, !hubId.isEmpty { return "hub:" + hubId }
        return "addr:" + address
    }

    func session(for key: String) -> StoredSession? {
        keychain.read(key).flatMap { try? JSONDecoder().decode(StoredSession.self, from: $0) }
    }

    func setSession(_ session: StoredSession?, for key: String) {
        keychain.write(session.flatMap { try? JSONEncoder().encode($0) }, key)
    }

    /// The hub id last seen at an address, so a relaunch can find its session
    /// before the first probe answers.
    func hubId(for address: String) -> String? { defaults.string(forKey: "server.hubId." + address) }
    func setHubId(_ id: String?, for address: String) { defaults.set(id, forKey: "server.hubId." + address) }

    private func save() {
        defaults.set(current, forKey: "server.current")
        defaults.set(history, forKey: "server.history")
    }
}
