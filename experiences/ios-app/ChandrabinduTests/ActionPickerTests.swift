import XCTest
@testable import Chandrabindu

final class ActionPickerTests: XCTestCase {
    func testCandidatesExcludeProtected() {
        let fns = [
            DeviceFunction(code: "switch_1", name: "Light", type: "Boolean"),
            DeviceFunction(code: "switch_2", name: "Modem", type: "Boolean", protected: true),
            DeviceFunction(code: "switch_3", name: "Lifeline", type: "Boolean", superProtected: true),
            DeviceFunction(code: "child_lock", name: "Lock", type: "Boolean"),
            DeviceFunction(code: "countdown", name: "Timer", type: "String"),
        ]
        let rooms = [
            Room(id: "r1", name: "Hall", devices: [UiDevice(id: "d1", name: "Panel", functions: fns),
                                                  UiDevice(id: "d2", name: "Speaker", bluetooth: true, functions: [fns[0]])]),
            Room(id: "r2", name: "Empty", devices: [UiDevice(id: "d3", name: "Only lock", functions: [fns[3]])]),
        ]
        let c = ActionPicker.candidates(rooms: rooms)
        XCTAssertEqual(c.map { "\($0.device.id):\($0.fn.code)" }, ["d1:switch_1"])
        XCTAssertEqual(ActionPicker.usableRooms(rooms).map(\.id), ["r1"])
    }

    func testDefaultValues() {
        XCTAssertEqual(ActionPicker.defaultValue(DeviceFunction(code: "a", name: "", type: "Boolean")), .bool(true))
        XCTAssertEqual(ActionPicker.defaultValue(DeviceFunction(code: "a", name: "", type: "Enum", range: ["0", "25"])), .string("0"))
        XCTAssertEqual(ActionPicker.defaultValue(DeviceFunction(code: "a", name: "", type: "Integer", min: 10, max: 1000)), .number(1000))
    }
}

@MainActor
final class RoutineEditTests: XCTestCase {
    private func makeRules() async -> RulesStore {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[],"superProtected":{"configured":true}}"#)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        StubProtocol.replies["/api/routines"] = .init(status: 200, body: #"{"routines":[]}"#)
        let home = HomeStore(live: false)
        home.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                    session: StoredSession(token: "t", username: "admin", role: "admin"), onLost: {}, onUnauthorized: {})
        await home.refresh()
        return RulesStore(home: home)
    }

    private let action = RoutineAction(deviceId: "d1", code: "switch_1", value: .bool(false), delayMs: 500)

    func testCreateRoutinePosts() async {
        let rules = await makeRules()
        let error = await rules.saveRoutine(id: nil, name: " Movie night ", actions: [action])
        XCTAssertNil(error)
        let post = StubProtocol.seen.last { $0.url?.path == "/api/routines" && $0.httpMethod == "POST" }
        let body = StubProtocol.body(post)
        XCTAssertEqual(body["name"] as? String, "Movie night")
        let actions = body["actions"] as? [[String: Any]]
        XCTAssertEqual(actions?.first?["code"] as? String, "switch_1")
        XCTAssertEqual(actions?.first?["value"] as? Bool, false)
        XCTAssertEqual(actions?.first?["delayMs"] as? Int, 500)
    }

    func testEditRoutinePutsAndValidates() async {
        let rules = await makeRules()
        let noName = await rules.saveRoutine(id: "rt", name: "  ", actions: [action])
        XCTAssertEqual(noName, "Give the routine a name")
        let noActions = await rules.saveRoutine(id: "rt", name: "A", actions: [])
        XCTAssertEqual(noActions, "Add at least one action")
        StubProtocol.replies["/api/routines/rt"] = .init(status: 200, body: #"{"ok":true}"#)
        let ok = await rules.saveRoutine(id: "rt", name: "A", actions: [action])
        XCTAssertNil(ok)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/routines/rt" }?.httpMethod, "PUT")
    }

    func testDeleteRoutine() async {
        let rules = await makeRules()
        StubProtocol.replies["/api/routines/rt"] = .init(status: 200, body: #"{"ok":true}"#)
        let error = await rules.deleteRoutine("rt")
        XCTAssertNil(error)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/routines/rt" }?.httpMethod, "DELETE")
    }
}
