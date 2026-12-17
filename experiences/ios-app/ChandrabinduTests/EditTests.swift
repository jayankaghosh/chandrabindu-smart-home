import XCTest
@testable import Chandrabindu

@MainActor
final class EditTests: XCTestCase {
    private let light = DeviceFunction(code: "switch_1", name: "Light", type: "Boolean")
    private let fan = DeviceFunction(code: "switch_2", name: "Fan", type: "Boolean", protected: true)

    private func makeStore() async -> HomeStore {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[{"id":"r1","name":"Kitchen","devices":[]}],"superProtected":{"configured":true}}"#)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        let store = HomeStore(live: false)
        store.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                     session: StoredSession(token: "t", username: "admin", role: "admin"), onLost: {}, onUnauthorized: {})
        await store.refresh()
        return store
    }

    func testRenameRoomPatchesName() async {
        let store = await makeStore()
        StubProtocol.replies["/api/rooms/r1"] = .init(status: 200, body: #"{"ok":true}"#)
        let error = await store.renameRoom("r1", to: "  Pantry ")
        XCTAssertNil(error)
        let req = StubProtocol.seen.last { $0.url?.path == "/api/rooms/r1" }
        XCTAssertEqual(req?.httpMethod, "PATCH")
        XCTAssertEqual(StubProtocol.lastBody("/api/rooms/r1")["name"] as? String, "Pantry")
    }

    func testAddRoomPosts() async {
        let store = await makeStore()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"id":"local-x","name":"Store"}"#)
        let error = await store.addRoom("Store")
        XCTAssertNil(error)
        let post = StubProtocol.seen.last { $0.url?.path == "/api/rooms" && $0.httpMethod == "POST" }
        XCTAssertEqual(StubProtocol.body(post)["name"] as? String, "Store")
    }

    func testSaveDeviceSendsOnlyChangedLabelsAndProtect() async {
        let store = await makeStore()
        let device = UiDevice(id: "d1", name: "Panel", roomId: "r1", functions: [light, fan])
        StubProtocol.replies["/api/devices/d1"] = .init(status: 200, body: #"{"ok":true}"#)
        StubProtocol.replies["/api/devices/d1/protect"] = .init(status: 200, body: #"{"ok":true}"#)
        let error = await store.saveDevice(device, name: "Main panel", roomId: "r2",
                                           labels: ["switch_1": "Ceiling", "switch_2": "Fan"],
                                           protected: ["switch_1": false, "switch_2": false])
        XCTAssertNil(error)
        let body = StubProtocol.lastBody("/api/devices/d1")
        XCTAssertEqual(body["name"] as? String, "Main panel")
        XCTAssertEqual(body["roomId"] as? String, "r2")
        XCTAssertEqual(body["controls"] as? [String: String], ["switch_1": "Ceiling"])
        let protect = StubProtocol.seen.filter { $0.url?.path == "/api/devices/d1/protect" }
        XCTAssertEqual(protect.count, 1)
        XCTAssertEqual(protect.first?.httpMethod, "PUT")
        XCTAssertEqual(StubProtocol.body(protect.first)["code"] as? String, "switch_2")
        XCTAssertEqual(StubProtocol.body(protect.first)["protected"] as? Bool, false)
    }

    func testRoomLockSetAndRemove() async {
        let store = await makeStore()
        StubProtocol.replies["/api/rooms/r1/lock"] = .init(status: 400, body: #"{"error":"Password must be at least 4 characters"}"#)
        let short = await store.setRoomLock("r1", password: "12")
        XCTAssertEqual(short, "Password must be at least 4 characters")
        StubProtocol.replies["/api/rooms/r1/lock"] = .init(status: 200, body: #"{"ok":true}"#)
        let set = await store.setRoomLock("r1", password: "1234")
        XCTAssertNil(set)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/rooms/r1/lock" }?.httpMethod, "PUT")
        let removed = await store.removeRoomLock("r1")
        XCTAssertNil(removed)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/rooms/r1/lock" }?.httpMethod, "DELETE")
    }
}
