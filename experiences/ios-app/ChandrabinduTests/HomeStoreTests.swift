import XCTest
@testable import Chandrabindu

private let roomsJSON = #"""
{"rooms":[{"id":"r1","name":"Kitchen","locked":false,"unlocked":true,"devices":[
  {"id":"d1","name":"Panel","category":"kg","functions":[
    {"code":"switch_1","name":"Light","type":"Boolean"},
    {"code":"switch_2","name":"Modem","type":"Boolean","protected":true},
    {"code":"child_lock","name":"Lock","type":"Boolean"}]}]}],
 "houseName":"Chandrabindu","aiAvailable":true,"locked":false,"superProtected":{"configured":true}}
"""#

@MainActor
final class HomeStoreTests: XCTestCase {
    private var store: HomeStore!
    private var lost = 0
    private var unauthorized = 0

    override func setUp() async throws {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: roomsJSON)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[{"deviceId":"d1","code":"switch_1"}]}"#)
        StubProtocol.replies["/api/protected"] = .init(status: 200, body: #"{"controls":[{"deviceId":"d1","code":"switch_2","deviceName":"Panel","controlName":"Modem","state":"off"}]}"#)
        store = HomeStore(live: false)
        lost = 0; unauthorized = 0
        store.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                     session: StoredSession(token: "t", username: "admin", role: "admin"),
                     onLost: { [weak self] in self?.lost += 1 },
                     onUnauthorized: { [weak self] in self?.unauthorized += 1 })
        await store.refresh()
    }

    func testRefreshTakesTheCurrentRoleFromTheHub() async {
        XCTAssertTrue(store.isAdmin)
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: roomsJSON.replacingOccurrences(
            of: #"{"rooms":"#, with: #"{"me":{"username":"admin","role":"user"},"rooms":"#))
        await store.refresh()
        XCTAssertFalse(store.isAdmin, "a role change applies on the next refresh, no sign-out")
    }

    func testLiveUpdatesComeBackAfterTheHubHadNoStream() async throws {
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"h1"}"#)
        StubProtocol.queued["/api/events"] = [.init(status: 204, body: "")]
        StubProtocol.replies["/api/events"] = .init(status: 200, body: "event: snapshot\ndata: {\"devices\":[{\"id\":\"d1\",\"connected\":true,\"status\":{\"switch_1\":true}}]}\n\n")
        let live = HomeStore(live: true)
        live.noStreamRetry = 0
        live.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                    session: StoredSession(token: "t", username: "admin", role: "admin"), hubId: "h1", onLost: {}, onUnauthorized: {})
        defer { live.detach() }
        for _ in 0..<200 where live.values["d1"]?["switch_1"] == nil { try await Task.sleep(nanoseconds: 20_000_000) }
        XCTAssertEqual(live.values["d1"]?["switch_1"], .bool(true))
    }

    func testRefreshLoadsHouse() {
        XCTAssertEqual(store.rooms.first?.name, "Kitchen")
        XCTAssertEqual(store.houseName, "Chandrabindu")
        XCTAssertTrue(store.aiAvailable)
        XCTAssertFalse(store.setupGateOpen)
        XCTAssertEqual(store.favourites, [Favourite(deviceId: "d1", code: "switch_1")])
        XCTAssertTrue(store.isAdmin)
    }

    func testTvRemoteSaysWhatTheHubSaid() async throws {
        let r = try JSONDecoder().decode(TvsResponse.self, from: Data(#"{"tvs":[{"id":"10.0.0.5","name":"Fire TV","model":"Fire TV","kind":"vega-tv","roomId":null,"room":""}]}"#.utf8))
        XCTAssertEqual(r.tvs, [HouseTv(id: "10.0.0.5", name: "Fire TV", model: "Fire TV", roomId: nil)])
        XCTAssertEqual(r.tvs[0].checked, "ok")
        let checked = try JSONDecoder().decode(HouseTv.self, from: Data(#"{"id":"a","name":"TV","model":"","roomId":null,"set":{"state":"unsupported","name":"LG","note":"No."}}"#.utf8))
        XCTAssertEqual(checked.checked, "unsupported")
        XCTAssertEqual(checked.set?.note, "No.")
        StubProtocol.queued["/api/tvs/10.0.0.5/key"] = [.init(status: 200, body: #"{"ok":true}"#), .init(status: 502, body: #"{"error":"Choose Allow on Fire TV's screen, then try again."}"#)]
        let first = await store.pressTvKey("10.0.0.5", "ok")
        XCTAssertNil(first)
        XCTAssertEqual(StubProtocol.lastBody("/api/tvs/10.0.0.5/key")["key"] as? String, "ok")
        let second = await store.pressTvKey("10.0.0.5", "ok")
        XCTAssertEqual(second, "Choose Allow on Fire TV's screen, then try again.")
    }

    func testOptimisticThenRevertOn403() async {
        store.handleEvent("change", Data(#"{"deviceId":"d1","code":"switch_1","value":false}"#.utf8))
        StubProtocol.replies["/api/devices/d1/commands"] = .init(status: 403, body: #"{"error":"Protected control"}"#)
        await store.send("d1", "switch_1", .bool(true))
        XCTAssertEqual(store.value("d1", "switch_1"), .bool(false))
        XCTAssertEqual(store.lastError, "Protected control")
    }

    func testWhatsOnRowGoesWhenTurnedOffAndComesBackWithTheError() async throws {
        store.handleEvent("change", Data(#"{"deviceId":"d1","code":"switch_1","value":true}"#.utf8))
        store.handleEvent("change", Data(#"{"deviceId":"d1","code":"switch_2","value":true}"#.utf8))
        let row = try XCTUnwrap(WhatsOn.groups(rooms: store.rooms, values: store.values).first?.rows.first)
        XCTAssertEqual(row.id, "d1:switch_1")   // the protected modem never shows

        StubProtocol.replies["/api/devices/d1/commands"] = .init(status: 403, body: #"{"error":"Room is locked"}"#)
        let error = await store.send(row.deviceId, row.fn.code, row.offValue)
        XCTAssertEqual(error, "Room is locked")
        XCTAssertEqual(WhatsOn.count(WhatsOn.groups(rooms: store.rooms, values: store.values)), 1)

        StubProtocol.replies["/api/devices/d1/commands"] = .init(status: 200, body: #"{"ok":true}"#)
        StubProtocol.replies["/api/devices/d1/status"] = .init(status: 200, body: #"{"status":[{"code":"switch_1","value":false}]}"#)
        let ok = await store.send(row.deviceId, row.fn.code, row.offValue)
        XCTAssertNil(ok)
        XCTAssertTrue(WhatsOn.groups(rooms: store.rooms, values: store.values).isEmpty)
        let sent = StubProtocol.lastBody("/api/devices/d1/commands")["commands"] as? [[String: Any]]
        XCTAssertEqual(sent?.first?["value"] as? Bool, false)
    }

    func testOfflineRowGoesWhenACheckFindsThePanel() async {
        store.handleEvent("state", Data(#"{"deviceId":"d1","connected":false}"#.utf8))
        XCTAssertEqual(OfflineList.groups(rooms: store.rooms, offline: store.offline).first?.devices.map(\.id), ["d1"])
        XCTAssertEqual(store.offlineCount, 1)

        StubProtocol.replies["/api/devices/d1/status"] = .init(status: 500, body: #"{"error":"Timed out"}"#)
        let first = await store.fetchFresh("d1")
        XCTAssertFalse(first)
        XCTAssertEqual(store.offlineCount, 1)

        StubProtocol.replies["/api/devices/d1/status"] = .init(status: 200, body: #"{"status":[{"code":"switch_1","value":false}]}"#)
        let second = await store.fetchFresh("d1")
        XCTAssertTrue(second)
        XCTAssertTrue(OfflineList.groups(rooms: store.rooms, offline: store.offline).isEmpty)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/devices/d1/status" }?.url?.query, "fresh=1")
    }

    func testSendSuccessKeepsNewValueAndPostsCommands() async throws {
        StubProtocol.replies["/api/devices/d1/commands"] = .init(status: 200, body: #"{"ok":true}"#)
        StubProtocol.replies["/api/devices/d1/status"] = .init(status: 200, body: #"{"status":[{"code":"switch_1","value":true}]}"#)
        await store.send("d1", "switch_1", .bool(true))
        XCTAssertEqual(store.value("d1", "switch_1"), .bool(true))
        let req = try XCTUnwrap(StubProtocol.seen.first { $0.url?.path == "/api/devices/d1/commands" })
        let body = try XCTUnwrap(req.httpBody ?? req.httpBodyStream.map { s -> Data in
            s.open(); defer { s.close() }
            var d = Data(); var buf = [UInt8](repeating: 0, count: 1024)
            while s.hasBytesAvailable { let n = s.read(&buf, maxLength: 1024); if n <= 0 { break }; d.append(buf, count: n) }
            return d
        })
        XCTAssertTrue(String(decoding: body, as: UTF8.self).contains(#""commands""#))
    }

    func testTransportErrorCallsOnLost() async {
        StubProtocol.failAll = true
        await store.send("d1", "switch_1", .bool(true))
        XCTAssertEqual(lost, 1)
    }

    func testUnauthorizedCallsOnUnauthorized() async {
        StubProtocol.replies["/api/rooms"] = .init(status: 401, body: #"{"error":"Unauthorized"}"#)
        await store.refresh()
        XCTAssertEqual(unauthorized, 1)
    }

    func testSnapshotSetsLiveAndValues() {
        store.handleEvent("snapshot", Data(#"{"devices":[{"id":"d1","connected":true,"status":{"switch_1":true}}]}"#.utf8))
        XCTAssertTrue(store.live)
        XCTAssertEqual(store.value("d1", "switch_1"), .bool(true))
        XCTAssertEqual(store.onCount(), 1)
    }

    func testStateEventMarksOffline() {
        store.handleEvent("state", Data(#"{"deviceId":"d1","connected":false}"#.utf8))
        XCTAssertTrue(store.offline.contains("d1"))
    }

    func testLockEventLocksApp() {
        store.handleEvent("lock", Data(#"{"reason":"Loop detected"}"#.utf8))
        XCTAssertTrue(store.appLocked)
        XCTAssertEqual(store.lockReason, "Loop detected")
    }

    func testProtectedOffFollowsLiveValue() {
        XCTAssertEqual(store.protectedOff.map(\.controlName), ["Modem"])
        store.handleEvent("change", Data(#"{"deviceId":"d1","code":"switch_2","value":true}"#.utf8))
        XCTAssertTrue(store.protectedOff.isEmpty)
    }

    func testToggleFavouriteUsesHubAnswer() async {
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        await store.toggleFavourite("d1", "switch_1")
        XCTAssertTrue(store.favourites.isEmpty)
        let body = StubProtocol.lastBody("/api/favourites")
        XCTAssertEqual(body["deviceId"] as? String, "d1")
        XCTAssertEqual(body["code"] as? String, "switch_1")
        XCTAssertEqual(body["favourite"] as? Bool, false)
    }

    func testToggleFavouriteRevertsOnError() async {
        StubProtocol.replies["/api/favourites"] = .init(status: 500, body: #"{"error":"Disk full"}"#)
        await store.toggleFavourite("d1", "switch_1")
        XCTAssertEqual(store.favourites, [Favourite(deviceId: "d1", code: "switch_1")])
        XCTAssertEqual(store.lastError, "Disk full")
    }

    func testStillOurHubComparesTheHubId() async {
        let other = HomeStore(live: false)
        other.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                     session: StoredSession(token: "t", username: "u", role: "user"), hubId: "h1", onLost: {}, onUnauthorized: {})
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"h1"}"#)
        let same = await other.stillOurHub()
        XCTAssertTrue(same)
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"h2"}"#)
        let swapped = await other.stillOurHub()
        XCTAssertFalse(swapped)
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Router admin"}"#)
        let notHub = await other.stillOurHub()
        XCTAssertFalse(notHub)
    }

    func testPauseStopsWorkButKeepsTheHouse() {
        store.pause()
        XCTAssertNotNil(store.client)
        XCTAssertFalse(store.live)
    }

    func testGroupAllOnOffSkipsProtectedAndUnknownMembers() {
        let rules = RulesStore(home: store)
        let g = SwitchGroup(id: "g", name: "G", members: [
            .init(deviceId: "d1", code: "switch_1"),
            .init(deviceId: "d1", code: "switch_2"),   // protected
            .init(deviceId: "d1", code: "child_lock"), // panel lock
            .init(deviceId: "gone", code: "switch_1")]) // no longer on this hub
        XCTAssertEqual(rules.groupTargets(g).map(\.code), ["switch_1"])
    }
}
