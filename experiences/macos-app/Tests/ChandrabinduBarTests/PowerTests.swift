import XCTest
@testable import ChandrabinduBar

final class PowerTests: XCTestCase {
    private let t0 = Date(timeIntervalSince1970: 1_800_000_000)

    // MARK: Mains state

    func testMainsStateGridOffAndCheckingWhileUnknown() {
        let w = MainsWatch()
        XCTAssertEqual(w.state(reachable: true, switchOn: true, now: t0), .grid)
        XCTAssertEqual(w.state(reachable: true, switchOn: nil, now: t0), .grid, "no switch value yet still means the grid is there")
        XCTAssertEqual(w.state(reachable: true, switchOn: false, now: t0), .off)
        XCTAssertEqual(w.state(reachable: nil, switchOn: true, now: t0), .checking)
    }

    // The hub already waits 5 s of silence from the plug, so the app only rides out a flicker.
    func testMainsIsOutHalfASecondAfterTheHubSaysUnreachable() {
        var w = MainsWatch()
        w.observe(reachable: false, now: t0)
        XCTAssertEqual(w.state(reachable: false, switchOn: true, now: t0.addingTimeInterval(0.4)), .checking)
        w.observe(reachable: false, now: t0.addingTimeInterval(0.3))
        XCTAssertEqual(w.downSince, t0, "staying down keeps the first time it went down")
        XCTAssertEqual(w.outAt, t0.addingTimeInterval(0.5))
        XCTAssertEqual(w.state(reachable: false, switchOn: true, now: t0.addingTimeInterval(0.5)), .out)
        w.observe(reachable: true, now: t0.addingTimeInterval(10))
        XCTAssertNil(w.downSince)
        XCTAssertEqual(w.state(reachable: true, switchOn: true, now: t0.addingTimeInterval(10)), .grid)
    }

    func testABlipShorterThanTheGraceStartsOver() {
        var w = MainsWatch()
        w.observe(reachable: false, now: t0)
        w.observe(reachable: true, now: t0.addingTimeInterval(0.2))
        w.observe(reachable: false, now: t0.addingTimeInterval(1))
        XCTAssertEqual(w.state(reachable: false, switchOn: true, now: t0.addingTimeInterval(1.3)), .checking)
        XCTAssertEqual(w.state(reachable: false, switchOn: true, now: t0.addingTimeInterval(1.5)), .out)
    }

    // MARK: Power notifications

    func testFirstSettledStateIsTheBaseline() {
        var a = PowerAlerts()
        XCTAssertNil(a.next(.checking))
        XCTAssertNil(a.next(.out), "starting the app during a cut doesn't announce it")
        XCTAssertEqual(a.next(.grid), .restored)
    }

    func testCutAndRestoreFireOnceEachIgnoringChecking() {
        var a = PowerAlerts()
        XCTAssertNil(a.next(.grid))
        XCTAssertNil(a.next(.checking))
        XCTAssertNil(a.next(.grid), "a blip inside the grace is not a cut")
        XCTAssertNil(a.next(.checking))
        XCTAssertEqual(a.next(.out), .cut)
        XCTAssertNil(a.next(.out))
        XCTAssertNil(a.next(.checking))
        XCTAssertEqual(a.next(.grid), .restored)
        XCTAssertNil(a.next(.grid))
    }

    func testSwitchingThePlugOffIsNotAPowerCut() {
        var a = PowerAlerts()
        XCTAssertNil(a.next(.grid))
        XCTAssertNil(a.next(.off))
        XCTAssertNil(a.next(.grid))
    }

    func testNotificationWording() {
        XCTAssertEqual(PowerAlerts.Alert.cut.title, "Power cut")
        XCTAssertEqual(PowerAlerts.Alert.restored.title, "Power is back")
        XCTAssertEqual(PowerAlerts.Alert.cut.body(house: "Home", since: nil),
                       "The mains is out at Home. The house is running on the inverter.")
        XCTAssertTrue(PowerAlerts.Alert.cut.body(house: "Home", since: t0).contains(" since "))
        XCTAssertEqual(PowerAlerts.Alert.restored.body(house: "Home", since: t0),
                       "The grid supply is back at Home. The house is off the inverter.")
    }

    // MARK: Readings

    private func fn(_ code: String, _ type: String = Power.readingType, scale: Double? = nil, unit: String? = nil,
                    superProtected: Bool? = nil) -> DeviceFunction {
        DeviceFunction(code: code, name: code, type: type, unit: unit, scale: scale, superProtected: superProtected)
    }

    func testReadingFormatting() {
        XCTAssertEqual(Power.format(fn("cur_power", scale: 1, unit: "W"), .number(456)), "45.6 W")
        XCTAssertEqual(Power.format(fn("cur_power", scale: 1, unit: "W"), .number(4567)), "457 W")
        XCTAssertEqual(Power.format(fn("cur_power", scale: 0, unit: "W"), .number(12345)), "12,345 W")
        XCTAssertEqual(Power.format(fn("cur_power", scale: 1, unit: "W"), .number(0)), "0 W")
        XCTAssertEqual(Power.format(fn("cur_voltage", scale: 1, unit: "V"), .number(2312)), "231 V")
        XCTAssertEqual(Power.format(fn("cur_current", scale: 0, unit: "mA"), .number(210)), "210 mA")
        XCTAssertEqual(Power.format(fn("cur_current", scale: 0, unit: "mA"), .number(1240)), "1.24 A")
        XCTAssertEqual(Power.format(fn("add_ele", scale: 3), .number(1500)), "1.5 kWh")
        XCTAssertEqual(Power.format(fn("cur_power", scale: 1, unit: "W"), nil), "–")
        XCTAssertEqual(Power.format(fn("cur_power", scale: 1, unit: "W"), .string("12")), "–")
    }

    func testReadingsLeaveOutEnergyAndAreNeverControls() {
        let d = UiDevice(id: "p", name: "Plug", plug: true, functions: [
            fn("switch_1", "Boolean"), fn("cur_power"), fn("add_ele"), fn("child_lock", "Boolean"),
        ])
        XCTAssertEqual(Power.readings(d).map(\.code), ["cur_power"])
        XCTAssertEqual(Power.switchFn(d)?.code, "switch_1")
        XCTAssertEqual(d.functions.filter(Controls.isListed).map(\.code), ["switch_1"], "a plug is one control")
    }

    func testPlugGoesByItsOwnName() {
        let sw = fn("switch_1", "Boolean")
        let room = Room(id: "r", name: "Hall", devices: [])
        XCTAssertEqual(ControlRef(room: room, device: UiDevice(id: "p", name: "TV plug", plug: true, functions: [sw]), fn: sw).title, "TV plug")
        XCTAssertEqual(ControlRef(room: room, device: UiDevice(id: "b", name: "Board", functions: [sw]), fn: sw).title, "switch_1")
    }

    // MARK: Mains out of the rooms

    func testMainsIsTakenOutOfRooms() {
        let light = fn("switch_1", "Boolean")
        let mains = UiDevice(id: "m", name: "Mains", plug: true, mains: true, functions: [light])
        let lamp = UiDevice(id: "l", name: "Lamp", functions: [light])
        let rooms = [
            Room(id: "hall", name: "Hall", devices: [mains, lamp]),
            Room(id: "meter", name: "Meter", devices: [mains]),
            Room(id: "empty", name: "Empty", devices: []),
        ]
        let kept = Power.withoutMains(rooms, "m")
        XCTAssertEqual(kept.map(\.id), ["hall", "empty"], "a room left empty by the mains goes; an empty room stays")
        XCTAssertEqual(kept[0].devices.map(\.id), ["l"])
        XCTAssertEqual(Power.withoutMains(rooms, nil).map(\.id), rooms.map(\.id))
    }

    // MARK: Superadmin-only switch-off

    func testOnlyTheSuperadminMaySwitchTheMainsOff() {
        XCTAssertTrue(Power.canSwitchMains(username: "admin"))
        XCTAssertFalse(Power.canSwitchMains(username: "Admin"), "exactly the superadmin, not another admin")
        XCTAssertFalse(Power.canSwitchMains(username: "mia"))
        XCTAssertFalse(Power.canSwitchMains(username: nil))
        XCTAssertTrue(Power.mainsCommandAllowed(on: false, username: "admin"))
        XCTAssertFalse(Power.mainsCommandAllowed(on: false, username: "mia"))
        XCTAssertTrue(Power.mainsCommandAllowed(on: true, username: "mia"), "turning it on is always allowed")
    }

    @MainActor
    func testTheMainNetworkSwitchCanNeverBeOperated() {
        let state = AppState()
        state.useEphemeralSession(token: "t", username: "admin", role: "admin")
        let sw = fn("switch_1", "Boolean", superProtected: true)
        let device = UiDevice(id: "n", name: "Router", functions: [sw])
        let ref = ControlRef(room: Room(id: "r", name: "R", devices: [device]), device: device, fn: sw)
        XCTAssertEqual(state.block(ref), .superProtected, "not even the superadmin turns the network switch off")
    }
}
