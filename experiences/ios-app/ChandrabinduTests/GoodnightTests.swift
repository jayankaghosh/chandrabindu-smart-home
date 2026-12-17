import XCTest
@testable import Chandrabindu

final class GoodnightTests: XCTestCase {
    private let light = DeviceFunction(code: "switch_1", name: "Light", type: "Boolean")
    private let modem = DeviceFunction(code: "switch_2", name: "Modem", type: "Boolean", protected: true)
    private let lock = DeviceFunction(code: "child_lock", name: "Lock", type: "Boolean")
    private var hall: Room { Room(id: "hall", name: "Hall", devices: [UiDevice(id: "d1", name: "Panel", functions: [light, modem, lock])]) }
    private var bed: Room { Room(id: "bed", name: "Bedroom", devices: [UiDevice(id: "d2", name: "Bed", functions: [light])]) }
    private var store: Room { Room(id: "store", name: "Store", devices: [UiDevice(id: "d3", name: "Lock only", functions: [lock])]) }

    func testRoundOrderSkipsAndAppendsNewRooms() {
        let round = GoodnightLogic.round(rooms: [hall, bed, store], order: ["bed"], skip: [])
        XCTAssertEqual(round.map(\.id), ["bed", "hall"])   // store has nothing to check
        XCTAssertEqual(GoodnightLogic.round(rooms: [hall, bed], order: ["bed", "hall"], skip: ["bed"]).map(\.id), ["hall"])
    }

    func testRoomCheckedNeedsConfirmAndNothingOn() {
        let off: [String: [String: JSONValue]] = ["d1": ["switch_1": .bool(false)]]
        XCTAssertFalse(GoodnightLogic.roomChecked(hall, values: off, confirmed: false, unreachable: [], leftAlone: false))
        XCTAssertTrue(GoodnightLogic.roomChecked(hall, values: off, confirmed: true, unreachable: [], leftAlone: false))
        let on: [String: [String: JSONValue]] = ["d1": ["switch_1": .bool(true)]]
        XCTAssertFalse(GoodnightLogic.roomChecked(hall, values: on, confirmed: true, unreachable: [], leftAlone: false))
    }

    func testProtectedNeverBlocksChecked() {
        let v: [String: [String: JSONValue]] = ["d1": ["switch_1": .bool(false), "switch_2": .bool(true), "child_lock": .bool(true)]]
        XCTAssertTrue(GoodnightLogic.roomChecked(hall, values: v, confirmed: true, unreachable: [], leftAlone: false))
    }

    func testLeftAloneCountsChecked() {
        XCTAssertFalse(GoodnightLogic.roomChecked(hall, values: [:], confirmed: true, unreachable: ["Panel"], leftAlone: false))
        XCTAssertTrue(GoodnightLogic.roomChecked(hall, values: [:], confirmed: true, unreachable: ["Panel"], leftAlone: true))
    }

    func testChangesListsNewlyOn() {
        let last = GoodnightLogic.LastCheck(checkedAt: 1000, on: [])
        let v: [String: [String: JSONValue]] = ["d2": ["switch_1": .bool(true)]]
        let s = GoodnightLogic.summary(last: last, changes: [], rooms: [hall, bed], values: v, live: false, time: { _ in "10:00 PM" })
        XCTAssertEqual(s.lead, "Since your last check at 10:00 PM:")
        XCTAssertEqual(s.lines, ["Light (Bedroom) is on now"])
    }

    func testChangesUseHistoryWhenLive() {
        let last = GoodnightLogic.LastCheck(checkedAt: 1000, on: [])
        let changes = [GoodnightLogic.Change(deviceId: "d1", code: "switch_1", value: true, at: 2000),
                       GoodnightLogic.Change(deviceId: "d1", code: "switch_1", value: false, at: 3000)]
        let s = GoodnightLogic.summary(last: last, changes: changes, rooms: [hall], values: [:], live: true, time: { $0 == 1000 ? "10:00 PM" : "11:00 PM" })
        XCTAssertEqual(s.lines, ["Light (Hall) turned off at 11:00 PM"])
    }

    func testNothingChanged() {
        let last = GoodnightLogic.LastCheck(checkedAt: 1000, on: [])
        let s = GoodnightLogic.summary(last: last, changes: [], rooms: [hall], values: [:], live: true, time: { _ in "10:00 PM" })
        XCTAssertEqual(s.lead, "Everything has stayed off since 10:00 PM, when you last checked.")
        XCTAssertEqual(GoodnightLogic.summary(last: nil, changes: [], rooms: [hall], values: [:], live: true, time: { _ in "" }).lead,
                       "Turn the dial to walk through the house, one room at a time.")
    }
}
