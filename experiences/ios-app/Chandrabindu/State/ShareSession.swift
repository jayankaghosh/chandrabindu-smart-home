import Foundation
import Observation
import UIKit
import UniformTypeIdentifiers
import WebRTC

let shareBackgroundStopped = "iPhone stopped the transfer in the background"

/// How a connection carries control messages and file bytes: WebRTC, or the hub's relay.
@MainActor
protocol ShareTransport: AnyObject {
    func send(ctl: Ctl)
    func close()
    /// Wait (briefly) until control messages already sent have left.
    func flush() async
    /// Send an accepted file's bytes.
    func sendFile(id: String, url: URL, size: Int64)
    func stopFile(id: String)
    /// Relay only: fetch an accepted file's pieces.
    func receiveFile(id: String, size: Int64)
}

extension ShareTransport {
    func flush() async {}
    func sendFile(id: String, url: URL, size: Int64) {}
    func stopFile(id: String) {}
    func receiveFile(id: String, size: Int64) {}
}

struct ShareFile: Identifiable, Equatable {
    enum Status { case waiting, active, done, cancelled, failed }
    let id: String
    /// Receiver: the offered name, then the saved (cleaned) name.
    var name: String
    let size: Int64
    let mime: String
    let outgoing: Bool
    var status: Status = .waiting
    var bytes: Int64 = 0
    var speed: Int64 = 0
    var note: String?
    /// Sender: the file being read. Receiver: the saved file once done (nil after moving it to Files).
    var source: URL?
    var saved: URL?
    var offered = false
    var doneSeen = false

    var unfinished: Bool { status == .waiting || status == .active }
    var isMedia: Bool { mime.hasPrefix("image/") || mime.hasPrefix("video/") }
}

/// One Nearby Share screen's peer: hello, the live receiver list, requests, and the
/// connection with its files (components/share/shareClient.ts).
@MainActor
@Observable
final class ShareSession {
    private(set) var role: ShareRole?
    private(set) var me: ShareHello?
    private(set) var starting = false
    private(set) var offLan = false
    private(set) var peers: [SharePeer] = []
    /// Receiver: senders asking to connect.
    private(set) var requests: [SharePeer] = []
    /// Sender: the receiver we asked.
    private(set) var waitingFor: SharePeer?
    private(set) var partner: SharePeer?
    private(set) var relay = false
    private(set) var files: [ShareFile] = []
    var notice: String?

    @ObservationIgnored private let client: ShareClient
    @ObservationIgnored private var transport: ShareTransport?
    /// Control channel open (or relay mode): offers can go out.
    @ObservationIgnored private var ready = false
    @ObservationIgnored private var incoming: [String: Incoming] = [:]
    @ObservationIgnored private var handles: [String: FileHandle] = [:]
    @ObservationIgnored private var speeds: [String: ShareSpeed] = [:]
    @ObservationIgnored private var eventsTask: Task<Void, Never>?
    @ObservationIgnored private var timeoutTask: Task<Void, Never>?
    @ObservationIgnored private var chain: Task<Void, Never>?
    @ObservationIgnored var bgTask = UIBackgroundTaskIdentifier.invalid
    /// A close sequence is still running: keep the background task until bye is out.
    @ObservationIgnored private var holdBackground = false
    /// Receiver: partner ICE that came before the offer (the web sends them in parallel).
    @ObservationIgnored private var earlyIce: [[String: Any]] = []
    /// Incoming files whose `f:<id>` channel closed before every byte arrived.
    @ObservationIgnored private var channelClosed: Set<String> = []
    /// The last close sequence (close, bye, drop the connection).
    @ObservationIgnored private(set) var closing: Task<Void, Never>?

    static let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share")
    /// Received files go straight to Files (On My iPhone > Chandrabindu > Received), outside the temp
    /// folder that leave() and start() clear, so a file the sender sees as done can't be lost.
    static let doneDir = URL.documentsDirectory.appendingPathComponent("Received")
    static func partURL(_ id: String) -> URL { dir.appendingPathComponent("\(id).part") }
    static var device: String { UIDevice.current.userInterfaceIdiom == .pad ? "tablet" : "phone" }

    init(client: ShareClient) { self.client = client }

    var inFlight: Bool { files.contains(where: \.unfinished) }

    // MARK: - Actions

    func start(role: ShareRole) {
        guard me == nil, !starting else { return }
        starting = true
        notice = nil
        try? FileManager.default.removeItem(at: Self.dir) // left over from a killed app
        Task { [weak self, client] in
            do {
                let h = try await client.hello(role: role, device: Self.device)
                guard let self else { return }
                self.starting = false
                self.me = h
                self.role = role
                self.eventsTask = Task { [weak self] in await self?.listen(h) }
            } catch {
                guard let self else { return }
                self.starting = false
                let e = error as? ShareError
                if e?.code == "lanOnly" { self.offLan = true }
                else if e?.status == 429 { self.notice = "Too many devices are using Nearby Share right now." }
                else { self.notice = "Can't reach your home hub." }
            }
        }
    }

    func request(_ peerId: String) {
        guard role == .send, partner == nil, waitingFor == nil, let p = peers.first(where: { $0.peerId == peerId }) else { return }
        notice = nil
        waitingFor = p
        signal("request", to: peerId) { [weak self] e in
            guard let self, self.waitingFor?.peerId == peerId else { return }
            self.waitingFor = nil
            self.notice = e.status == 409 ? pendingCopy(name: p.name, reason: "busy") : e.status == 404 ? "\(p.name) left" : "Can't reach your home hub."
        }
    }

    func answer(_ from: String, accept: Bool) {
        guard let p = requests.first(where: { $0.peerId == from }) else { return }
        requests.removeAll { $0.peerId == from }
        if accept {
            // The hub turns the other senders away; their prompts go too.
            requests = []
            notice = nil
            partner = p
        }
        signal(accept ? "accept" : "decline", to: from, accept ? [:] : ["reason": "declined"]) { [weak self] e in
            guard let self, accept, self.partner?.peerId == from else { return }
            self.endConnection(unfinished: .failed)
            self.notice = e.status == 404 ? "\(p.name) left" : "Can't reach your home hub."
        }
    }

    func add(files urls: [URL]) {
        guard role == .send, partner != nil else { urls.forEach(release); return }
        for u in urls {
            _ = u.startAccessingSecurityScopedResource()
            guard let n = try? u.resourceValues(forKeys: [.fileSizeKey]).fileSize else { release(u); continue }
            let mime = UTType(filenameExtension: u.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
            files.append(ShareFile(id: newFileId(), name: utf16Prefix(u.lastPathComponent, 255), size: Int64(n), mime: mime, outgoing: true, source: u))
        }
        pump()
    }

    func cancel(_ id: String) {
        guard let f = files.first(where: { $0.id == id }), f.unfinished else { return }
        if !f.outgoing || f.offered { transport?.send(ctl: .cancel(id)) }
        finish(id, .cancelled)
    }

    /// Close the connection: `close` on the channel, then `bye`, then drop it.
    func close() { hangUp(unfinished: .cancelled, note: nil) }

    /// The screen went away: close, say bye, delete every temp file (received files are kept).
    func leave() {
        close()
        eventsTask?.cancel()
        timeoutTask?.cancel()
        if let me { let client = client; let prev = chain; chain = Task { await prev?.value; try? await client.bye(me) } }
        for f in files where f.outgoing { release(f.source) }
        me = nil; role = nil; peers = []; requests = []; waitingFor = nil; files = []
        try? FileManager.default.removeItem(at: Self.dir)
        endBackgroundTask()
    }

    /// The background time ran out: unfinished files fail and the partner is told now,
    /// rather than waiting out the hub's 30 s expiry.
    /// The background task ends once close and bye are out, or after 2 s at most.
    func backgroundExpired() {
        hangUp(unfinished: .failed, note: shareBackgroundStopped)
        let id = bgTask
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(2))
            if self?.bgTask == id { self?.endBackgroundTask() }
        }
        if closing == nil { endBackgroundTask() }
    }

    func scene(background: Bool) {
        if background, inFlight, bgTask == .invalid {
            bgTask = UIApplication.shared.beginBackgroundTask(withName: "NearbyShare") { [weak self] in
                MainActor.assumeIsolated { self?.backgroundExpired() }
            }
        } else if !background {
            endBackgroundTask()
        }
    }

    /// A received file left the temp folder (moved to Files).
    func movedOut(_ id: String) {
        guard let i = index(id) else { return }
        files[i].saved = nil
        files[i].note = "Saved to Files"
    }

    func setNote(_ id: String, _ note: String) {
        if let i = index(id) { files[i].note = note }
    }

    // MARK: - Connection

    /// Use `transport` for the connection with `partner` (tests use a fake).
    func attach(transport: ShareTransport?, partner: SharePeer?, role: ShareRole, me: ShareHello? = nil) {
        self.transport = transport
        self.partner = partner
        self.role = role
        if let me { self.me = me }
    }

    /// Contract close order (shareProtocol.ts closeSequence): ctl close, then bye, then close the connection.
    private func hangUp(unfinished: ShareFile.Status, note: String?) {
        guard let p = partner else { closing = nil; return }
        transport?.send(ctl: .close)
        holdBackground = true
        let t = endConnection(unfinished: unfinished, note: note, keep: true)
        let bye = signal("bye", to: p.peerId)
        closing = Task { [weak self] in
            await t?.flush()
            await bye?.value
            t?.close()
            guard let self else { return }
            self.holdBackground = false
            if !self.inFlight { self.endBackgroundTask() }
        }
    }

    /// Drop the connection; files still going become `unfinished`. Back to waiting or the receiver list.
    /// With `keep`, the transport is handed back open instead of closed.
    @discardableResult
    private func endConnection(unfinished: ShareFile.Status, note: String? = nil, keep: Bool = false) -> ShareTransport? {
        ready = false
        timeoutTask?.cancel()
        for f in files where f.unfinished { finish(f.id, unfinished, note: note) }
        let t = transport
        transport = nil
        partner = nil
        relay = false
        earlyIce = []
        if !keep { t?.close() }
        return keep ? t : nil
    }

    /// Is `t` this session's current connection (not one being closed)?
    func owns(_ t: ShareTransport) -> Bool { transport === t }

    private func connect(_ p: SharePeer) {
        partner = p
        notice = nil
        let t = RtcTransport(session: self) { [weak self] type, data in self?.signal(type, to: p.peerId, data) }
        transport = t
        t.offer()
        timeoutTask = Task { [weak self] in
            try? await Task.sleep(for: ShareLimits.connectTimeout)
            guard let self, !Task.isCancelled, !self.ready, self.partner == p else { return }
            self.switchToRelay(announce: true)
        }
    }

    private func switchToRelay(announce: Bool) {
        guard let p = partner, let me, !relay else { return }
        transport?.close()
        relay = true
        // Queued offers line up behind the relay signal, so the receiver switches first.
        if announce { signal("relay", to: p.peerId) }
        transport = RelayTransport(session: self, client: client, me: me, partner: p.peerId) { [weak self] type, data in
            self?.signal(type, to: p.peerId, data)
        }
        ready = true
        // shareProtocol.ts relayResumes: files accepted before the switch start over through the relay.
        for f in files where !f.outgoing && f.status == .active {
            guard let h = handles[f.id], (try? h.truncate(atOffset: 0)) != nil, let i = index(f.id) else { transferFailed(f.id); continue }
            incoming[f.id] = Incoming(size: f.size)
            files[i].bytes = 0
            files[i].doneSeen = false
            channelClosed.remove(f.id)
            transport?.send(ctl: .accept(f.id))
            transport?.receiveFile(id: f.id, size: f.size)
        }
        pump()
    }

    func transportOpened(_ t: ShareTransport) {
        guard transport === t else { return }
        ready = true
        timeoutTask?.cancel()
        pump()
    }

    /// The direct link dropped under us. Their close or bye may still be on its way
    /// (shareProtocol.ts CLOSE_GRACE_MS), so it only counts as leaving after the grace.
    func transportLost(_ t: ShareTransport) {
        guard transport === t, ready, let p = partner else { return }
        Task { [weak self] in
            try? await Task.sleep(for: ShareLimits.closeGrace)
            guard let self, self.transport === t, self.partner == p else { return }
            self.endConnection(unfinished: .failed)
            self.notice = "\(p.name) left"
        }
    }

    /// Offer queued files while fewer than 3 are in flight.
    private func pump() {
        guard ready, partner != nil, let t = transport else { return }
        var busy = files.filter { $0.outgoing && $0.offered && $0.unfinished }.count
        for i in files.indices where busy < ShareLimits.maxInFlight && files[i].outgoing && !files[i].offered && files[i].status == .waiting {
            files[i].offered = true
            busy += 1
            let f = files[i]
            t.send(ctl: .offer(id: f.id, name: f.name, size: f.size, mime: f.mime))
        }
    }

    // MARK: - Hub events

    private func listen(_ h: ShareHello) async {
        while !Task.isCancelled, me == h {
            do {
                try await client.events(h) { [weak self] e, d in self?.onEvent(e, d) }
            } catch let e as ShareError where e.status == 401 || e.status == 403 {
                // The hub dropped us (a long time away): start over.
                guard me == h else { return }
                endConnection(unfinished: .failed)
                if e.code == "lanOnly" { offLan = true }
                me = nil; role = nil; peers = []; requests = []; waitingFor = nil
                return
            } catch {}
            if Task.isCancelled { return }
            try? await Task.sleep(for: .seconds(2))
        }
    }

    private func onEvent(_ event: String, _ data: Data) {
        let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        switch event {
        case "peers":
            struct List: Decodable { var peers: [SharePeer] }
            if let l = try? JSONDecoder().decode(List.self, from: data) { peers = l.peers }
        case "gone":
            guard let id = o["peerId"] as? String else { return }
            peers.removeAll { $0.peerId == id }
            requests.removeAll { $0.peerId == id }
            if let w = waitingFor, w.peerId == id { waitingFor = nil; notice = "\(w.name) left" }
            if let p = partner, p.peerId == id { endConnection(unfinished: .failed); notice = "\(p.name) left" }
        case "signal":
            guard let from = o["from"] as? String, let type = o["type"] as? String else { return }
            onSignal(from: from, type: type, data: o["data"] as? [String: Any] ?? [:])
        default: break
        }
    }

    func onSignal(from: String, type: String, data: [String: Any]) {
        let fromPartner = partner?.peerId == from
        switch type {
        case "request":
            guard role == .receive else { return }
            let p = SharePeer(peerId: from, name: data["name"] as? String ?? "Someone", device: data["device"] as? String ?? "computer",
                              guest: data["guest"] as? Bool ?? false)
            requests.removeAll { $0.peerId == from }
            requests.append(p)
        case "accept":
            guard let w = waitingFor, w.peerId == from else { return }
            waitingFor = nil
            connect(w)
        case "decline":
            guard let w = waitingFor, w.peerId == from else { return }
            waitingFor = nil
            notice = pendingCopy(name: w.name, reason: data["reason"] as? String ?? "declined")
        case "bye":
            requests.removeAll { $0.peerId == from }
            if let p = partner, fromPartner { endConnection(unfinished: .cancelled); notice = "\(p.name) closed the connection" }
        case "offer", "answer", "ice":
            guard fromPartner, !relay else { return }
            if type == "ice", transport == nil, role == .receive { earlyIce.append(data); return }
            if type == "offer", transport == nil, role == .receive {
                let t = RtcTransport(session: self) { [weak self] type, data in self?.signal(type, to: from, data) }
                transport = t
                t.remote(type: type, data: data)
                // The transport holds these until the offer is set as the remote description.
                earlyIce.forEach { t.remote(type: "ice", data: $0) }
                earlyIce = []
                return
            }
            (transport as? RtcTransport)?.remote(type: type, data: data)
        case "relay":
            if fromPartner { switchToRelay(announce: false) }
        case "ctl":
            // A ctl signal means the sender is on the relay, even if its relay signal was lost.
            if fromPartner, !relay { switchToRelay(announce: false) }
            guard fromPartner, relay, let d = try? JSONSerialization.data(withJSONObject: data),
                  let m = parseCtl(String(decoding: d, as: UTF8.self)) else { return }
            handle(m)
        default: break
        }
    }

    /// Signals go out one at a time, in order (an offer must reach the hub before its ICE).
    @discardableResult
    private func signal(_ type: String, to: String, _ data: [String: Any] = [:], onError: ((ShareError) -> Void)? = nil) -> Task<Void, Never>? {
        guard let me else { return nil }
        let client = client, prev = chain
        chain = Task {
            await prev?.value
            do { try await client.signal(me, to: to, type: type, data: data) }
            catch { if let e = error as? ShareError { onError?(e) } }
        }
        return chain
    }

    // MARK: - Files

    private func index(_ id: String) -> Int? { files.firstIndex { $0.id == id } }

    func handle(_ m: Ctl) {
        switch m {
        case .offer(let id, let name, let size, let mime):
            guard role == .receive, partner != nil, index(id) == nil else { return }
            files.append(ShareFile(id: id, name: name, size: size, mime: mime, outgoing: false, status: .active))
            do {
                try FileManager.default.createDirectory(at: Self.dir, withIntermediateDirectories: true)
                guard FileManager.default.createFile(atPath: Self.partURL(id).path, contents: nil) else { throw CocoaError(.fileWriteUnknown) }
                handles[id] = try FileHandle(forWritingTo: Self.partURL(id))
            } catch {
                transport?.send(ctl: .cancel(id))
                finish(id, .failed)
                return
            }
            incoming[id] = Incoming(size: size)
            transport?.send(ctl: .accept(id))
            transport?.receiveFile(id: id, size: size)
        case .accept(let id):
            guard let i = index(id), files[i].outgoing, files[i].offered, files[i].status == .waiting, let src = files[i].source else { return }
            files[i].status = .active
            transport?.sendFile(id: id, url: src, size: files[i].size)
        case .done(let id):
            guard let i = index(id), !files[i].outgoing, files[i].status == .active else { return }
            files[i].doneSeen = true
            // Bytes on the file channel (or relay) can still be on their way, unless that channel already closed.
            if incoming[id]?.complete == true { save(id) } else if channelClosed.contains(id) { transferFailed(id) }
        case .received(let id):
            guard let i = index(id), files[i].outgoing, files[i].status == .active else { return }
            files[i].bytes = files[i].size
            finish(id, .done)
        case .cancel(let id):
            if index(id) != nil { finish(id, .cancelled) }
        case .close:
            guard let p = partner else { return }
            endConnection(unfinished: .cancelled)
            notice = "\(p.name) closed the connection"
        }
    }

    /// File bytes for an accepted incoming file, written straight to its temp file.
    func receive(_ data: Data, for id: String) {
        guard var inc = incoming[id], let h = handles[id], let i = index(id) else { return }
        let ok = inc.add(data.count)
        incoming[id] = inc
        guard ok, (try? h.write(contentsOf: data)) != nil else { transferFailed(id); return }
        progress(i, inc.got, data.count)
        if files[i].doneSeen && inc.complete { save(id) }
    }

    /// The sender closed the file's channel: everything it sent has arrived.
    func fileChannelClosed(_ id: String) {
        guard let i = index(id), !files[i].outgoing, files[i].status == .active, incoming[id]?.complete != true else { return }
        if files[i].doneSeen { transferFailed(id) } else { channelClosed.insert(id) }
    }

    func sent(_ id: String, bytes: Int64) {
        guard let i = index(id), files[i].status == .active, bytes > files[i].bytes else { return }
        progress(i, bytes, Int(bytes - files[i].bytes))
    }

    func sentAll(_ id: String) {
        guard let i = index(id), files[i].status == .active else { return }
        transport?.send(ctl: .done(id))
    }

    func transferFailed(_ id: String) {
        guard let i = index(id), files[i].unfinished else { return }
        transport?.send(ctl: .cancel(id))
        finish(id, .failed)
    }

    private func progress(_ i: Int, _ total: Int64, _ delta: Int) {
        let now = Date().timeIntervalSinceReferenceDate
        speeds[files[i].id, default: ShareSpeed()].add(Int64(delta), at: now)
        files[i].bytes = total
        files[i].speed = speeds[files[i].id]?.perSecond(at: now) ?? 0
    }

    private func save(_ id: String) {
        guard let i = index(id) else { return }
        try? handles.removeValue(forKey: id)?.close()
        incoming[id] = nil
        let fm = FileManager.default
        let taken = Set((try? fm.contentsOfDirectory(atPath: Self.doneDir.path)) ?? [])
        let out = Self.doneDir.appendingPathComponent(cleanFileName(files[i].name, taken: taken))
        do {
            try fm.createDirectory(at: Self.doneDir, withIntermediateDirectories: true)
            try fm.moveItem(at: Self.partURL(id), to: out)
        } catch { transferFailed(id); return }
        files[i].saved = out
        files[i].name = out.lastPathComponent
        files[i].bytes = files[i].size
        transport?.send(ctl: .received(id))
        finish(id, .done)
    }

    private func finish(_ id: String, _ status: ShareFile.Status, note: String? = nil) {
        guard let i = index(id), files[i].unfinished else { return }
        files[i].status = status
        files[i].speed = 0
        if let note { files[i].note = note }
        speeds[id] = nil
        if files[i].outgoing {
            transport?.stopFile(id: id)
            release(files[i].source)
        } else {
            transport?.stopFile(id: id)
            try? handles.removeValue(forKey: id)?.close()
            incoming[id] = nil
            channelClosed.remove(id)
            if status != .done { try? FileManager.default.removeItem(at: Self.partURL(id)) }
        }
        if !inFlight, !holdBackground { endBackgroundTask() }
        pump()
    }

    /// Give up a picked file: end Files access, or delete our own copy of a photo.
    private func release(_ u: URL?) {
        guard let u else { return }
        u.stopAccessingSecurityScopedResource()
        if u.deletingLastPathComponent().lastPathComponent.hasPrefix("drive-pick-") {
            try? FileManager.default.removeItem(at: u.deletingLastPathComponent())
        }
    }

    private func endBackgroundTask() {
        guard bgTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(bgTask)
        bgTask = .invalid
    }
}

// MARK: - WebRTC

/// The direct link: one peer connection, the `ctl` channel and an `f:<id>` channel per file.
/// WebRTC calls back on its own thread; everything is handed to the main actor in order.
@MainActor
final class RtcTransport: NSObject, ShareTransport {
    private static let factory = RTCPeerConnectionFactory()
    private static let constraints = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)

    private final class Outgoing {
        let handle: FileHandle
        let size: Int64
        let channel: RTCDataChannel
        var offset: Int64 = 0
        init(handle: FileHandle, size: Int64, channel: RTCDataChannel) { self.handle = handle; self.size = size; self.channel = channel }
    }

    private weak var session: ShareSession?
    private let signal: (String, [String: Any]) -> Void
    private var pc: RTCPeerConnection?
    private var ctl: RTCDataChannel?
    private var channels: [String: RTCDataChannel] = [:]
    private var outgoing: [String: Outgoing] = [:]
    private var pendingIce: [RTCIceCandidate] = []
    private var haveRemote = false

    init(session: ShareSession, signal: @escaping (String, [String: Any]) -> Void) {
        self.session = session
        self.signal = signal
        super.init()
        let config = RTCConfiguration()
        config.iceServers = []
        config.sdpSemantics = .unifiedPlan
        pc = Self.factory.peerConnection(with: config, constraints: Self.constraints, delegate: self)
    }

    private static func channelConfig() -> RTCDataChannelConfiguration {
        let c = RTCDataChannelConfiguration()
        c.isOrdered = true
        return c
    }

    private nonisolated static func main(_ work: @escaping @MainActor () -> Void) {
        DispatchQueue.main.async { MainActor.assumeIsolated(work) }
    }

    /// Sender: the control channel, then the offer.
    func offer() {
        guard let pc else { return }
        ctl = pc.dataChannel(forLabel: "ctl", configuration: Self.channelConfig())
        ctl?.delegate = self
        pc.offer(for: Self.constraints) { @Sendable sdp, _ in
            guard let sdp else { return }
            RtcTransport.main { [weak self] in self?.setLocal(sdp, type: "offer") }
        }
    }

    private func setLocal(_ sdp: RTCSessionDescription, type: String) {
        pc?.setLocalDescription(sdp) { _ in }
        signal(type, ["sdp": sdp.sdp])
    }

    func remote(type: String, data: [String: Any]) {
        guard let pc else { return }
        if type == "ice" {
            guard let cand = data["candidate"] as? String, !cand.isEmpty else { return }
            let c = RTCIceCandidate(sdp: cand, sdpMLineIndex: Int32((data["sdpMLineIndex"] as? NSNumber)?.intValue ?? 0), sdpMid: data["sdpMid"] as? String)
            if haveRemote { pc.add(c) { _ in } } else { pendingIce.append(c) }
            return
        }
        guard let sdp = data["sdp"] as? String else { return }
        pc.setRemoteDescription(RTCSessionDescription(type: type == "offer" ? .offer : .answer, sdp: sdp)) { @Sendable err in
            guard err == nil else { return }
            RtcTransport.main { [weak self] in
                guard let self, let pc = self.pc else { return }
                self.haveRemote = true
                self.pendingIce.forEach { pc.add($0) { _ in } }
                self.pendingIce = []
                guard type == "offer" else { return }
                pc.answer(for: Self.constraints) { @Sendable sdp, _ in
                    guard let sdp else { return }
                    RtcTransport.main { [weak self] in self?.setLocal(sdp, type: "answer") }
                }
            }
        }
    }

    func send(ctl m: Ctl) {
        guard let ctl, ctl.readyState == .open else { return }
        ctl.sendData(RTCDataBuffer(data: Data(encodeCtl(m).utf8), isBinary: false))
    }

    /// Up to 1 s for the control channel's buffered messages (the close) to leave.
    func flush() async {
        for _ in 0..<50 {
            guard let ctl, ctl.readyState == .open, ctl.bufferedAmount > 0 else { return }
            try? await Task.sleep(for: .milliseconds(20))
        }
    }

    func close() {
        session = nil
        outgoing.values.forEach { try? $0.handle.close() }
        outgoing = [:]
        channels.values.forEach { $0.close() }
        channels = [:]
        ctl?.close()
        pc?.close()
        pc = nil
    }

    func sendFile(id: String, url: URL, size: Int64) {
        guard let pc, let h = try? FileHandle(forReadingFrom: url),
              let ch = pc.dataChannel(forLabel: "f:\(id)", configuration: Self.channelConfig()) else { session?.transferFailed(id); return }
        ch.delegate = self
        channels[id] = ch
        outgoing[id] = Outgoing(handle: h, size: size, channel: ch)
        pump(id)
    }

    func stopFile(id: String) {
        if let o = outgoing.removeValue(forKey: id) { try? o.handle.close() }
        channels.removeValue(forKey: id)?.close()
    }

    /// Send 64 KiB messages until 4 MiB are buffered; the buffered-amount callback resumes it.
    private func pump(_ id: String) {
        guard let o = outgoing[id], o.channel.readyState == .open else { return }
        while o.offset < o.size, !shouldPause(buffered: o.channel.bufferedAmount) {
            let n = Int(min(Int64(ShareLimits.chunk), o.size - o.offset))
            guard let d = try? o.handle.read(upToCount: n), d.count == n,
                  o.channel.sendData(RTCDataBuffer(data: d, isBinary: true)) else { session?.transferFailed(id); return }
            o.offset += Int64(n)
            session?.sent(id, bytes: o.offset - Int64(o.channel.bufferedAmount))
        }
        guard o.offset == o.size else { return }
        outgoing[id] = nil
        try? o.handle.close()
        session?.sentAll(id)
        o.channel.close() // closes once the buffered bytes are out
        channels[id] = nil
    }

    private func stateChanged(_ label: String, _ state: RTCDataChannelState) {
        if label == "ctl" {
            if state == .open { session?.transportOpened(self) }
            else if state == .closed { session?.transportLost(self) }
        } else if label.hasPrefix("f:") {
            let id = String(label.dropFirst(2))
            if state == .open { pump(id) }
            else if state == .closed { channels[id] = nil; session?.fileChannelClosed(id) }
        }
    }
}

extension RtcTransport: RTCPeerConnectionDelegate, RTCDataChannelDelegate {
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    nonisolated func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {}
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}

    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCPeerConnectionState) {
        guard newState == .failed else { return }
        Self.main { [weak self] in if let self { self.session?.transportLost(self) } }
    }

    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
        let data: [String: Any] = ["candidate": candidate.sdp, "sdpMid": candidate.sdpMid ?? NSNull(), "sdpMLineIndex": candidate.sdpMLineIndex]
        Self.main { [weak self] in self?.signal("ice", data) }
    }

    /// Receiver: a channel the sender opened. The delegate is set here, before any message can be dropped.
    nonisolated func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {
        dataChannel.delegate = self
        let label = dataChannel.label, state = dataChannel.readyState
        Self.main { [weak self] in
            guard let self else { return }
            if label == "ctl" { self.ctl = dataChannel } else if label.hasPrefix("f:") { self.channels[String(label.dropFirst(2))] = dataChannel }
            if state == .open { self.stateChanged(label, state) }
        }
    }

    nonisolated func dataChannelDidChangeState(_ dataChannel: RTCDataChannel) {
        let label = dataChannel.label, state = dataChannel.readyState
        Self.main { [weak self] in self?.stateChanged(label, state) }
    }

    nonisolated func dataChannel(_ dataChannel: RTCDataChannel, didReceiveMessageWith buffer: RTCDataBuffer) {
        let label = dataChannel.label, data = buffer.data, binary = buffer.isBinary
        Self.main { [weak self] in
            guard let self, let session = self.session, session.owns(self) else { return }
            if label == "ctl" {
                if !binary, let m = parseCtl(String(decoding: data, as: UTF8.self)) { session.handle(m) }
            } else if label.hasPrefix("f:"), binary {
                session.receive(data, for: String(label.dropFirst(2)))
            }
        }
    }

    nonisolated func dataChannel(_ dataChannel: RTCDataChannel, didChangeBufferedAmount amount: UInt64) {
        guard amount <= ShareLimits.lowWater, dataChannel.label.hasPrefix("f:") else { return }
        let id = String(dataChannel.label.dropFirst(2))
        Self.main { [weak self] in self?.pump(id) }
    }
}

// MARK: - Relay

/// The slow path through the hub: control messages as `ctl` signals, bytes as 1 MiB pieces.
@MainActor
final class RelayTransport: ShareTransport {
    private weak var session: ShareSession?
    private let client: ShareClient
    private let me: ShareHello
    private let partner: String
    private let signal: (String, [String: Any]) -> Void
    private var tasks: [String: Task<Void, Never>] = [:]

    init(session: ShareSession, client: ShareClient, me: ShareHello, partner: String, signal: @escaping (String, [String: Any]) -> Void) {
        self.session = session
        self.client = client
        self.me = me
        self.partner = partner
        self.signal = signal
    }

    func send(ctl m: Ctl) {
        guard let o = (try? JSONSerialization.jsonObject(with: Data(encodeCtl(m).utf8))) as? [String: Any] else { return }
        signal("ctl", o)
    }

    func close() {
        session = nil
        tasks.values.forEach { $0.cancel() }
        tasks = [:]
    }

    func stopFile(id: String) { tasks.removeValue(forKey: id)?.cancel() }

    /// One PUT at a time in seq order. A full queue (429) means the receiver is behind: try again.
    func sendFile(id: String, url: URL, size: Int64) {
        let (client, me, to) = (client, me, partner)
        tasks[id] = Task { [weak self] in
            guard let h = try? FileHandle(forReadingFrom: url) else { self?.session?.transferFailed(id); return }
            defer { try? h.close() }
            var seq = 0, failures = 0
            while Int64(seq) * Int64(ShareLimits.relayPiece) < size, !Task.isCancelled {
                let offset = Int64(seq) * Int64(ShareLimits.relayPiece)
                let n = Int(min(Int64(ShareLimits.relayPiece), size - offset))
                guard (try? h.seek(toOffset: UInt64(offset))) != nil, let d = try? h.read(upToCount: n), d.count == n else {
                    self?.session?.transferFailed(id); return
                }
                do {
                    try await client.relayPut(me, to: to, file: id, seq: seq, bytes: d)
                    seq += 1
                    failures = 0
                    self?.session?.sent(id, bytes: offset + Int64(n))
                } catch let e as ShareError {
                    if e.status == 410 { return }
                    if e.status == 409, let x = e.expected { seq = x; continue }
                    let full = e.status == 429 || e.status == 503 // the hub is full or busy: try again
                    if !full { failures += 1 }
                    if failures > 5 || (400..<500).contains(e.status) && !full { self?.session?.transferFailed(id); return }
                    try? await Task.sleep(for: .seconds(failures))
                } catch { return }
            }
            if !Task.isCancelled { self?.session?.sentAll(id) }
        }
    }

    /// GET seq 0, 1, 2 ... until the whole file is here; the hub answers 204 after waiting 25 s.
    func receiveFile(id: String, size: Int64) {
        let (client, me, from) = (client, me, partner)
        tasks[id] = Task { [weak self] in
            var seq = 0, got: Int64 = 0, failures = 0
            while got < size, !Task.isCancelled {
                do {
                    guard let d = try await client.relayGet(me, from: from, file: id, seq: seq) else { continue }
                    seq += 1
                    got += Int64(d.count)
                    failures = 0
                    self?.session?.receive(d, for: id)
                } catch let e as ShareError {
                    if e.status == 410 { return }
                    failures += 1
                    if failures > 5 || (400..<500).contains(e.status) { self?.session?.transferFailed(id); return }
                    try? await Task.sleep(for: .seconds(failures))
                } catch { return }
            }
        }
    }
}
