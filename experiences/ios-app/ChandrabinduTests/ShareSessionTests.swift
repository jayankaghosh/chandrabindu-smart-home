import XCTest
@testable import Chandrabindu

private final class FakeShareTransport: ShareTransport {
    var sent: [Ctl] = []
    var closed = false
    func send(ctl: Ctl) { sent.append(ctl) }
    func close() { closed = true }
}

@MainActor
final class ShareSessionTests: XCTestCase {
    override func setUp() { StubProtocol.reset() }

    func testBackgroundExpiryClosesTheSession() throws {
        let s = ShareSession(client: ShareClient(base: nil, token: nil))
        let fake = FakeShareTransport()
        s.attach(transport: fake, partner: SharePeer(peerId: "p1", name: "Ria (guest)", device: "computer", guest: true), role: .receive)

        s.handle(.offer(id: "aaaaaaaaaaa1", name: "notes.txt", size: 3, mime: "text/plain"))
        s.receive(Data("abc".utf8), for: "aaaaaaaaaaa1")
        s.handle(.done("aaaaaaaaaaa1"))
        s.handle(.offer(id: "bbbbbbbbbbb2", name: "clip.mov", size: 10, mime: "video/quicktime"))
        s.receive(Data(repeating: 7, count: 5), for: "bbbbbbbbbbb2")
        XCTAssertEqual(fake.sent, [.accept("aaaaaaaaaaa1"), .received("aaaaaaaaaaa1"), .accept("bbbbbbbbbbb2")])
        let done = try XCTUnwrap(s.files.first { $0.id == "aaaaaaaaaaa1" }?.saved)
        let part = ShareSession.partURL("bbbbbbbbbbb2")
        XCTAssertTrue(FileManager.default.fileExists(atPath: part.path))

        s.backgroundExpired()

        XCTAssertEqual(fake.sent.last, .close)
        XCTAssertTrue(fake.closed)
        let half = try XCTUnwrap(s.files.first { $0.id == "bbbbbbbbbbb2" })
        XCTAssertEqual(half.status, .failed)
        XCTAssertEqual(half.note, "iPhone stopped the transfer in the background")
        XCTAssertFalse(FileManager.default.fileExists(atPath: part.path))
        XCTAssertEqual(s.files.first { $0.id == "aaaaaaaaaaa1" }?.status, .done)
        XCTAssertEqual(try Data(contentsOf: done), Data("abc".utf8))
        s.leave()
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
