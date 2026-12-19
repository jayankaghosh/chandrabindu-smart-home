import XCTest
@testable import Chandrabindu

final class OfflineListTests: XCTestCase {
    private let e1 = DeviceFunction(code: "switch_1", name: "Elevation 1", type: "Boolean")
    private let e2 = DeviceFunction(code: "switch_2", name: "Elevation 2", type: "Boolean")
    private let lock = DeviceFunction(code: "child_lock", name: "Lock", type: "Boolean")

    private var rooms: [Room] {[
        Room(id: "hall", name: "Hall", devices: [UiDevice(id: "d1", name: "Front", functions: [e1, e2, lock]),
                                                 UiDevice(id: "d2", name: "Back", functions: [e1])]),
        Room(id: "bed", name: "Bedroom", devices: [UiDevice(id: "d3", name: "Bed", functions: [e1])], locked: true),
        Room(id: "garage", name: "Garage", devices: [UiDevice(id: "d4", name: "Remote", bluetooth: true, functions: [e1]),
                                                     UiDevice(id: "d5", name: "Door", functions: [e2])]),
    ]}

    func testListsWhatOfflineCountCountsByRoomInHouseOrder() {
        let groups = OfflineList.groups(rooms: rooms, offline: ["d5", "d1", "d3", "d4"])
        XCTAssertEqual(groups.map(\.room.id), ["hall", "garage"])   // locked room and Bluetooth left out, like offlineCount
        XCTAssertEqual(groups.flatMap(\.devices).map(\.id), ["d1", "d5"])
        XCTAssertEqual(OfflineList.count(groups), 2)
    }

    func testControlNamesSkipThePanelLock() {
        XCTAssertEqual(OfflineList.controls(rooms[0].devices[0]), "Elevation 1 · Elevation 2")
    }

    func testNothingOffline() {
        XCTAssertTrue(OfflineList.groups(rooms: rooms, offline: []).isEmpty)
    }
}
