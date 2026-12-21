import XCTest
import UIKit
@testable import Chandrabindu

private final class FakeShareTransport: ShareTransport {
    var sent: [Ctl] = []
    var closed = false
    /// Whether `bye` had reached the hub when the connection was closed.
    var byeBeforeClose: Bool?
    func send(ctl: Ctl) { sent.append(ctl) }
    /// Like a real channel, the close message takes a moment to leave.
    func flush() async { try? await Task.sleep(for: .milliseconds(150)) }
    func close() { closed = true; byeBeforeClose = ShareSessionTests.signals("bye").count > 0 }
}

private let me = ShareHello(peerId: "me", peerToken: "tok", name: "joy", guest: false)
private let ria = SharePeer(peerId: "p1", name: "Ria (guest)", device: "computer", guest: true)

private func stubClient() -> ShareClient {
    StubProtocol.replies["/api/share/signal"] = .init(status: 200, body: #"{"ok":true}"#)
    StubProtocol.replies["/api/share/bye"] = .init(status: 200, body: #"{"ok":true}"#)
    return ShareClient(base: URL(string: "http://127.0.0.1:9")!, token: nil, configuration: StubProtocol.configuration)
}

@MainActor
final class ShareSessionTests: XCTestCase {
    override func setUp() { StubProtocol.reset() }

    /// Bodies of the signals of `type` sent to the hub so far.
    static func signals(_ type: String) -> [[String: Any]] {
        StubProtocol.seen.filter { $0.url?.path == "/api/share/signal" }.map { StubProtocol.body($0) }.filter { $0["type"] as? String == type }
    }

    private func wait(_ what: String, _ done: () -> Bool) async throws {
        for _ in 0..<100 where !done() { try await Task.sleep(for: .milliseconds(50)) }
        XCTAssertTrue(done(), what)
    }

    func testBackgroundExpiryClosesTheSession() async throws {
        let s = ShareSession(client: stubClient())
        let fake = FakeShareTransport()
        s.attach(transport: fake, partner: ria, role: .receive, me: me)

        s.handle(.offer(id: "aaaaaaaaaaa1", name: "notes.txt", size: 3, mime: "text/plain"))
        s.receive(Data("abc".utf8), for: "aaaaaaaaaaa1")
        s.handle(.done("aaaaaaaaaaa1"))
        s.handle(.offer(id: "bbbbbbbbbbb2", name: "clip.mov", size: 10, mime: "video/quicktime"))
        s.receive(Data(repeating: 7, count: 5), for: "bbbbbbbbbbb2")
        XCTAssertEqual(fake.sent, [.accept("aaaaaaaaaaa1"), .received("aaaaaaaaaaa1"), .accept("bbbbbbbbbbb2")])
        let done = try XCTUnwrap(s.files.first { $0.id == "aaaaaaaaaaa1" }?.saved)
        let part = ShareSession.partURL("bbbbbbbbbbb2")
        XCTAssertTrue(FileManager.default.fileExists(atPath: part.path))

        s.bgTask = UIBackgroundTaskIdentifier(rawValue: 4242) // the test host gets no real one
        s.backgroundExpired()

        // The background task lasts until close and bye are out, then the connection closes.
        XCTAssertEqual(fake.sent.last, .close)
        XCTAssertNotEqual(s.bgTask, .invalid)
        XCTAssertFalse(fake.closed)
        await s.closing?.value
        XCTAssertEqual(Self.signals("bye").count, 1)
        XCTAssertEqual(fake.byeBeforeClose, true)
        XCTAssertEqual(s.bgTask, .invalid)
        let half = try XCTUnwrap(s.files.first { $0.id == "bbbbbbbbbbb2" })
        XCTAssertEqual(half.status, .failed)
        XCTAssertEqual(half.note, "iPhone stopped the transfer in the background")
        XCTAssertFalse(FileManager.default.fileExists(atPath: part.path))
        XCTAssertEqual(s.files.first { $0.id == "aaaaaaaaaaa1" }?.status, .done)
        XCTAssertEqual(try Data(contentsOf: done), Data("abc".utf8))
        s.leave()
    }

    /// A received file is in Files (the app's Documents) at once, and leaving or starting again keeps it.
    func testLeavingKeepsReceivedFiles() throws {
        let s = ShareSession(client: stubClient())
        s.attach(transport: FakeShareTransport(), partner: ria, role: .receive, me: me)
        s.handle(.offer(id: "kkkkkkkkkkk1", name: "keep.txt", size: 3, mime: "text/plain"))
        s.receive(Data("abc".utf8), for: "kkkkkkkkkkk1")
        s.handle(.done("kkkkkkkkkkk1"))
        let saved = try XCTUnwrap(s.files.first?.saved)
        defer { try? FileManager.default.removeItem(at: saved) }
        let docs = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
        XCTAssertTrue(saved.path.hasPrefix(docs.path))
        s.leave()
        ShareSession(client: stubClient()).start(role: .receive)
        XCTAssertEqual(try Data(contentsOf: saved), Data("abc".utf8))
    }

    func testCloseSendsCloseThenByeThenDrops() async {
        let s = ShareSession(client: stubClient())
        let fake = FakeShareTransport()
        s.attach(transport: fake, partner: ria, role: .send, me: me)
        s.close()
        XCTAssertEqual(fake.sent, [.close])
        XCTAssertFalse(fake.closed)
        XCTAssertNil(s.partner)
        await s.closing?.value
        XCTAssertEqual(fake.byeBeforeClose, true)
    }

    /// The channel closing under us waits 2 s: a close or bye inside that is a goodbye, not a leave.
    func testUnexpectedChannelCloseWaitsForGoodbye() async throws {
        let s = ShareSession(client: ShareClient(base: nil, token: nil))
        let fake = FakeShareTransport()
        s.attach(transport: fake, partner: ria, role: .receive)
        s.transportOpened(fake)
        s.handle(.offer(id: "ddddddddddd4", name: "a.bin", size: 9, mime: "application/octet-stream"))
        s.transportLost(fake)
        XCTAssertNil(s.notice)
        s.handle(.close)
        try await Task.sleep(for: .milliseconds(2200))
        XCTAssertEqual(s.notice, "Ria (guest) closed the connection")
        XCTAssertEqual(s.files.first?.status, .cancelled)
        s.leave()

        let t = ShareSession(client: ShareClient(base: nil, token: nil))
        let fake2 = FakeShareTransport()
        t.attach(transport: fake2, partner: ria, role: .receive)
        t.transportOpened(fake2)
        t.handle(.offer(id: "eeeeeeeeeee5", name: "a.bin", size: 9, mime: "application/octet-stream"))
        t.transportLost(fake2)
        XCTAssertNil(t.notice)
        XCTAssertEqual(t.files.first?.status, .active)
        try await Task.sleep(for: .milliseconds(2200))
        XCTAssertEqual(t.notice, "Ria (guest) left")
        XCTAssertEqual(t.files.first?.status, .failed)
        t.leave()
    }

    func testDeclineSaysDeclined() async throws {
        let s = ShareSession(client: stubClient())
        s.attach(transport: nil, partner: nil, role: .receive, me: me)
        s.onSignal(from: "p1", type: "request", data: ["name": "Ria (guest)", "device": "computer", "guest": true])
        s.answer("p1", accept: false)
        try await wait("decline sent") { !Self.signals("decline").isEmpty }
        XCTAssertEqual(Self.signals("decline").first?["data"] as? [String: String], ["reason": "declined"])
    }

    /// On the switch to relay, a receiver re-sends accept for files already accepted and fetches them from seq 0.
    func testRelayResumesAcceptedFiles() async throws {
        let s = ShareSession(client: stubClient())
        let fake = FakeShareTransport()
        s.attach(transport: fake, partner: ria, role: .receive, me: me)
        s.handle(.offer(id: "fffffffffff6", name: "r.txt", size: 3, mime: "text/plain"))
        s.receive(Data("ab".utf8), for: "fffffffffff6")
        StubProtocol.queued["/api/share/relay"] = [.init(status: 200, body: "abc")]
        s.onSignal(from: "p1", type: "relay", data: [:])
        try await wait("accept re-sent") { Self.signals("ctl").contains { $0["data"] as? [String: String] == ["t": "accept", "id": "fffffffffff6"] } }
        let get = try XCTUnwrap(StubProtocol.seen.first { $0.url?.path == "/api/share/relay" })
        XCTAssertTrue(get.url?.query?.contains("seq=0") == true)
        s.onSignal(from: "p1", type: "ctl", data: ["t": "done", "id": "fffffffffff6"])
        try await wait("saved") { s.files.first?.status == .done }
        XCTAssertEqual(try Data(contentsOf: XCTUnwrap(s.files.first?.saved)), Data("abc".utf8))
        s.leave()
    }

    /// The file channel closing before `done` with bytes short fails the file once `done` comes.
    func testChannelClosedBeforeDoneFails() {
        let s = ShareSession(client: ShareClient(base: nil, token: nil))
        let fake = FakeShareTransport()
        s.attach(transport: fake, partner: ria, role: .receive)
        s.handle(.offer(id: "ggggggggggg7", name: "a.bin", size: 4, mime: "application/octet-stream"))
        s.receive(Data(count: 2), for: "ggggggggggg7")
        s.fileChannelClosed("ggggggggggg7")
        s.handle(.done("ggggggggggg7"))
        XCTAssertEqual(s.files.first?.status, .failed)
        s.leave()
    }

    /// Two sessions, a real WebRTC link: the sender's ICE reaches the receiver before the offer
    /// (the web sends them in parallel), and only those candidates are passed on.
    func testIceBeforeOfferIsKept() async throws {
        let sender = ShareSession(client: ShareClient(base: nil, token: nil))
        let receiver = ShareSession(client: stubClient())
        var early: [(String, [String: Any])] = []
        var tx: RtcTransport?
        tx = RtcTransport(session: sender) { type, data in early.append((type, data)) }
        sender.attach(transport: tx!, partner: SharePeer(peerId: "r", name: "Ria", device: "phone", guest: false), role: .send)
        receiver.attach(transport: nil, partner: SharePeer(peerId: "s", name: "Joy", device: "phone", guest: false), role: .receive, me: me)
        let src = FileManager.default.temporaryDirectory.appendingPathComponent("share-ice-\(UUID().uuidString).txt")
        try Data("hello".utf8).write(to: src)
        defer { try? FileManager.default.removeItem(at: src) }
        tx!.offer()
        sender.add(files: [src])
        try await Task.sleep(for: .seconds(1))
        let ice = early.filter { $0.0 == "ice" }, offer = try XCTUnwrap(early.first { $0.0 == "offer" })
        XCTAssertFalse(ice.isEmpty)
        for (_, d) in ice { receiver.onSignal(from: "s", type: "ice", data: d) }
        receiver.onSignal(from: "s", type: "offer", data: offer.1)
        // Only the answer goes back: the receiver's own candidates are not passed on.
        try await wait("answer sent") { !Self.signals("answer").isEmpty }
        tx!.remote(type: "answer", data: try XCTUnwrap(Self.signals("answer").first?["data"] as? [String: Any]))
        try await wait("file received") { receiver.files.first?.status == .done }
        sender.leave()
        receiver.leave()
    }

    func testTooManyBytesFailsTheFile() {
        let s = ShareSession(client: ShareClient(base: nil, token: nil))
        let fake = FakeShareTransport()
        s.attach(transport: fake, partner: SharePeer(peerId: "p1", name: "Ria", device: "phone", guest: false), role: .receive)
        s.handle(.offer(id: "ccccccccccc3", name: "a.bin", size: 4, mime: "application/octet-stream"))
        s.receive(Data(count: 5), for: "ccccccccccc3")
        XCTAssertEqual(s.files.first?.status, .failed)
        XCTAssertEqual(fake.sent.last, .cancel("ccccccccccc3"))
        XCTAssertFalse(FileManager.default.fileExists(atPath: ShareSession.partURL("ccccccccccc3").path))
        s.leave()
    }

    func testHelloGoesToTheLanBase() async throws {
        StubProtocol.replies["/api/share/hello"] = .init(status: 200, body: #"{"peerId":"p","peerToken":"t","name":"joy","guest":false}"#)
        let client = ShareClient(base: URL(string: "http://192.168.68.40:3000")!, token: "tok", configuration: StubProtocol.configuration)
        let hello = try await client.hello(role: .receive, device: "phone")
        XCTAssertEqual(hello.name, "joy")
        let req = try XCTUnwrap(StubProtocol.seen.last)
        XCTAssertEqual(req.url?.absoluteString, "http://192.168.68.40:3000/api/share/hello")
        XCTAssertEqual(req.httpMethod, "POST")
        XCTAssertEqual(req.value(forHTTPHeaderField: "Authorization"), "Bearer tok")
        XCTAssertEqual(StubProtocol.body(req)["role"] as? String, "receive")
        XCTAssertEqual(StubProtocol.body(req)["device"] as? String, "phone")

        StubProtocol.reset()
        let away = ShareClient(base: nil, token: "tok", configuration: StubProtocol.configuration)
        do { _ = try await away.hello(role: .send, device: "phone"); XCTFail("should not send") }
        catch { XCTAssertEqual((error as? ShareError)?.code, "lanOnly") }
        XCTAssertTrue(StubProtocol.seen.isEmpty)
    }

    /// Two sessions in this process, signals wired straight across: a real WebRTC link,
    /// a file bigger than the 4 MiB high-water mark so back-pressure pauses and resumes.
    func testDirectTransferOverWebRTC() async throws {
        let sender = ShareSession(client: ShareClient(base: nil, token: nil))
        let receiver = ShareSession(client: ShareClient(base: nil, token: nil))
        var tx: RtcTransport?, rx: RtcTransport?
        tx = RtcTransport(session: sender) { type, data in rx?.remote(type: type, data: data) }
        rx = RtcTransport(session: receiver) { type, data in tx?.remote(type: type, data: data) }
        sender.attach(transport: tx!, partner: SharePeer(peerId: "r", name: "Ria", device: "phone", guest: false), role: .send)
        receiver.attach(transport: rx!, partner: SharePeer(peerId: "s", name: "Joy", device: "phone", guest: false), role: .receive)

        let bytes = Data((0..<(6 * 1024 * 1024 + 123)).map { UInt8(truncatingIfNeeded: $0 &* 31) })
        let src = FileManager.default.temporaryDirectory.appendingPathComponent("share-test-\(UUID().uuidString).bin")
        try bytes.write(to: src)
        defer { try? FileManager.default.removeItem(at: src) }
        tx!.offer()
        sender.add(files: [src])

        for _ in 0..<300 where !(sender.files.first?.status == .done && receiver.files.first?.status == .done) {
            try await Task.sleep(for: .milliseconds(100))
        }
        XCTAssertEqual(sender.files.first?.status, .done)
        let got = try XCTUnwrap(receiver.files.first)
        XCTAssertEqual(got.status, .done)
        XCTAssertEqual(got.name, src.lastPathComponent)
        XCTAssertEqual(try Data(contentsOf: XCTUnwrap(got.saved)), bytes)
        sender.leave()
        receiver.leave()
    }
}
