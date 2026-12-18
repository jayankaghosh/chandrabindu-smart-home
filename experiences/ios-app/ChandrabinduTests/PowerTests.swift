import XCTest
@testable import Chandrabindu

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

    func testMainsIsOutHalfASecondAfterTheHubSaysUnreachable() {
        // The gateway already waits 5 s of silence before it reports the plug gone.
        var w = MainsWatch()
        XCTAssertEqual(w.grace, 0.5)
        w.observe(reachable: false, now: t0)
        XCTAssertEqual(w.state(reachable: false, switchOn: true, now: t0.addingTimeInterval(0.4)), .checking)
        w.observe(reachable: false, now: t0.addingTimeInterval(0.3))
        XCTAssertEqual(w.downSince, t0, "staying down keeps the first time it went down")
        XCTAssertEqual(w.outAt, t0.addingTimeInterval(0.5))
        XCTAssertEqual(w.state(reachable: false, switchOn: true, now: t0.addingTimeInterval(0.5)), .out)
        w.observe(reachable: true, now: t0.addingTimeInterval(40))
        XCTAssertNil(w.downSince)
        XCTAssertEqual(w.state(reachable: true, switchOn: true, now: t0.addingTimeInterval(40)), .grid)
    }

    func testABlipShorterThanTheGraceStartsOver() {
        var w = MainsWatch()
        w.observe(reachable: false, now: t0)
        w.observe(reachable: true, now: t0.addingTimeInterval(0.2))
        w.observe(reachable: false, now: t0.addingTimeInterval(10))
        XCTAssertEqual(w.state(reachable: false, switchOn: true, now: t0.addingTimeInterval(10.3)), .checking)
        XCTAssertEqual(w.state(reachable: false, switchOn: true, now: t0.addingTimeInterval(10.5)), .out)
    }

    // MARK: Power notifications

    func testFirstSettledStateIsTheBaseline() {
        var a = PowerAlerts()
        XCTAssertNil(a.next(.checking))
        XCTAssertNil(a.next(.out), "opening the app during a cut doesn't announce it")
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

    // MARK: Readings

    func testReadingFormatting() {
        func f(_ code: String, _ scale: Double?, _ unit: String?) -> DeviceFunction {
            DeviceFunction(code: code, name: code, type: Power.readingType, scale: scale, unit: unit)
        }
        XCTAssertEqual(Power.format(f("cur_power", 1, "W"), .number(456)), "45.6 W")
        XCTAssertEqual(Power.format(f("cur_power", 1, "W"), .number(4567)), "457 W")
        XCTAssertEqual(Power.format(f("cur_power", 0, "W"), .number(12345)), "12,345 W")
        XCTAssertEqual(Power.format(f("cur_power", 1, "W"), .number(0)), "0 W")
        XCTAssertEqual(Power.format(f("cur_voltage", 1, "V"), .number(2312)), "231 V")
        XCTAssertEqual(Power.format(f("cur_current", 0, "mA"), .number(210)), "210 mA")
        XCTAssertEqual(Power.format(f("cur_current", 0, "mA"), .number(1240)), "1.24 A")
        XCTAssertEqual(Power.format(f("add_ele", 3, nil), .number(1500)), "1.5 kWh")
        XCTAssertEqual(Power.format(f("cur_power", 1, "W"), nil), "–")
        XCTAssertEqual(Power.format(f("cur_power", 1, "W"), .string("12")), "–")
    }

    func testReadingsLeaveOutEnergy() {
        let d = UiDevice(id: "p", name: "Plug", functions: [
            DeviceFunction(code: "switch_1", name: "Socket", type: "Boolean"),
            DeviceFunction(code: "cur_power", name: "Power", type: "Reading"),
            DeviceFunction(code: "add_ele", name: "Energy", type: "Reading"),
            DeviceFunction(code: "child_lock", name: "Lock", type: "Boolean"),
        ])
        XCTAssertEqual(Power.readings(d).map(\.code), ["cur_power"])
        XCTAssertEqual(Power.switchFn(d)?.code, "switch_1")
        XCTAssertTrue(Power.hasReadings(d))
    }

    // MARK: Superadmin-only switch-off

    func testOnlyTheSuperadminMaySwitchTheMainsOff() {
        let sw = DeviceFunction(code: "switch_1", name: "Socket", type: "Boolean", superProtected: true)
        let mains = UiDevice(id: "m", name: "Mains", mains: true, functions: [sw])
        let room = Room(id: "r", name: "R", devices: [mains])
        func ctx(admin: Bool, superadmin: Bool) -> Blocks.Context {
            Blocks.Context(isAdmin: admin, appLocked: false, setupGateOpen: false, offline: [], isSuperadmin: superadmin)
        }
        XCTAssertEqual(Blocks.reason(sw, mains, room, newValue: .bool(false), ctx(admin: true, superadmin: false)), .mainsSuperadmin)
        XCTAssertEqual(Blocks.reason(sw, mains, room, newValue: .bool(false), ctx(admin: false, superadmin: false)), .mainsSuperadmin)
        XCTAssertNil(Blocks.reason(sw, mains, room, newValue: .bool(false), ctx(admin: true, superadmin: true)))
        XCTAssertNil(Blocks.reason(sw, mains, room, newValue: .bool(true), ctx(admin: false, superadmin: false)), "turning it on is always allowed")

        let lifeline = UiDevice(id: "l", name: "Router", functions: [sw])
        XCTAssertEqual(Blocks.reason(sw, lifeline, room, newValue: .bool(false), ctx(admin: true, superadmin: true)), .superProtected,
                       "the network switch can never be turned off, not even by the superadmin")

        XCTAssertTrue(Power.canSwitchMains(username: "admin"))
        XCTAssertFalse(Power.canSwitchMains(username: "Admin"))
        XCTAssertFalse(Power.canSwitchMains(username: "mia"))
    }

    // MARK: Usage ranges

    func testPresetRangesEndNow() {
        let now = t0
        let s = Energy.span(range: "7d", customFrom: now, customTo: now, now: now)
        XCTAssertEqual(s.to, now)
        XCTAssertEqual(s.from, now.addingTimeInterval(-7 * 86_400))
        XCTAssertEqual(Energy.span(range: "1d", customFrom: now, customTo: now, now: now).from, now.addingTimeInterval(-86_400))
        XCTAssertEqual(Energy.span(range: "30d", customFrom: now, customTo: now, now: now).from, now.addingTimeInterval(-30 * 86_400))
    }

    func testCustomRangeRunsFromStartOfFirstDayToEndOfLast() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Kolkata")!
        func day(_ d: Int, _ h: Int = 15) -> Date { cal.date(from: DateComponents(year: 2026, month: 12, day: d, hour: h))! }
        let now = day(18, 21)
        let s = Energy.span(range: "custom", customFrom: day(10), customTo: day(12), now: now, calendar: cal)
        XCTAssertEqual(s.from, day(10, 0))
        XCTAssertEqual(s.to, day(13, 0))
        let swapped = Energy.span(range: "custom", customFrom: day(12), customTo: day(10), now: now, calendar: cal)
        XCTAssertEqual(swapped.from, day(10, 0))
        XCTAssertEqual(swapped.to, day(13, 0), "dates in either order")
        let today = Energy.span(range: "custom", customFrom: day(17), customTo: day(18), now: now, calendar: cal)
        XCTAssertEqual(today.to, now, "capped at now")
    }

    // MARK: Tariff

    private let tariffJSON = #"{"slabs":[{"upTo":100,"rate":4.75},{"upTo":null,"rate":5.9}],"fixedPerKw":150,"sanctionedKw":3,"taxPct":9,"cycleDay":1,"freeUnits":0}"#

    private func tariff() throws -> Tariff { try JSONDecoder().decode(Tariff.self, from: Data(tariffJSON.utf8)) }

    func testTariffDecodesAndLabelsItsSlabs() throws {
        var t = try tariff()
        XCTAssertNil(t.problem)
        XCTAssertEqual(t.slabLabel(0), "0 to")
        XCTAssertEqual(t.slabLabel(1), "Above 100")
        t.removeSlab(at: 0)
        XCTAssertEqual(t.slabs, [Tariff.Slab(upTo: nil, rate: 5.9)])
        XCTAssertEqual(t.slabLabel(0), "All units")
        t.removeSlab(at: 0)
        XCTAssertEqual(t.slabs.count, 1, "the last slab can't be removed")
    }

    func testAddingASlabLimitsTheLastOneByAHundred() throws {
        var t = try tariff()
        t.addSlab()
        XCTAssertEqual(t.slabs, [Tariff.Slab(upTo: 100, rate: 4.75), Tariff.Slab(upTo: 200, rate: 5.9), Tariff.Slab(upTo: nil, rate: 5.9)])
        XCTAssertNil(t.problem)
        t.removeSlab(at: 2)
        XCTAssertEqual(t.slabs.last?.upTo, nil, "whatever slab ends up last has no limit")
    }

    func testTariffValidationMatchesTheHub() throws {
        let message = "Check the tariff: every rate and limit must be a number, and slab limits must go up."
        var t = try tariff(); t.addSlab(); t.slabs[1].upTo = 50
        XCTAssertEqual(t.problem, message, "limits must go up")
        t = try tariff(); t.slabs[0].rate = .nan
        XCTAssertEqual(t.problem, message, "a blank field")
        t = try tariff(); t.slabs[0].upTo = nil
        XCTAssertEqual(t.problem, message, "only the last slab is open")
        t = try tariff(); t.cycleDay = 0
        XCTAssertEqual(t.problem, message)
        t = try tariff(); t.taxPct = 101
        XCTAssertEqual(t.problem, message)
        t = try tariff(); t.slabs[1].upTo = 5
        XCTAssertNil(t.problem, "the last slab's limit is ignored")
    }

    func testTariffBodySendsNullForTheLastLimit() throws {
        var t = try tariff()
        t.slabs[1].upTo = 999
        let body = t.body
        let data = try JSONSerialization.data(withJSONObject: body)
        let back = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        let slabs = back["slabs"] as! [[String: Any]]
        XCTAssertEqual(slabs[0]["upTo"] as? Double, 100)
        XCTAssertTrue(slabs[1]["upTo"] is NSNull)
        XCTAssertEqual(slabs[1]["rate"] as? Double, 5.9)
        XCTAssertEqual(back["cycleDay"] as? Double, 1)
        XCTAssertEqual(try JSONDecoder().decode(Tariff.self, from: data).slabs.last?.upTo, nil)
    }

    // MARK: Mains settings

    func testMainsOptionsAreDevicesWithReadings() {
        let plug = UiDevice(id: "p", name: "Plug", functions: [DeviceFunction(code: "cur_power", name: "Power", type: "Reading")])
        let panel = UiDevice(id: "d", name: "Panel", functions: [DeviceFunction(code: "switch_1", name: "Light", type: "Boolean")])
        let opts = SettingsLogic.mainsOptions([Room(id: "h", name: "Hall", devices: [panel, plug])])
        XCTAssertEqual(opts.map(\.label), ["Hall · Plug"])
        XCTAssertEqual(SettingsLogic.mainsLabel(nil, options: opts), "None")
        XCTAssertEqual(SettingsLogic.mainsLabel(MainsRef(deviceId: "p", code: "switch_1"), options: opts), "Hall · Plug")
        XCTAssertEqual(SettingsLogic.mainsLabel(MainsRef(deviceId: "x", code: "switch_1"), options: opts), "A device that is no longer in the catalog")
    }
}

private let mainsRooms = #"""
{"rooms":[
  {"id":"hall","name":"Hall","devices":[
    {"id":"d1","name":"Panel","functions":[{"code":"switch_1","name":"Light","type":"Boolean"}]},
    {"id":"m","name":"Mains Plug","plug":true,"mains":true,"functions":[
      {"code":"switch_1","name":"Socket","type":"Boolean","protected":true,"superProtected":true},
      {"code":"cur_power","name":"Power","type":"Reading","scale":1,"unit":"W"},
      {"code":"cur_voltage","name":"Voltage","type":"Reading","scale":1,"unit":"V"}]}]},
  {"id":"meter","name":"Meter room","devices":[
    {"id":"m","name":"Mains Plug","functions":[{"code":"switch_1","name":"Socket","type":"Boolean"}]}]},
  {"id":"spare","name":"Spare","devices":[]}],
 "mains":{"deviceId":"m","code":"switch_1"},
 "me":{"username":"admin","role":"admin"},
 "houseName":"Chandrabindu","superProtected":{"configured":true}}
"""#

@MainActor
final class MainsStoreTests: XCTestCase {
    private var store: HomeStore!
    private var alerts: [PowerAlerts.Alert] = []

    override func setUp() async throws {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: mainsRooms)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[{"deviceId":"m","code":"switch_1"}]}"#)
        StubProtocol.replies["/api/protected"] = .init(status: 200, body: #"{"controls":[{"deviceId":"m","code":"switch_1","deviceName":"Mains","controlName":"Socket","state":"off"}]}"#)
        store = HomeStore(live: false)
        alerts = []
        store.onPowerAlert = { [weak self] a, _ in self?.alerts.append(a) }
        store.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                     session: StoredSession(token: "t", username: "admin", role: "admin"),
                     onLost: {}, onUnauthorized: {})
        await store.refresh()
    }

    private func event(_ name: String, _ json: String) { store.handleEvent(name, Data(json.utf8)) }

    func testTheMainsPlugLeavesEveryRoom() {
        XCTAssertEqual(store.rooms.map(\.id), ["hall", "spare"], "a room left empty by the mains goes; an empty room stays")
        XCTAssertEqual(store.rooms.first?.devices.map(\.id), ["d1"])
        XCTAssertEqual(store.allRooms.count, 3)
        XCTAssertEqual(store.mainsDevice?.name, "Mains Plug")
        XCTAssertNil(store.locate("m"))
        XCTAssertTrue(store.protectedOff.isEmpty, "the protected alert doesn't list the mains")
        event("change", #"{"deviceId":"m","code":"switch_1","value":true}"#)
        XCTAssertEqual(store.onCount(), 0)
        XCTAssertEqual(HomeStore.withoutMains(store.allRooms, nil).count, 3)
    }

    func testMainsStateFollowsTheLiveStream() {
        XCTAssertEqual(store.mainsState, .checking, "nothing heard yet")
        event("snapshot", #"{"devices":[{"id":"m","connected":true,"status":{"switch_1":true,"cur_voltage":2310}}]}"#)
        XCTAssertEqual(store.mainsState, .grid)
        event("change", #"{"deviceId":"m","code":"switch_1","value":false}"#)
        XCTAssertEqual(store.mainsState, .off)
        event("change", #"{"deviceId":"m","code":"switch_1","value":true}"#)
        event("state", #"{"deviceId":"m","connected":false}"#)
        XCTAssertEqual(store.mainsState, .checking, "a blip isn't a cut yet")
        XCTAssertTrue(alerts.isEmpty)
    }

    func testPowerCutAndRestoreAlertAfterTheGrace() async throws {
        store.mainsGrace = 0.3
        event("snapshot", #"{"devices":[{"id":"m","connected":true,"status":{"switch_1":true}}]}"#)
        event("state", #"{"deviceId":"m","connected":false}"#)
        XCTAssertEqual(store.mainsState, .checking)
        try await Task.sleep(for: .milliseconds(600))
        XCTAssertEqual(store.mainsState, .out)
        XCTAssertNotNil(store.mainsDownSince)
        XCTAssertEqual(alerts, [.cut])
        event("state", #"{"deviceId":"m","connected":true}"#)
        XCTAssertEqual(store.mainsState, .grid)
        XCTAssertEqual(alerts, [.cut, .restored])
    }

    func testReconnectingDuringACutDoesNotReadStaleValuesAsPowerBack() async throws {
        store.mainsGrace = 0.2
        event("snapshot", #"{"devices":[{"id":"m","connected":false,"status":{"switch_1":true}}]}"#)
        try await Task.sleep(for: .milliseconds(400))
        XCTAssertEqual(store.mainsState, .out)
        event("snapshot", #"{"devices":[{"id":"m","connected":false,"status":{"switch_1":true}}]}"#)
        XCTAssertEqual(store.mainsState, .out)
        XCTAssertTrue(alerts.isEmpty, "the first settled state (out) is the baseline")
    }

    func testOnlyTheSuperadminGetsPastTheMainsBlock() throws {
        let device = try XCTUnwrap(store.mainsDevice)
        let fn = try XCTUnwrap(Power.switchFn(device))
        let room = store.allRooms[0]
        event("snapshot", #"{"devices":[{"id":"m","connected":true,"status":{"switch_1":true}}]}"#)
        XCTAssertTrue(store.isSuperadmin)
        XCTAssertNil(store.block(fn, device, room, newValue: .bool(false)))
    }

    func testReadingsSheetAsksTheHubToWatch() async {
        StubProtocol.replies["/api/devices/m/readings"] = .init(status: 204, body: "")
        await store.watchReadings("m")
        let req = StubProtocol.seen.last { $0.url?.path == "/api/devices/m/readings" }
        XCTAssertEqual(req?.httpMethod, "POST")
    }
}

@MainActor
final class MergedAssistantTests: XCTestCase {
    func testSpokenTurnsJoinTheTypedThreadInOrder() async {
        let home = HomeStore(live: false)
        let model = AssistantModel(home: home)
        model.mergeVoice([VoiceTurn(id: "u1", role: "user", text: ""), VoiceTurn(id: "r1", role: "assistant", text: "Turning")])
        model.mergeVoice([VoiceTurn(id: "u1", role: "user", text: "Kitchen light off"), VoiceTurn(id: "r1", role: "assistant", text: "Turning it off.")])
        XCTAssertEqual(model.messages.map(\.content), ["Kitchen light off", "Turning it off."],
                       "your words stay above the reply even when their transcript arrives later")
        XCTAssertEqual(model.messages.map(\.role), ["user", "assistant"])
    }
}
