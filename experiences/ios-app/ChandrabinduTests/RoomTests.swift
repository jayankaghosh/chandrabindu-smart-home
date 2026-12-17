import XCTest
@testable import Chandrabindu

final class RoomSymbolTests: XCTestCase {
    func testRoomSymbolsFollowWeb() {
        XCTAssertEqual(Controls.roomSymbol("Master Bedroom"), "bed.double.fill")
        XCTAssertEqual(Controls.roomSymbol("MBR"), "bed.double.fill")
        XCTAssertEqual(Controls.roomSymbol("Drawing Hall"), "sofa.fill")
        XCTAssertEqual(Controls.roomSymbol("Kitchen"), "frying.pan.fill")
        XCTAssertEqual(Controls.roomSymbol("Washroom"), "bathtub.fill")
        XCTAssertEqual(Controls.roomSymbol("Dining"), "fork.knife")
        XCTAssertEqual(Controls.roomSymbol("Study"), "laptopcomputer")
        XCTAssertEqual(Controls.roomSymbol("Parking"), "car.fill")
        XCTAssertEqual(Controls.roomSymbol("Terrace"), "tree.fill")
        XCTAssertEqual(Controls.roomSymbol("Pooja"), "sparkles")
        XCTAssertEqual(Controls.roomSymbol("Store"), "door.left.hand.open")
    }
}

@MainActor
final class RoomStoreTests: XCTestCase {
    private func makeStore() async -> HomeStore {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[{"id":"r1","name":"Kitchen","locked":true,"unlocked":false,"devices":[]}],"superProtected":{"configured":true}}"#)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        StubProtocol.replies["/api/switch-groups"] = .init(status: 200, body: #"{"groups":[{"id":"g","name":"Hall","members":[{"deviceId":"d1","code":"switch_1"}]}]}"#)
        let store = HomeStore(live: false)
        store.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                     session: StoredSession(token: "t", username: "u", role: "user"), onLost: {}, onUnauthorized: {})
        await store.refresh()
        return store
    }

    func testUnlockRoomWrongPasswordReturnsMessage() async {
        let store = await makeStore()
        StubProtocol.replies["/api/rooms/r1/unlock"] = .init(status: 400, body: #"{"error":"Incorrect password"}"#)
        let error = await store.unlockRoom("r1", password: "nope")
        XCTAssertEqual(error, "Incorrect password")
        XCTAssertEqual(StubProtocol.lastBody("/api/rooms/r1/unlock")["password"] as? String, "nope")
    }

    func testUnlockRoomSuccessRefreshes() async {
        let store = await makeStore()
        StubProtocol.replies["/api/rooms/r1/unlock"] = .init(status: 200, body: #"{"ok":true}"#)
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[{"id":"r1","name":"Kitchen","locked":true,"unlocked":true,"devices":[]}],"superProtected":{"configured":true}}"#)
        let error = await store.unlockRoom("r1", password: "right")
        XCTAssertNil(error)
        XCTAssertEqual(store.room("r1")?.isBlocked, false)
    }

    func testGroupedControlsLoaded() async {
        let store = await makeStore()
        XCTAssertTrue(store.inGroup("d1", "switch_1"))
        XCTAssertFalse(store.inGroup("d1", "switch_2"))
    }
}
