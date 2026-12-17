import XCTest
@testable import Chandrabindu

@MainActor
final class OverlayTests: XCTestCase {
    private func makeStore(admin: Bool = true, configured: Bool = true) async -> HomeStore {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"""
        {"rooms":[{"id":"r1","name":"Hall","locked":false,"unlocked":true,"devices":[
          {"id":"d1","name":"Panel","functions":[
            {"code":"switch_1","name":"Router","type":"Boolean"},
            {"code":"child_lock","name":"Lock","type":"Boolean"},
            {"code":"fan","name":"Fan","type":"Enum","range":["0","1"]}]},
          {"id":"d2","name":"Speaker","bluetooth":true,"functions":[{"code":"switch","name":"Power","type":"Boolean"}]}]}],
         "locked":true,"lockInfo":{"at":1,"reason":"Hall light toggled 25 times"},"superProtected":{"configured":\#(configured)}}
        """#)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        let store = HomeStore(live: false)
        store.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                     session: StoredSession(token: "t", username: admin ? "admin" : "u", role: admin ? "admin" : "user"),
                     onLost: {}, onUnauthorized: {})
        await store.refresh()
        return store
    }

    func testMasterSummary() async {
        let store = await makeStore()
        StubProtocol.replies["/api/master"] = .init(status: 200, body: #"{"ok":5,"failed":0,"skippedProtected":2}"#)
        let text = await store.master(on: false)
        XCTAssertEqual(text, "Turned off 5 switches · 2 protected kept")
        XCTAssertEqual(StubProtocol.lastBody("/api/master")["on"] as? Bool, false)
    }

    func testMasterSingular() async {
        let store = await makeStore()
        StubProtocol.replies["/api/master"] = .init(status: 200, body: #"{"ok":1,"failed":0,"skippedProtected":0}"#)
        let text = await store.master(on: true)
        XCTAssertEqual(text, "Turned on 1 switch")
    }

    func testLockInfoFromRooms() async {
        let store = await makeStore()
        XCTAssertTrue(store.appLocked)
        XCTAssertEqual(store.lockReason, "Hall light toggled 25 times")
    }

    func testUnlockAppSendsFalseAndClears() async {
        let store = await makeStore()
        StubProtocol.replies["/api/lock"] = .init(status: 200, body: #"{"locked":false}"#)
        let error = await store.unlockApp()
        XCTAssertNil(error)
        XCTAssertFalse(store.appLocked)
        XCTAssertEqual(StubProtocol.lastBody("/api/lock")["locked"] as? Bool, false)
    }

    func testLifelineOptionsSkipLocksBluetoothAndNonBoolean() async {
        let store = await makeStore(configured: false)
        XCTAssertTrue(store.setupGateOpen)
        XCTAssertEqual(store.lifelineOptions.map(\.label), ["Hall · Panel · Router"])
    }

    func testSetLifelineNone() async {
        let store = await makeStore(configured: false)
        StubProtocol.replies["/api/super-protected"] = .init(status: 200, body: #"{"ok":true}"#)
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[],"superProtected":{"configured":true}}"#)
        let error = await store.setLifeline(nil)
        XCTAssertNil(error)
        XCTAssertEqual(StubProtocol.lastBody("/api/super-protected")["none"] as? Bool, true)
        XCTAssertFalse(store.setupGateOpen)
    }
}
