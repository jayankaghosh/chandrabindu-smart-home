import XCTest
@testable import Chandrabindu

final class WhatsOnTests: XCTestCase {
    private let light = DeviceFunction(code: "switch_1", name: "Light", type: "Boolean")
    private let modem = DeviceFunction(code: "switch_2", name: "Modem", type: "Boolean", protected: true)
    private let lifeline = DeviceFunction(code: "switch_3", name: "Router", type: "Boolean", superProtected: true)
    private let lock = DeviceFunction(code: "child_lock", name: "Lock", type: "Boolean")
    private let fan = DeviceFunction(code: "fan_speed", name: "Fan", type: "Enum", range: ["0", "25", "50", "75", "100"])
    private let mode = DeviceFunction(code: "mode", name: "Mode", type: "Enum", range: ["auto", "sleep"])

    private var hall: Room { Room(id: "hall", name: "Hall", devices: [UiDevice(id: "d1", name: "Panel", functions: [light, modem, lifeline, lock, fan, mode])]) }
    private var bed: Room { Room(id: "bed", name: "Bedroom", devices: [UiDevice(id: "d2", name: "Bed", functions: [light])], locked: true) }
    private var garage: Room { Room(id: "garage", name: "Garage", devices: [UiDevice(id: "d3", name: "Remote", bluetooth: true, functions: [light])]) }

    private let allOn: [String: [String: JSONValue]] = [
        "d1": ["switch_1": .bool(true), "switch_2": .bool(true), "switch_3": .bool(true), "child_lock": .bool(true),
               "fan_speed": .string("50"), "mode": .string("sleep")],
        "d2": ["switch_1": .bool(true)],
        "d3": ["switch_1": .bool(true)],
    ]

    func testListsOnlyCountingControlsByRoomInHouseOrder() {
        let groups = WhatsOn.groups(rooms: [bed, hall, garage], values: allOn)
        XCTAssertEqual(groups.map(\.room.id), ["bed", "hall"])          // house order, Bluetooth never listed
        XCTAssertEqual(groups[1].rows.map(\.fn.code), ["switch_1", "fan_speed"])
        XCTAssertEqual(groups[1].rows[0].deviceName, "Panel")
        XCTAssertEqual(WhatsOn.count(groups), 3)
    }

    func testLockedRoomRowsAreNotActionable() {
        let groups = WhatsOn.groups(rooms: [bed, hall], values: allOn)
        XCTAssertFalse(groups[0].rows[0].actionable)
        XCTAssertTrue(groups[1].rows[0].actionable)
        XCTAssertEqual(WhatsOn.actionable(groups).map(\.id), ["d1:switch_1", "d1:fan_speed"])
        let unlocked = Room(id: "bed", name: "Bedroom", devices: bed.devices, locked: true, unlocked: true)
        XCTAssertTrue(WhatsOn.groups(rooms: [unlocked], values: allOn)[0].rows[0].actionable)
    }

    func testOffThingsDisappearButInFlightRowsStay() {
        let v: [String: [String: JSONValue]] = ["d1": ["switch_1": .bool(false), "fan_speed": .string("0")]]
        XCTAssertTrue(WhatsOn.groups(rooms: [hall], values: v).isEmpty)
        let busy = WhatsOn.groups(rooms: [hall], values: v, busy: ["d1:switch_1"])
        XCTAssertEqual(busy.first?.rows.map(\.id), ["d1:switch_1"])
    }

    func testOffValueAndFanSpeed() {
        let rows = WhatsOn.groups(rooms: [hall], values: allOn)[0].rows
        XCTAssertEqual(rows[0].offValue, .bool(false))
        XCTAssertEqual(rows[1].offValue, .string("0"))
        XCTAssertNil(rows[0].speed)
        XCTAssertEqual(rows[1].speed, "Med")
    }
}
