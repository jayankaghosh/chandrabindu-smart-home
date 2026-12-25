import Foundation
import Network
import Observation

protocol HubProbing {
    func probe(_ address: String) async -> Probe
}

struct LiveProber: HubProbing {
    func probe(_ address: String) async -> Probe { await HubClient(base: address).probe() }
}

enum ServerReason: Equatable {
    case firstRun
    case unreachable(String)
    case notHub(String)
}

/// Where the app is: splash, the hub address screen, setup, sign-in or home.
@MainActor
@Observable
final class AppRouter {
    enum Phase: Equatable {
        case splash
        case server(ServerReason)
        case onboarding
        case login
        case home
    }

    /// What a signed-in person sees: the choice of Home Control or Drive, or one of the two.
    enum Side: Equatable { case start, house, theatre }

    private(set) var phase: Phase = .splash
    /// Every launch and every sign-in begins with the choice; whatever opens the app at a definite place sets this instead.
    var side: Side = .start
    /// True while the address screen covers a home screen that lost the hub,
    /// so the app comes back to the same place when the hub answers again.
    private(set) var homeBehind = false
    private(set) var client: HubClient?
    private(set) var session: StoredSession?
    /// Bumps every time the app (re)enters home, so the house store reconnects.
    private(set) var homeEntries = 0
    /// One-off message for the sign-in screen ("Your session ended…").
    var notice: String?
    let servers: ServerStore
    private let prober: HubProbing
    private var sessionKey: String?
    private var retryTask: Task<Void, Never>?
    private var pathMonitor: NWPathMonitor?

    private let configuration: URLSessionConfiguration

    init(servers: ServerStore = ServerStore(), prober: HubProbing = LiveProber(), configuration: URLSessionConfiguration = .default) {
        self.servers = servers
        self.prober = prober
        self.configuration = configuration
    }

    static func unreachableCopy(_ address: String) -> String {
        "Can't reach your home at \(address). Has it moved, or do you have another address?"
    }

    var address: String? { servers.current }

    /// Check the saved hub and go wherever that leads.
    func start() async {
        guard let address = servers.current else {
            // First launch: most homes run the hub at the usual address.
            let probe = await prober.probe(ServerStore.defaultAddress)
            if case .hub = probe {
                servers.remember(ServerStore.defaultAddress)
                route(ServerStore.defaultAddress, probe)
            } else {
                phase = .server(.firstRun)
            }
            return
        }
        route(address, await prober.probe(address))
    }

    /// The address screen's Connect (typed or tapped). Returns an error to show, or nil.
    func connect(_ raw: String) async -> String? {
        guard let address = ServerStore.normalize(raw) else {
            return "That doesn't look like an address. Try something like 192.168.68.68."
        }
        let probe = await prober.probe(address)
        switch probe {
        case .unreachable:
            return "Nothing answered at \(address). Check the address and that you're on your home Wi-Fi."
        case .notHub:
            return "That address answered, but it isn't your Chandrabindu hub."
        case .hub:
            servers.remember(address)
            route(address, probe)
            return nil
        }
    }

    private func route(_ address: String, _ probe: Probe) {
        switch probe {
        case .unreachable:
            phase = .server(.unreachable(address))
        case .notHub:
            phase = .server(.notHub(address))
        case .hub(let meta):
            servers.setHubId(meta.hubId, for: address)
            let key = servers.sessionKey(for: address, hubId: meta.hubId)
            let c = HubClient(base: address, configuration: configuration)
            sessionKey = key
            session = servers.session(for: key)
            c.token = session?.token
            client = c
            homeBehind = false
            if meta.onboarded == false { phase = .onboarding }
            else if session != nil { phase = .home; homeEntries += 1 }
            else { phase = .login }
        }
    }

    /// The authenticator step after a correct password, while it is open.
    private(set) var twoFactor: TwoFactorChallenge?
    /// Backup codes to show once, after setting up an authenticator, before the house.
    private(set) var backupCodes: [String]?
    private var pendingSession: StoredSession?

    /// Sign in with a username and password. Returns an error to show, or nil.
    /// When the house requires an authenticator, opens the code step instead.
    func login(username: String, password: String) async -> String? {
        guard let client else { return "Connect to your hub first." }
        do {
            let r: LoginResponse = try await client.call("/api/auth/login", body: ["username": username, "password": password])
            if let step = r.challengeStep { twoFactor = step; return nil }
            guard let s = r.session else { return HubError.badResponse.localizedDescription }
            signedIn(s)
            return nil
        } catch HubError.unauthorized {
            return "Wrong username or password."
        } catch HubError.unreachable {
            await hubLost()
            return HubError.unreachable.localizedDescription
        } catch {
            return error.localizedDescription
        }
    }

    /// Redeems the code step with an authenticator or backup code. Returns an error
    /// to show, or nil. A first-time setup shows the backup codes before the house.
    func verifyCode(_ code: String) async -> String? {
        guard let client, let step = twoFactor else { return "Sign in again." }
        do {
            let r: LoginResponse = try await client.call("/api/auth/2fa",
                body: ["challenge": step.challenge, "code": code.trimmingCharacters(in: .whitespacesAndNewlines)])
            guard let s = r.session else { return HubError.badResponse.localizedDescription }
            twoFactor = nil
            if let codes = r.backupCodes, !codes.isEmpty {
                pendingSession = s
                backupCodes = codes
            } else {
                signedIn(s)
            }
            return nil
        } catch HubError.unauthorized {
            twoFactor = nil
            notice = "That took too long. Sign in again."
            return notice
        } catch HubError.unreachable {
            await hubLost()
            return HubError.unreachable.localizedDescription
        } catch {
            return error.localizedDescription
        }
    }

    /// The backup codes were seen: open the house.
    func finishTwoFactor() {
        backupCodes = nil
        if let s = pendingSession { pendingSession = nil; signedIn(s) }
    }

    /// Back to the password from the code step.
    func cancelTwoFactor() { twoFactor = nil }

    /// After sign-in hands back a token.
    func signedIn(_ s: StoredSession) {
        keep(s)
        notice = nil
        phase = .home
        homeEntries += 1
    }

    private func keep(_ s: StoredSession) {
        guard let key = sessionKey else { return }
        servers.setSession(s, for: key)
        session = s
        client?.token = s.token
    }

    private struct OnboardResponse: Decodable { var token: String }

    /// First-run setup, step 1 (OnboardingWizard.tsx): name the home and set the admin password.
    /// Keeps the admin token but stays on setup for the cloud step.
    func onboard(password: String, confirm: String, houseName: String) async -> String? {
        if password.count < 4 { return "Password must be at least 4 characters" }
        if password != confirm { return "Passwords don't match" }
        guard let client else { return "Connect to your hub first." }
        do {
            let r: OnboardResponse = try await client.call("/api/onboarding/password",
                body: ["password": password, "houseName": houseName.trimmingCharacters(in: .whitespaces)])
            keep(StoredSession(token: r.token, username: "admin", role: "admin"))
            return nil
        } catch HubError.unreachable {
            await hubLost()
            return HubError.unreachable.localizedDescription
        } catch {
            return error.localizedDescription
        }
    }

    /// Setup is done (synced, or devices added by hand): open the house.
    func finishOnboarding() {
        guard session != nil else { return }
        phase = .home
        homeEntries += 1
    }

    private var checkingLost = false

    /// A request failed in transport. Ask the hub first: a slow command on a cold panel
    /// times out too, and that is not a lost hub. Only when it doesn't answer (or another
    /// box or hub answers) does the address screen go over the app.
    func hubLost() async {
        guard case .home = phase, let address = servers.current, !checkingLost else { return }
        checkingLost = true
        defer { checkingLost = false }
        if case .hub(let meta) = await prober.probe(address), meta.hubId == servers.hubId(for: address) { return }
        guard case .home = phase, address == servers.current else { return }
        homeBehind = true
        phase = .server(.unreachable(address))
    }

    /// The id of the hub the current session belongs to.
    var hubId: String? { servers.current.flatMap { servers.hubId(for: $0) } }

    /// The hub rejected the token (password changed, user removed).
    func unauthorized() {
        clearSession()
        notice = "Your session ended. Please sign in again."
        phase = .login
    }

    func signOut() {
        if let client { Task { try? await client.send("/api/auth/logout") } }
        clearSession()
        phase = .login
    }

    /// A password change re-issued the session: keep this phone signed in, without leaving the screen.
    func replaceToken(_ token: String) {
        guard var s = session, let key = sessionKey else { return }
        s.token = token
        servers.setSession(s, for: key)
        session = s
        client?.token = token
    }

    /// Settings > Hub address: open the address screen on purpose.
    func changeServer() {
        homeBehind = false
        phase = .server(.firstRun)
    }

    private func clearSession() {
        if let key = sessionKey { servers.setSession(nil, for: key) }
        session = nil
        client?.token = nil
        homeBehind = false
        side = .start
    }

    // MARK: - Coming back on its own

    /// Retry every 20 s while the hub is unreachable, and at once when the
    /// network changes. Call `foregrounded()` when the app becomes active.
    func startMonitoring() {
        guard pathMonitor == nil else { return }
        let monitor = NWPathMonitor()
        monitor.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            Task { @MainActor in await self?.retryIfWaiting() }
        }
        monitor.start(queue: .global(qos: .utility))
        pathMonitor = monitor
        retryTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(20))
                await self?.retryIfWaiting()
            }
        }
    }

    func foregrounded() async { await retryIfWaiting() }

    private func retryIfWaiting() async {
        guard case .server(.unreachable(let address)) = phase, address == servers.current else { return }
        let probe = await prober.probe(address)
        if case .hub = probe { route(address, probe) }
    }
}
