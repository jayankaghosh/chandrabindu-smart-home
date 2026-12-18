import XCTest
@testable import ChandrabinduBar

/// The panel's view of the mains, fed from a rooms payload and live events (no hub involved).
@MainActor
final class MainsStateTests: XCTestCase {
    private let rooms = """
    {"houseName":"Home","mains":{"deviceId":"m","code":"switch_1"},"me":{"username":"admin","role":"admin"},
     "rooms":[
      {"id":"hall","name":"Hall","devices":[
        {"id":"m","name":"Mains Plug","plug":true,"mains":true,"functions":[
          {"code":"switch_1","name":"Socket","type":"Boolean","protected":true,"superProtected":true},
          {"code":"cur_power","name":"Power","type":"Reading","scale":1,"unit":"W"}]},
        {"id":"l","name":"Lamp","functions":[{"code":"switch_1","name":"Light","type":"Boolean"}]}]},
      {"id":"meter","name":"Meter box","devices":[
        {"id":"m","name":"Mains Plug","plug":true,"mains":true,"functions":[
          {"code":"switch_1","name":"Socket","type":"Boolean","protected":true,"superProtected":true}]}]}]}
    """

    private func makeState(user: String = "admin") throws -> AppState {
        let state = AppState()
        state.useEphemeralSession(token: "t", username: user, role: "admin")
        state.apply(try JSONDecoder().decode(RoomsResponse.self, from: Data(rooms.utf8)))
        return state
    }

    private func event(_ state: AppState, _ name: String, _ json: String) {
        state.handleEvent(name, Data(json.utf8))
    }

    func testMainsIsLeftOutOfRoomsCountsAndSearch() throws {
        let state = try makeState()
        XCTAssertEqual(state.rooms.map(\.id), ["hall"])
        XCTAssertEqual(state.rooms[0].devices.map(\.id), ["l"])
        XCTAssertEqual(state.mainsDevice?.name, "Mains Plug")
        event(state, "snapshot", #"{"devices":[{"id":"m","connected":true,"status":{"switch_1":true,"cur_power":4120}},{"id":"l","connected":true,"status":{"switch_1":true}}]}"#)
        XCTAssertEqual(state.onCount, 1, "only the lamp counts")
        state.query = "socket"
        XCTAssertTrue(state.searchHits.isEmpty)
        state.query = "mains"
        XCTAssertTrue(state.searchHits.isEmpty)
        XCTAssertEqual(state.mainsState, .grid)
    }

    func testPowerCutAndBackAfterTheGrace() async throws {
        let state = try makeState()
        state.mainsGrace = 0.2
        var alerts: [PowerAlerts.Alert] = []
        state.onPowerAlert = { alert, _ in alerts.append(alert) }

        event(state, "snapshot", #"{"devices":[{"id":"m","connected":true,"status":{"switch_1":true}}]}"#)
        XCTAssertEqual(state.mainsState, .grid)
        XCTAssertTrue(alerts.isEmpty, "the first state is the baseline")

        event(state, "state", #"{"deviceId":"m","connected":false}"#)
        XCTAssertEqual(state.mainsState, .checking, "not out until the grace runs out")
        try await Task.sleep(nanoseconds: 450_000_000)
        XCTAssertEqual(state.mainsState, .out)
        XCTAssertNotNil(state.mainsDownSince)
        XCTAssertEqual(alerts, [.cut])

        event(state, "change", #"{"deviceId":"m","code":"cur_power","value":10}"#)
        XCTAssertEqual(state.mainsState, .grid)
        XCTAssertEqual(alerts, [.cut, .restored])

        event(state, "change", #"{"deviceId":"m","code":"switch_1","value":false}"#)
        XCTAssertEqual(state.mainsState, .off, "switched off is on the inverter, but not a power cut")
        XCTAssertEqual(alerts, [.cut, .restored])
    }

    func testAShortBlipIsNotAPowerCut() async throws {
        let state = try makeState()
        state.mainsGrace = 0.3
        var alerts: [PowerAlerts.Alert] = []
        state.onPowerAlert = { alert, _ in alerts.append(alert) }
        event(state, "snapshot", #"{"devices":[{"id":"m","connected":true,"status":{"switch_1":true}}]}"#)
        event(state, "state", #"{"deviceId":"m","connected":false}"#)
        try await Task.sleep(nanoseconds: 100_000_000)
        event(state, "state", #"{"deviceId":"m","connected":true}"#)
        try await Task.sleep(nanoseconds: 400_000_000)
        XCTAssertEqual(state.mainsState, .grid)
        XCTAssertTrue(alerts.isEmpty)
    }

    func testOnlyTheSuperadminSwitchesTheMainsOff() throws {
        let state = try makeState(user: "mia")
        event(state, "snapshot", #"{"devices":[{"id":"m","connected":true,"status":{"switch_1":true}}]}"#)
        XCTAssertFalse(state.isSuperadmin)
        state.setMains(on: false)
        XCTAssertEqual(state.value("m", "switch_1"), .bool(true), "refused before anything is sent")
        XCTAssertTrue(state.pending.isEmpty)
        XCTAssertTrue(try makeState().isSuperadmin)
    }
}
