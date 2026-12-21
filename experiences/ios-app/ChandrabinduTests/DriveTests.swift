import XCTest
@testable import Chandrabindu

final class DriveTests: XCTestCase {
    private var lan: URL { URL(string: "http://hub.lan")! }

    override func setUp() { StubProtocol.reset() }

    // MARK: kind table

    func testKindOf() {
        XCTAssertEqual(kindOf("a", isDir: true), .folder)
        XCTAssertEqual(kindOf("Photo.JPG", isDir: false), .image)
        XCTAssertEqual(kindOf("clip.mov", isDir: false), .video)
        XCTAssertEqual(kindOf("song.opus", isDir: false), .audio)
        XCTAssertEqual(kindOf("doc.pdf", isDir: false), .pdf)
        XCTAssertEqual(kindOf("notes.md", isDir: false), .text)
        XCTAssertEqual(kindOf("archive.zip", isDir: false), .other)
        XCTAssertEqual(kindOf("noext", isDir: false), .other)
        XCTAssertEqual(kindOf("trailing.", isDir: false), .other)
        XCTAssertEqual(kindOf("a.b.png", isDir: false), .image)
    }

    func testLeadingDotOnlyIsNoExtension() {
        XCTAssertEqual(kindOf(".pdf", isDir: false), .other)
        XCTAssertEqual(kindOf(".png", isDir: false), .other)
        XCTAssertEqual(kindOf(".hidden.png", isDir: false), .image)
    }

    // MARK: LAN pick and probe

    func testLanPick() {
        XCTAssertEqual(Lan.pick(lanUrl: "192.168.1.5:3000/", probeOk: true)?.absoluteString, "http://192.168.1.5:3000")
        XCTAssertEqual(Lan.pick(lanUrl: "http://hub.lan", probeOk: true), lan)
        XCTAssertNil(Lan.pick(lanUrl: "http://hub.lan", probeOk: false))
        XCTAssertNil(Lan.pick(lanUrl: nil, probeOk: true))
        XCTAssertNil(Lan.pick(lanUrl: "  ", probeOk: true))
    }

    func testProbeNeedsTheSameHubIdAndSendsNoToken() async {
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"h1"}"#)
        let ok = await Lan.probe(lanUrl: "http://hub.lan", hubId: "h1", configuration: StubProtocol.configuration)
        XCTAssertTrue(ok)
        XCTAssertNil(StubProtocol.seen.last?.value(forHTTPHeaderField: "Authorization"))
        let other = await Lan.probe(lanUrl: "http://hub.lan", hubId: "h2", configuration: StubProtocol.configuration)
        XCTAssertFalse(other)
        let unknown = await Lan.probe(lanUrl: "http://hub.lan", hubId: nil, configuration: StubProtocol.configuration)
        XCTAssertFalse(unknown)
    }

    // MARK: parsing

    func testListDecoding() throws {
        let json = #"""
        {"entries":[{"path":"a/b.png","name":"b.png","parent":"a","owner":"joy","kind":"image","size":12,"mtime":1.5e12},
                    {"path":"a/x","name":"x","kind":"hologram"}],"path":"a","canWrite":true}
        """#
        let l = try JSONDecoder().decode(DriveList.self, from: Data(json.utf8))
        XCTAssertEqual(l.entries.count, 2)
        XCTAssertEqual(l.entries[0].kind, .image)
        XCTAssertEqual(l.entries[0].size, 12)
        XCTAssertEqual(l.entries[1].kind, .other, "an unknown kind is other")
        XCTAssertEqual(l.entries[1].parent, "")
        XCTAssertTrue(l.canWrite)
        XCTAssertEqual(l.path, "a")
    }

    // MARK: chunk plan

    func testPlan() {
        XCTAssertEqual(DriveClient.plan(size: 10, chunk: 4), [0..<4, 4..<8, 8..<10])
        XCTAssertEqual(DriveClient.plan(size: 8, chunk: 4), [0..<4, 4..<8])
        XCTAssertEqual(DriveClient.plan(size: 10, chunk: 4, from: 8), [8..<10])
        XCTAssertEqual(DriveClient.plan(size: 0, chunk: 4), [])
    }

    // MARK: upload loop

    private func client(token: String? = "tok", base: URL? = nil) -> DriveClient {
        let u = base ?? lan
        return DriveClient(configuration: StubProtocol.configuration, sender: SessionSender(session: URLSession(configuration: StubProtocol.configuration)),
                           base: { u }, token: { token })
    }

    private func run(_ c: DriveClient, size: Int64 = 10, slices: LockedBox<[(Int64, Int64)]> = LockedBox([])) async throws {
        try await c.uploadSlices(name: "f.bin", size: size, dir: "joy", slice: { o, l in
            slices.value.append((o, l))
            let url = FileManager.default.temporaryDirectory.appendingPathComponent("t-\(UUID().uuidString)")
            try Data(count: Int(l)).write(to: url)
            return url
        }, onProgress: { _ in }, pause: { _ in })
    }

    private let started = #"{"uploadId":"u1","chunkSize":4,"offset":0}"#

    func testUploadResumesFromTheHubsOffsetAfter409() async throws {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        StubProtocol.queued["/api/drive/upload/u1"] = [
            .init(status: 200, body: #"{"offset":4}"#),                        // chunk 0..4
            .init(status: 409, body: #"{"error":"Offset mismatch","offset":6}"#), // chunk 4..8 refused
            .init(status: 200, body: #"{"offset":6}"#),                        // status says 6
            .init(status: 200, body: #"{"offset":10}"#),                       // 6..10
            .init(status: 200, body: #"{"done":true,"path":"joy/f.bin"}"#),    // the closing empty PUT
        ]
        let slices = LockedBox<[(Int64, Int64)]>([])
        try await run(client(), slices: slices)
        XCTAssertEqual(slices.value.map { "\($0.0)+\($0.1)" }, ["0+4", "4+4", "6+4", "10+0"])
        let puts = StubProtocol.seen.filter { $0.httpMethod == "PUT" }.map { $0.url?.query ?? "" }
        XCTAssertEqual(puts, ["offset=0", "offset=4", "offset=6", "offset=10"])
        XCTAssertEqual(StubProtocol.seen.last { $0.httpMethod == "PUT" }?.value(forHTTPHeaderField: "Authorization"), "Bearer tok")
    }

    func testSetSharedPutsToTheLanAddress() async throws {
        StubProtocol.replies["/api/drive/share"] = .init(status: 200, body: #"{"path":"joy/a","shared":true}"#)
        try await client().setShared(path: "joy/a", on: true)
        let r = try XCTUnwrap(StubProtocol.seen.last)
        XCTAssertEqual(r.httpMethod, "PUT")
        XCTAssertEqual(r.url?.host, "hub.lan")
        XCTAssertEqual(r.value(forHTTPHeaderField: "Authorization"), "Bearer tok")
        let body = try XCTUnwrap(r.httpBody ?? r.httpBodyStream.map { s -> Data in
            s.open(); defer { s.close() }
            var d = Data(); var b = [UInt8](repeating: 0, count: 1024)
            while s.hasBytesAvailable { let n = s.read(&b, maxLength: 1024); if n <= 0 { break }; d.append(b, count: n) }
            return d })
        let o = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
        XCTAssertEqual(o["path"] as? String, "joy/a")
        XCTAssertEqual(o["shared"] as? Bool, true)

        StubProtocol.replies["/api/drive/share"] = .init(status: 409, body: #"{"error":"Shared by folder Trips"}"#)
        do { try await client().setShared(path: "joy/Trips/a", on: false); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertEqual(e.message, "Shared by folder Trips") }
    }

    func testEntryDecodesShareFields() throws {
        let e = try JSONDecoder().decode(DriveEntry.self, from: Data(#"{"path":"joy/a","name":"a","shared":true,"sharedVia":"joy/Trips"}"#.utf8))
        XCTAssertTrue(e.shared); XCTAssertEqual(e.sharedVia, "joy/Trips")
        let plain = try JSONDecoder().decode(DriveEntry.self, from: Data(#"{"path":"joy/a","name":"a"}"#.utf8))
        XCTAssertFalse(plain.shared); XCTAssertNil(plain.sharedVia)
    }

    func testLanOnlyIsFatalAndNotRetried() async {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        StubProtocol.queued["/api/drive/upload/u1"] = [.init(status: 403, body: #"{"error":"lanOnly","lanUrl":"http://192.168.1.5"}"#)]
        do { try await run(client()); XCTFail("expected throw") }
        catch let e as DriveError {
            XCTAssertTrue(e.lanOnly)
            XCTAssertEqual(e.lanUrl, "http://192.168.1.5")
            XCTAssertEqual(StubProtocol.seen.filter { $0.httpMethod == "PUT" }.count, 1)
            XCTAssertTrue(StubProtocol.seen.filter { $0.httpMethod == "GET" }.isEmpty, "no status check after a fatal error")
        } catch { XCTFail("\(error)") }
    }

    func testLanOnlyWithNoLanUrlStillCountsAsLanOnly() async {
        StubProtocol.replies["/api/drive/status"] = .init(status: 403, body: #"{"error":"lanOnly","lanUrl":null}"#)
        do { _ = try await client().status(); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertTrue(e.lanOnly); XCTAssertNil(e.lanUrl) }
        catch { XCTFail("\(error)") }
    }

    func testNotConfirmedWhenStatusIs404AfterAFailure() async {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        StubProtocol.queued["/api/drive/upload/u1"] = [
            .init(status: 500, body: #"{"error":"boom"}"#),
            .init(status: 404, body: #"{"error":"Unknown upload"}"#),
        ]
        do { try await run(client()); XCTFail("expected throw") }
        catch let e as DriveError {
            XCTAssertEqual(e.message, driveUnconfirmed)
            XCTAssertEqual(e.status, 404)
            XCTAssertEqual(StubProtocol.seen.filter { $0.httpMethod == "PUT" }.count, 1, "no retry once unconfirmed")
        } catch { XCTFail("\(error)") }
    }

    func testGivesUpAfterThreeRetries() async {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        let fail = StubProtocol.Reply(status: 500, body: #"{"error":"boom"}"#), at0 = StubProtocol.Reply(status: 200, body: #"{"offset":0}"#)
        StubProtocol.queued["/api/drive/upload/u1"] = [fail, at0, fail, at0, fail, at0, fail] // PUT, status, PUT, ...
        do { try await run(client()); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertEqual(e.status, 500) }
        catch { XCTFail("\(error)") }
        XCTAssertEqual(StubProtocol.seen.filter { $0.httpMethod == "PUT" }.count, 4)
    }

    func testNoLanAddressMeansLanOnlyAndNothingIsSent() async {
        let c = DriveClient(configuration: StubProtocol.configuration, sender: SessionSender(session: URLSession(configuration: StubProtocol.configuration)),
                            base: { nil }, token: { "tok" })
        do { _ = try await c.status(); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertTrue(e.lanOnly) }
        catch { XCTFail("\(error)") }
        XCTAssertTrue(StubProtocol.seen.isEmpty)
        XCTAssertNil(c.fileURL("a/b.png"))
    }

    func testUploadOfARealFileSendsEverySliceAndEmptyFilesFinish() async throws {
        let f = FileManager.default.temporaryDirectory.appendingPathComponent("drive-test-\(UUID().uuidString).bin")
        try Data(repeating: 7, count: 10).write(to: f)
        defer { try? FileManager.default.removeItem(at: f) }
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        StubProtocol.queued["/api/drive/upload/u1"] = [.init(status: 200, body: "{}"), .init(status: 200, body: "{}"), .init(status: 200, body: #"{"done":true}"#)]
        try await client().upload(file: f, dir: "joy") { _ in }
        XCTAssertEqual(StubProtocol.seen.filter { $0.httpMethod == "PUT" }.map { $0.url?.query ?? "" }, ["offset=0", "offset=4", "offset=8"])
        let missing = f.deletingLastPathComponent().appendingPathComponent("nope-\(UUID().uuidString)")
        do { try await client().upload(file: missing, dir: "joy") { _ in }; XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertEqual(e.message, "Can't read that file.") }
    }

    // MARK: fix round 1

    private func tmpSlice(_ l: Int64) throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("t-\(UUID().uuidString)")
        try Data(count: Int(l)).write(to: url)
        return url
    }

    func testInvalidateStopsAnUploadBeforeItsNextRequest() async {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        StubProtocol.queued["/api/drive/upload/u1"] = [.init(status: 200, body: #"{"offset":4}"#), .init(status: 200, body: #"{"offset":8}"#)]
        let c = client()
        do {
            try await c.uploadSlices(name: "f", size: 10, dir: "joy", slice: { o, l in
                if o == 4 { c.invalidate() } // sign-out while the second chunk is being cut
                return try self.tmpSlice(l)
            }, onProgress: { _ in }, pause: { _ in })
            XCTFail("expected throw")
        } catch { XCTAssertTrue(error is CancellationError, "\(error)") }
        XCTAssertEqual(StubProtocol.seen.filter { $0.httpMethod == "PUT" }.count, 1)
        XCTAssertFalse(c.isUploading)
    }

    func testStatusFailureWhileRecoveringCountsAsAFailureAndLoops() async throws {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: #"{"uploadId":"u1","chunkSize":4,"offset":0}"#)
        StubProtocol.queued["/api/drive/upload/u1"] = [
            .init(status: 500, body: #"{"error":"boom"}"#),   // PUT
            .init(status: 502, body: #"{"error":"bad gateway"}"#), // status
            .init(status: 200, body: #"{"offset":0}"#),        // status again
            .init(status: 200, body: #"{"done":true}"#),       // PUT
        ]
        try await client().uploadSlices(name: "f", size: 4, dir: "joy", slice: { _, l in try self.tmpSlice(l) }, onProgress: { _ in }, pause: { _ in })
        XCTAssertEqual(StubProtocol.seen.filter { $0.httpMethod == "PUT" }.count, 2)
        XCTAssertEqual(StubProtocol.seen.filter { $0.httpMethod == "GET" }.count, 2)
    }

    func testStatusFailuresStillStopAtTheRetryCap() async {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        StubProtocol.replies["/api/drive/upload/u1"] = .init(status: 500, body: #"{"error":"boom"}"#)
        do { try await run(client()); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertEqual(e.status, 500) }
        catch { XCTFail("\(error)") }
        XCTAssertEqual(StubProtocol.seen.count, 1 + 1 + 3, "start, PUT, then 3 failed status checks")
    }

    func testWaitsForTheLanAddressInsteadOfFailing() async throws {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: #"{"uploadId":"u1","chunkSize":4,"offset":0}"#)
        StubProtocol.replies["/api/drive/upload/u1"] = .init(status: 200, body: #"{"done":true}"#)
        let box = LockedBox<URL?>(nil)
        let pauses = LockedBox(0)
        let c = DriveClient(configuration: StubProtocol.configuration, sender: SessionSender(session: URLSession(configuration: StubProtocol.configuration)),
                            base: { box.value }, token: { "tok" })
        try await c.uploadSlices(name: "f", size: 4, dir: "joy", slice: { _, l in try self.tmpSlice(l) }, onProgress: { _ in },
                                 pause: { _ in pauses.value += 1; if pauses.value == 3 { box.value = URL(string: "http://hub.lan") } })
        XCTAssertGreaterThanOrEqual(pauses.value, 3)
        XCTAssertEqual(StubProtocol.seen.filter { $0.httpMethod == "PUT" }.count, 1)
    }

    func testFetchSavesUnderTheNameWithTheTokenAndRange() async throws {
        StubProtocol.replies["/api/drive/file"] = .init(status: 206, body: "hello")
        let url = try await client().fetch("joy/notes.md", name: "notes.md", firstBytes: 1 << 20)
        defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        XCTAssertEqual(url.lastPathComponent, "notes.md")
        XCTAssertEqual(try String(contentsOf: url, encoding: .utf8), "hello")
        XCTAssertEqual(StubProtocol.seen.last?.value(forHTTPHeaderField: "Authorization"), "Bearer tok")
        XCTAssertEqual(StubProtocol.seen.last?.value(forHTTPHeaderField: "Range"), "bytes=0-1048575")

        StubProtocol.replies["/api/drive/file"] = .init(status: 403, body: #"{"error":"lanOnly"}"#)
        do { _ = try await client().fetch("joy/notes.md", name: "notes.md"); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertTrue(e.lanOnly) }
    }

    func testNeverGettingALanAddressEndsAsLanOnly() async {
        let c = DriveClient(configuration: StubProtocol.configuration, sender: SessionSender(session: URLSession(configuration: StubProtocol.configuration)),
                            base: { nil }, token: { "tok" })
        let pauses = LockedBox(0)
        do { try await c.uploadSlices(name: "f", size: 4, dir: "joy", slice: { _, l in try self.tmpSlice(l) }, onProgress: { _ in }, pause: { _ in pauses.update { $0 += 1 } }); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertTrue(e.lanOnly) }
        catch { XCTFail("\(error)") }
        XCTAssertTrue(StubProtocol.seen.isEmpty)
        XCTAssertEqual(pauses.value, 40, "one full wait (~10 s), not a wait per retry")
        XCTAssertFalse(c.isUploading)
    }

    func testBadHubRepliesAreRejected() async {
        for body in [#"{"uploadId":"u1","chunkSize":0,"offset":0}"#, #"{"uploadId":"u1","chunkSize":4,"offset":11}"#, #"{"uploadId":"u1","chunkSize":4,"offset":-1}"#] {
            StubProtocol.reset()
            StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: body)
            do { try await run(client()); XCTFail("expected throw") }
            catch let e as DriveError { XCTAssertEqual(e.code, "badReply") }
            catch { XCTFail("\(error)") }
        }
        StubProtocol.reset()
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        StubProtocol.queued["/api/drive/upload/u1"] = [.init(status: 200, body: #"{"offset":99}"#)]
        do { try await run(client()); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertEqual(e.code, "badReply") }
        catch { XCTFail("\(error)") }
    }

    func testAHubThatNeverAdvancesHitsTheLoopCap() async {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: started)
        StubProtocol.replies["/api/drive/upload/u1"] = .init(status: 200, body: #"{"offset":0}"#)
        do { try await run(client()); XCTFail("expected throw") }
        catch let e as DriveError { XCTAssertEqual(e.code, "badReply") }
        catch { XCTFail("\(error)") }
    }

    func testASliceThatCantBeReadIsRetried() async throws {
        StubProtocol.replies["/api/drive/upload"] = .init(status: 200, body: #"{"uploadId":"u1","chunkSize":4,"offset":0}"#)
        StubProtocol.queued["/api/drive/upload/u1"] = [.init(status: 200, body: #"{"offset":0}"#), .init(status: 200, body: #"{"done":true}"#)]
        let tries = LockedBox(0)
        try await client().uploadSlices(name: "f", size: 4, dir: "joy", slice: { _, l in
            tries.value += 1
            if tries.value == 1 { throw CocoaError(.fileReadUnknown) }
            return try self.tmpSlice(l)
        }, onProgress: { _ in }, pause: { _ in })
        XCTAssertEqual(tries.value, 2)
    }
}

@MainActor
final class LanBaseTests: XCTestCase {
    override func setUp() { StubProtocol.reset() }

    private func attached(hubId: String) -> HomeStore {
        let store = HomeStore(live: false)
        store.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                     session: StoredSession(token: "t", username: "admin", role: "admin"), hubId: hubId,
                     onLost: {}, onUnauthorized: {})
        return store
    }

    private func settle(_ store: HomeStore, _ want: Bool) async {
        for _ in 0..<100 where (store.lanBase != nil) != want { try? await Task.sleep(for: .milliseconds(20)) }
    }

    func testLanBaseIsSetOnlyForTheSameHubAndClearedOnDetach() async {
        let meta = #"{"name":"Chandrabindu Smart Home","hubId":"h1","lanUrl":"192.168.1.5:3000/"}"#
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: meta)
        let store = attached(hubId: "h1")
        await settle(store, true)
        XCTAssertEqual(store.lanBase?.absoluteString, "http://192.168.1.5:3000")
        store.detach()
        XCTAssertNil(store.lanBase, "a token must not outlive its sign-in at that address")
        XCTAssertNil(store.drive)
    }

    func testAnotherHubNeverGetsALanBase() async {
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"other","lanUrl":"http://192.168.1.5"}"#)
        let store = attached(hubId: "h1")
        await settle(store, true)
        XCTAssertNil(store.lanBase)
    }

    func testAnOldDriveClientNeverReachesTheNextHub() async throws {
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"h1","lanUrl":"http://192.168.1.5"}"#)
        let store = attached(hubId: "h1")
        await settle(store, true)
        let old = try XCTUnwrap(store.drive)
        store.detach()
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"h2","lanUrl":"http://192.168.2.9"}"#)
        store.attach(HubClient(base: "http://hub2.test", configuration: StubProtocol.configuration),
                     session: StoredSession(token: "t2", username: "admin", role: "admin"), hubId: "h2", onLost: {}, onUnauthorized: {})
        await settle(store, true)
        XCTAssertEqual(store.lanBase?.absoluteString, "http://192.168.2.9")
        StubProtocol.seen = []
        do { _ = try await old.status(); XCTFail("expected throw") } catch { XCTAssertTrue(error is CancellationError) }
        XCTAssertTrue(StubProtocol.seen.isEmpty, "no request, so no token, went to the new hub's address")
    }
}
