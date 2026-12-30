import Foundation
import Network
import Observation

/// A protected control with its last known state (GET /api/protected).
struct ProtectedControl: Decodable, Hashable {
    var deviceId: String
    var code: String
    var deviceName: String
    var controlName: String
    var state: String
}
private struct ProtectedResponse: Decodable { let controls: [ProtectedControl] }

private struct RoomsPayload: Decodable {
    let rooms: [Room]
    var houseName: String?
    var aiAvailable: Bool?
    var locked: Bool?
    var lockInfo: LockInfo?
    var superProtected: SuperProtectedStatus?
    var mains: MainsRef?
    var me: Me?
    struct Me: Decodable { var username: String; var role: String }
}

/// A value shared with code that runs off the main actor.
final class LockedBox<T>: @unchecked Sendable {
    private let lock = NSLock()
    private var stored: T
    init(_ value: T) { stored = value }
    var value: T {
        get { lock.lock(); defer { lock.unlock() }; return stored }
        set { lock.lock(); stored = newValue; lock.unlock() }
    }
    /// Read-modify-write under the lock (a `value += 1` would race).
    func update(_ change: (inout T) -> Void) { lock.lock(); change(&stored); lock.unlock() }
}

/// The house as this app sees it: rooms, live values, favourites and the
/// app-wide flags (lock, setup gate). Every screen reads from here.
@MainActor
@Observable
final class HomeStore {
    /// Every room as the hub sends it; `rooms` leaves the mains plug out.
    private(set) var allRooms: [Room] = []
    private(set) var rooms: [Room] = []
    /// The mains power plug's switch, nil when none is chosen.
    private(set) var mains: MainsRef?
    private(set) var houseName = "Home"
    private(set) var values: [String: [String: JSONValue]] = [:] { didSet { updateMains() } }
    private(set) var offline: Set<String> = [] { didSet { updateMains() } }
    /// Grid / off / out / checking, with a short grace before "out".
    private(set) var mainsState = MainsWatch.State.checking
    private var mainsWatch = MainsWatch()
    /// How long the mains plug must stay unreachable before it counts as a power cut (tests shorten it).
    var mainsGrace: TimeInterval {
        get { mainsWatch.grace }
        set { mainsWatch.grace = newValue }
    }
    private var powerAlerts = PowerAlerts()
    private var mainsTimer: Task<Void, Never>?
    /// Power cut / power back (a local notification in the app; tests swap it).
    var onPowerAlert: (PowerAlerts.Alert, Date?) -> Void = { _, _ in }
    private(set) var live = false
    /// The sign-in QR of a TV that was scanned, waiting for a yes or no here (ApproveTv).
    var linkRequest: String?
    private(set) var favourites: [Favourite] = []
    private(set) var appLocked = false
    private(set) var lockReason: String?
    private(set) var setupGateOpen = false
    private(set) var aiAvailable = false
    private(set) var protectedControls: [ProtectedControl] = []
    private(set) var session: StoredSession?
    private(set) var loaded = false
    private(set) var pending: Set<String> = []
    /// "deviceId::code" of every control that belongs to a switch group.
    private(set) var grouped: Set<String> = []
    /// Pending one-time schedules, soonest first (HomeStore+Schedules.swift).
    var schedules: [Schedule] = []
    /// A mains voltage problem going on now, from the live stream; nil when none or not live.
    private(set) var quality: QualityState?
    /// The start of the problem whose banner was closed; it shows again for the next one.
    var qualityDismissed: Double?
    var lastError: String?
    var editMode: Bool {
        didSet { UserDefaults.standard.set(editMode, forKey: "sleek-edit-mode") }
    }

    private(set) var client: HubClient?
    /// The hub's home Wi-Fi address once it has answered as our hub; nil off the home
    /// Wi-Fi. Home Drive talks only to this, and the token goes there only after the check.
    private(set) var lanBase: URL? { didSet { lanBox.value = lanBase } }
    /// The same value for DriveClient, which reads it off the main actor. A new box per
    /// attach, so a DriveClient from a previous hub can never read this hub's address.
    private var lanBox = LockedBox<URL?>(nil)
    private(set) var drive: DriveClient?
    /// The hub has a drive set up (from /api/drive/status, which answers off the home Wi-Fi too); nil until it has said.
    private(set) var driveEnabled: Bool?
    /// The Drive upload tray; outlives the Drive screen so uploads carry on behind it.
    let driveUploads = DriveUploads()
    private var lanTask: Task<Void, Never>?
    private var netMonitor: NWPathMonitor?
    private(set) var onLost: () -> Void = {}
    private(set) var onUnauthorized: () -> Void = {}
    private let streamsLive: Bool
    private var eventsTask: Task<Void, Never>?
    private var pollTask: Task<Void, Never>?
    var noStreamRetry: UInt64 = 60
    /// Polling only runs while the app is on screen.
    var foreground = true

    /// `live: false` skips the event stream (tests).
    init(live: Bool = true) {
        streamsLive = live
        editMode = UserDefaults.standard.bool(forKey: "sleek-edit-mode")
    }

    var isAdmin: Bool { session?.isAdmin == true }
    var username: String { session?.username ?? "" }
    var canEdit: Bool { isAdmin && editMode }

    /// The hub id the session belongs to; background loops reconnect only to this hub.
    private var hubId: String?

    func attach(_ client: HubClient, session: StoredSession, hubId: String? = nil,
                onLost: @escaping () -> Void, onUnauthorized: @escaping () -> Void) {
        detach()
        self.client = client
        self.session = session
        self.hubId = hubId
        self.onLost = onLost
        self.onUnauthorized = onUnauthorized
        let box = LockedBox<URL?>(nil)
        lanBox = box
        drive = DriveClient(base: { box.value }, token: { client.token })
        refreshLan()
        if streamsLive { startLanMonitor() }
        if streamsLive { startEvents() }
    }

    func detach() {
        pause()
        drive?.invalidate()
        drive = nil
        client = nil
        driveEnabled = nil
        driveUploads.cancelAll()
        DriveThumbs.cache.removeAllObjects()
    }

    /// The hub is gone for now: stop streaming and polling (each request carries the token)
    /// but keep the house on screen behind the address screen.
    func pause() {
        lanTask?.cancel(); lanTask = nil; lanBase = nil
        netMonitor?.cancel(); netMonitor = nil
        eventsTask?.cancel(); pollTask?.cancel()
        eventsTask = nil; pollTask = nil
        live = false
        quality = nil
    }

    /// Is the same hub still answering at this address? A different box, or another hub,
    /// must not get our token.
    func stillOurHub() async -> Bool {
        guard let client, case .hub(let meta) = await client.probe() else { return false }
        return meta.hubId == hubId
    }

    // MARK: - Home Wi-Fi address

    /// Re-check the LAN address: on a network change, after attaching, and whenever Drive
    /// opens. The old address is dropped first, so a token never goes to a previous hub's.
    func refreshLan() {
        lanTask?.cancel()
        lanBase = nil
        guard let client, let hubId else { return }
        let config = client.probeConfiguration
        lanTask = Task { [weak self] in
            guard case .hub(let meta) = await client.probe(), meta.hubId == hubId, !Task.isCancelled else { return }
            let ok = await Lan.probe(lanUrl: meta.lanUrl, hubId: hubId, configuration: config)
            guard !Task.isCancelled, let self, self.client === client else { return }
            self.lanBase = Lan.pick(lanUrl: meta.lanUrl, probeOk: ok)
        }
    }

    /// Drive opened: re-check the address, unless an upload is running (it waits for the
    /// network-change probe instead of losing its address under it).
    func driveOpened() {
        if drive?.isUploading != true { refreshLan() }
    }

    private func startLanMonitor() {
        guard netMonitor == nil else { return }
        let monitor = NWPathMonitor()
        monitor.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(1500)) // let DHCP settle
                self?.refreshLan()
            }
        }
        monitor.start(queue: .global(qos: .utility))
        netMonitor = monitor
    }

    // MARK: - Loading

    func refresh() async {
        guard let client else { return }
        do {
            let r: RoomsPayload = try await client.get("/api/rooms")
            mains = r.mains
            allRooms = r.rooms
            rooms = Self.withoutMains(r.rooms, r.mains?.deviceId)
            updateMains()
            // The hub reads roles live, so a role change shows on the next refresh.
            if let me = r.me, me.username.lowercased() == session?.username.lowercased() { session?.role = me.role }
            if let name = r.houseName, !name.isEmpty { houseName = name }
            aiAvailable = r.aiAvailable ?? false
            appLocked = r.locked ?? false
            lockReason = r.lockInfo?.reason
            setupGateOpen = r.superProtected.map { !$0.configured } ?? false
            async let favs: FavouritesResponse? = try? client.get("/api/favourites")
            async let prot: ProtectedResponse? = isAdmin ? try? client.get("/api/protected", timeout: 30) : nil
            async let groups: SwitchGroupsResponse? = try? client.get("/api/switch-groups")
            async let sched: SchedulesResponse? = try? client.get("/api/schedules")
            async let drv: Void = checkDrive()
            let (f, p, g, sc, _) = await (favs, prot, groups, sched, drv)
            if let sc { schedules = sc.schedules }
            if let f { favourites = f.favourites }
            if let g { grouped = Set(g.groups.flatMap(\.members).map { $0.deviceId + "::" + $0.code }) }
            protectedControls = p?.controls ?? []
            loaded = true
            if !live { await refreshStatuses() }
        } catch {
            handle(error)
        }
    }

    func checkDrive() async {
        guard let client else { return }
        do {
            let d: DriveStatus = try await client.get("/api/drive/status")
            driveEnabled = d.enabled
        } catch HubError.server(404, _) {
            driveEnabled = false // a hub from before the drive
        } catch {}
    }

    /// Reads device states directly (no gateway stream), four at a time.
    func refreshStatuses(only ids: [String]? = nil, fresh: Bool = false) async {
        guard let client else { return }
        let targets = ids ?? allRooms.filter { !$0.isBlocked }.flatMap(\.devices).filter { $0.bluetooth != true }.map(\.id)
        for start in stride(from: 0, to: targets.count, by: 4) {
            let chunk = Array(targets[start..<min(start + 4, targets.count)])
            let results = await withTaskGroup(of: (String, [String: JSONValue]?).self) { group in
                for id in chunk {
                    group.addTask {
                        let path = "/api/devices/\(id)/status" + (fresh ? "?fresh=1" : "")
                        guard let r: StatusResponse = try? await client.get(path, timeout: 25), let status = r.status else { return (id, nil) }
                        return (id, Dictionary(status.map { ($0.code, $0.value) }, uniquingKeysWith: { a, _ in a }))
                    }
                }
                var out: [(String, [String: JSONValue]?)] = []
                for await r in group { out.append(r) }
                return out
            }
            for (id, map) in results {
                if let map { values[id] = map; offline.remove(id) } else { offline.insert(id) }
            }
        }
    }

    /// Asks one panel directly (?fresh=1). True when it answered.
    func fetchFresh(_ deviceId: String) async -> Bool {
        await refreshStatuses(only: [deviceId], fresh: true)
        return !offline.contains(deviceId)
    }

    // MARK: - Live events

    private func startEvents() {
        eventsTask = Task { [weak self] in
            var delay: UInt64 = 2
            while !Task.isCancelled {
                guard let client = self?.client else { return }
                do {
                    let streamed = try await client.streamEvents { name, data in
                        await self?.handleEvent(name, data)
                    }
                    // No device gateway, or one that is just restarting: poll, and ask again later.
                    if !streamed { delay = self?.noStreamRetry ?? 60 }
                } catch HubError.unauthorized {
                    self?.onUnauthorized(); return
                } catch is CancellationError {
                    return
                } catch {
                    // Dropped: the router's own checks decide whether the hub is gone.
                }
                self?.live = false
                self?.quality = nil // unknown until the stream is back
                self?.startPolling()
                // Reconnect (with the token) only once our own hub answers again; until then
                // report it lost and keep checking. The router pauses this loop if it agrees.
                while true {
                    try? await Task.sleep(nanoseconds: delay * 1_000_000_000)
                    delay = min(delay * 2, 30)
                    guard let self, !Task.isCancelled else { return }
                    if await self.stillOurHub() { break }
                    self.onLost()
                }
            }
        }
    }

    private func startPolling() {
        pollTask?.cancel()
        pollTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 20_000_000_000)
                guard let self, !Task.isCancelled, !self.live else { return }
                if self.foreground { await self.refreshStatuses() }
            }
        }
    }

    func handleEvent(_ name: String, _ data: Data) {
        let d = JSONDecoder()
        switch name {
        case "snapshot":
            guard let s = try? d.decode(SnapshotEvent.self, from: data) else { return }
            for device in s.devices {
                // Reachability first, so a down plug's cached values never read as "answering".
                if device.connected { offline.remove(device.id) } else { offline.insert(device.id) }
                if let status = device.status { values[device.id] = status }
            }
            quality = s.quality
            live = true
            pollTask?.cancel()
        case "change":
            guard let c = try? d.decode(ChangeEvent.self, from: data) else { return }
            values[c.deviceId, default: [:]][c.code] = c.value
            offline.remove(c.deviceId)
        case "state":
            guard let s = try? d.decode(StateEvent.self, from: data) else { return }
            if s.connected { offline.remove(s.deviceId) } else { offline.insert(s.deviceId) }
        case "quality":
            quality = try? d.decode(QualityState.self, from: data)
        case "lock":
            appLocked = true
            lockReason = (try? d.decode(LockInfo.self, from: data))?.reason
        case "unlock":
            appLocked = false
            lockReason = nil
        default:
            break
        }
    }

    // MARK: - Reading

    func value(_ deviceId: String, _ code: String) -> JSONValue? { values[deviceId]?[code] }

    func onCount(room: Room? = nil) -> Int {
        (room.map { [$0] } ?? rooms).reduce(0) { total, r in
            total + r.devices.reduce(0) { sum, device in
                sum + device.functions.filter { Controls.countsAsOn($0, value(device.id, $0.code)) }.count
            }
        }
    }

    /// The mains plug lives in the top bar only: rooms leave it out, and a room left empty by
    /// that goes too (a room that was empty already stays, like the web).
    nonisolated static func withoutMains(_ rooms: [Room], _ mainsId: String?) -> [Room] {
        guard let mainsId else { return rooms }
        return rooms.compactMap { r in
            let kept = r.devices.filter { $0.id != mainsId }
            if kept.isEmpty && !r.devices.isEmpty { return nil }
            return Room(id: r.id, name: r.name, devices: kept, locked: r.locked, unlocked: r.unlocked)
        }
    }

    var mainsDevice: UiDevice? {
        guard let id = mains?.deviceId else { return nil }
        return allRooms.lazy.flatMap(\.devices).first { $0.id == id }
    }

    /// true answering, false not answering, nil not heard from yet.
    func reachable(_ deviceId: String) -> Bool? {
        offline.contains(deviceId) ? false : values[deviceId] != nil ? true : nil
    }

    /// When the mains plug went down (shown as "since 9:40 PM" while out).
    var mainsDownSince: Date? { mainsState == .out ? mainsWatch.downSince : nil }

    var isSuperadmin: Bool { Power.canSwitchMains(username: username) }

    /// Re-reads the mains state after any change to its plug, and once more when the grace runs out.
    private func updateMains() {
        guard let m = mains else { mainsTimer?.cancel(); mainsState = .checking; return }
        let now = Date(), reach = reachable(m.deviceId)
        mainsWatch.observe(reachable: reach, now: now)
        let st = mainsWatch.state(reachable: reach, switchOn: value(m.deviceId, m.code)?.bool, now: now)
        if st != mainsState { mainsState = st }
        if let alert = powerAlerts.next(st) { onPowerAlert(alert, mainsWatch.downSince) }
        mainsTimer?.cancel(); mainsTimer = nil
        if st == .checking, let at = mainsWatch.outAt {
            mainsTimer = Task { [weak self] in
                try? await Task.sleep(for: .seconds(max(at.timeIntervalSinceNow, 0) + 0.05))
                guard !Task.isCancelled else { return }
                self?.updateMains()
            }
        }
    }

    /// While a readings sheet is open: asks the hub to re-measure every second for the next 6 s.
    func watchReadings(_ deviceId: String) async {
        _ = try? await client?.send("/api/devices/\(deviceId)/readings", timeout: 10)
    }

    /// Protected controls that are off right now (live value wins over the hub's last read).
    /// The mains plug shows its own state in the top bar, so it isn't listed.
    var protectedOff: [ProtectedControl] {
        protectedControls.filter { c in
            if c.state == "na" || c.deviceId == mains?.deviceId { return false }
            if let v = value(c.deviceId, c.code) { return v.bool != true }
            return c.state == "off"
        }
    }

    /// Panels that aren't answering (ignoring Bluetooth and locked rooms).
    var offlineCount: Int { OfflineList.count(OfflineList.groups(rooms: rooms, offline: offline)) }

    func room(_ id: String) -> Room? { rooms.first { $0.id == id } }

    func locate(_ deviceId: String) -> (Room, UiDevice)? {
        for r in rooms { if let d = r.devices.first(where: { $0.id == deviceId }) { return (r, d) } }
        return nil
    }

    func block(_ fn: DeviceFunction, _ device: UiDevice, _ room: Room, newValue: JSONValue?) -> Blocks.Reason? {
        Blocks.reason(fn, device, room, newValue: newValue,
                      Blocks.Context(isAdmin: isAdmin, appLocked: appLocked, setupGateOpen: setupGateOpen, offline: offline,
                                     isSuperadmin: isSuperadmin))
    }

    func inGroup(_ deviceId: String, _ code: String) -> Bool { grouped.contains(deviceId + "::" + code) }

    func isFavourite(_ deviceId: String, _ code: String) -> Bool {
        favourites.contains(Favourite(deviceId: deviceId, code: code))
    }

    // MARK: - Commands

    /// Optimistic: the tile changes at once and goes back if the hub refuses. Returns the error, if any.
    @discardableResult
    func send(_ deviceId: String, _ code: String, _ newValue: JSONValue) async -> String? {
        guard let client else { return nil }
        let key = deviceId + "::" + code
        let previous = value(deviceId, code)
        values[deviceId, default: [:]][code] = newValue
        pending.insert(key)
        defer { pending.remove(key) }
        do {
            try await client.send("/api/devices/\(deviceId)/commands", body: ["commands": [["code": code, "value": newValue.any]]])
            if !live {
                try? await Task.sleep(nanoseconds: 700_000_000)
                await refreshStatuses(only: [deviceId])
            }
            return nil
        } catch {
            values[deviceId, default: [:]][code] = previous
            handle(error)
            return error.localizedDescription
        }
    }

    func toggleFavourite(_ deviceId: String, _ code: String) async {
        guard let client else { return }
        let fav = Favourite(deviceId: deviceId, code: code)
        let before = favourites
        let adding = !favourites.contains(fav)
        if adding { favourites.append(fav) } else { favourites.removeAll { $0 == fav } }
        do {
            let r: FavouritesResponse = try await client.call("/api/favourites", body: ["deviceId": deviceId, "code": code, "favourite": adding])
            favourites = r.favourites
        } catch {
            favourites = before
            handle(error)
        }
    }

    /// All on / all off (protected stay on, locked rooms skipped by the hub). Returns a short summary.
    func master(on: Bool) async -> String {
        guard let client else { return "" }
        do {
            let r: CountsResponse = try await client.call("/api/master", body: ["on": on], timeout: 120)
            let n = r.ok ?? 0
            var text = "\(on ? "Turned on" : "Turned off") \(n) switch\(n == 1 ? "" : "es")"
            if let kept = r.skippedProtected, kept > 0 { text += " · \(kept) protected kept" }
            if !live { await refreshStatuses() }
            return text
        } catch {
            if case .unreachable? = error as? HubError { onLost() }
            return error.localizedDescription
        }
    }

    /// Admin: lift the loop-protection lock. Returns the hub's message on failure.
    func unlockApp() async -> String? {
        guard let client else { return nil }
        do {
            try await client.send("/api/lock", method: "PUT", body: ["locked": false])
            appLocked = false
            lockReason = nil
            return nil
        } catch {
            return error.localizedDescription
        }
    }

    struct LifelineOption: Identifiable, Hashable {
        let deviceId: String, code: String, label: String
        var id: String { deviceId + "::" + code }
    }

    /// Every on/off switch that could be the main network switch (SuperProtectedGate.tsx).
    var lifelineOptions: [LifelineOption] {
        rooms.flatMap { room in
            room.devices.filter { $0.bluetooth != true }.flatMap { d in
                d.functions.filter { $0.type == "Boolean" && !Controls.isChildLock($0) }
                    .map { LifelineOption(deviceId: d.id, code: $0.code, label: "\(room.name) · \(d.name) · \($0.name)") }
            }
        }
    }

    /// Admin: name the main network switch, or nil for "my network switch isn't smart".
    func setLifeline(_ option: LifelineOption?) async -> String? {
        guard let client else { return nil }
        let body: [String: Any] = option.map { ["deviceId": $0.deviceId, "code": $0.code] } ?? ["none": true]
        do {
            try await client.send("/api/super-protected", method: "PUT", body: body)
            await refresh()
            return nil
        } catch {
            return error.localizedDescription
        }
    }

    /// Unlocks a password-locked room for this session. Returns the hub's message on failure.
    func unlockRoom(_ id: String, password: String) async -> String? {
        guard let client else { return nil }
        do {
            try await client.send("/api/rooms/\(id)/unlock", body: ["password": password])
            await refresh()
            return nil
        } catch {
            if case .unreachable? = error as? HubError { onLost() }
            return error.localizedDescription
        }
    }

    /// One press on a TV's remote. Returns what to tell the user when it didn't work.
    func pressTvKey(_ tv: String, _ key: String) async -> String? {
        guard let client else { return nil }
        do {
            _ = try await client.send("/api/tvs/\(tv)/key", body: ["key": key])
            return nil
        } catch {
            if case .server(_, let message)? = error as? HubError { return message }
            handle(error)
            return error.localizedDescription
        }
    }

    /// Shared error handling: transport -> hub lost, 401 -> sign in again, else a message.
    func handle(_ error: Error) {
        switch error as? HubError {
        case .unreachable?: onLost()
        case .unauthorized?: onUnauthorized()
        default:
            if error is CancellationError { return }
            lastError = error.localizedDescription
        }
    }

    /// For one-off calls from screens: run it, route errors the shared way.
    @discardableResult
    func perform<T>(_ work: (HubClient) async throws -> T) async -> T? {
        guard let client else { return nil }
        do { return try await work(client) } catch { handle(error); return nil }
    }
}
