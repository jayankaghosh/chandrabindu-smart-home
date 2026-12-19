import XCTest
@testable import Chandrabindu

@MainActor
final class ScheduleTests: XCTestCase {
    private func fn(_ code: String, _ type: String, range: [String]? = nil, protected: Bool? = nil, superProtected: Bool? = nil) -> DeviceFunction {
        DeviceFunction(code: code, name: code, type: type, range: range, protected: protected, superProtected: superProtected)
    }
    private func device(_ fns: [DeviceFunction], bluetooth: Bool? = nil) -> UiDevice {
        UiDevice(id: "d1", name: "Panel", bluetooth: bluetooth, functions: fns)
    }

    // MARK: Decoding

    func testDecodesSwitchAndFanSchedules() throws {
        let json = #"{"schedules":[{"id":"sch-1","deviceId":"d1","code":"switch_1","value":false,"runAt":1800000000000,"createdBy":"admin","createdAt":1799990000000},{"id":"sch-2","deviceId":"d2","code":"fan_speed","value":"50","runAt":1800000600000,"createdBy":"maa","createdAt":1799990000000}]}"#
        let r = try JSONDecoder().decode(SchedulesResponse.self, from: Data(json.utf8))
        XCTAssertEqual(r.schedules.count, 2)
        XCTAssertEqual(r.schedules[0].value, .bool(false))
        XCTAssertEqual(r.schedules[1].value, .string("50"))
        XCTAssertEqual(r.schedules[1].createdBy, "maa")
        XCTAssertEqual(r.schedules[0].runAt, 1_800_000_000_000)
    }

    // MARK: What can be scheduled (lib/scheduleRules.ts)

    func testSwitchesAndFanSpeedsOnly() {
        let sw = fn("switch_1", "Boolean"), fan = fn("fan", "Enum", range: ["0", "25", "50"]), mode = fn("mode", "Enum", range: ["auto", "eco"])
        let d = device([sw, fan, mode])
        XCTAssertEqual(Schedules.target(d, sw), sw)
        XCTAssertEqual(Schedules.target(d, fan), fan)
        XCTAssertNil(Schedules.target(d, mode), "a mode enum isn't a fan speed")
        XCTAssertNil(Schedules.target(d, fn("lvl", "Enum", range: ["25", "50"])), "a fan speed needs an off level")
    }

    func testProtectedLifelineChildLockAndBluetoothAreNeverOffered() {
        let prot = fn("switch_2", "Boolean", protected: true), life = fn("switch_3", "Boolean", superProtected: true), lock = fn("child_lock", "Boolean")
        let d = device([prot, life, lock])
        XCTAssertNil(Schedules.target(d, prot))
        XCTAssertNil(Schedules.target(d, life))
        XCTAssertNil(Schedules.target(d, lock))
        let sw = fn("switch_1", "Boolean")
        XCTAssertNil(Schedules.target(device([sw], bluetooth: true), sw))
    }

    func testDimmerUsesItsPairedSwitch() {
        let led1 = fn("switch_led_1", "Boolean"), led2 = fn("switch_led_2", "Boolean")
        let b2 = fn("bright_value_2", "Integer")
        XCTAssertEqual(Schedules.target(device([led1, led2, b2]), b2), led2, "paired by channel number")
        XCTAssertNil(Schedules.target(device([led1, b2]), b2), "no switch on that channel")
        let plain = fn("bright_value", "Integer")
        XCTAssertEqual(Schedules.target(device([led1, plain]), plain), led1, "the only switch there is")
        XCTAssertNil(Schedules.target(device([led1, led2, plain]), plain), "two switches and no channel: hidden")
        XCTAssertNil(Schedules.target(device([fn("child_lock", "Boolean"), plain]), plain), "a panel lock is never the pair")
    }

    // MARK: Text

    func testRelativeTime() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let ms = now.timeIntervalSince1970 * 1000
        XCTAssertEqual(Schedules.relTime(ms + 20_000, now: now), "any moment")
        XCTAssertEqual(Schedules.relTime(ms - 60_000, now: now), "any moment")
        XCTAssertEqual(Schedules.relTime(ms + 30_000, now: now), "in 1 min", "rounds half a minute up, like Math.round")
        XCTAssertEqual(Schedules.relTime(ms + 15 * 60_000, now: now), "in 15 min")
        XCTAssertEqual(Schedules.relTime(ms + 60 * 60_000, now: now), "in 1 h")
        XCTAssertEqual(Schedules.relTime(ms + 80 * 60_000, now: now), "in 1 h 20 min")
        XCTAssertEqual(Schedules.relTime(ms + (2 * 1440 + 3 * 60 + 10) * 60_000, now: now), "in 2 d 3 h", "minutes drop once it's days")
        XCTAssertEqual(Schedules.relTime(ms + 1440 * 60_000, now: now), "in 1 d")
    }

    func testActionLabelsAndOptions() {
        let fan = fn("fan", "Enum", range: ["0", "25", "100"])
        XCTAssertEqual(Schedules.actionLabel(nil, .bool(true)), "Turn on")
        XCTAssertEqual(Schedules.actionLabel(nil, .bool(false)), "Turn off")
        XCTAssertEqual(Schedules.actionLabel(fan, .string("0")), "Turn off")
        XCTAssertEqual(Schedules.actionLabel(fan, .string("25")), "On at Low")
        XCTAssertEqual(Schedules.actionLabel(nil, .string("25")), "On at 25", "a removed control shows the raw value")
        XCTAssertEqual(Schedules.options(fan).map(\.label), ["Off", "On · Low", "On · Max"])
        XCTAssertEqual(Schedules.options(fn("s", "Boolean")).map(\.value), [.bool(true), .bool(false)])
        XCTAssertEqual(Schedules.customMinutes(hours: "2", minutes: "15"), 135)
        XCTAssertEqual(Schedules.customMinutes(hours: "", minutes: "x"), 0)
    }

    // MARK: Hub calls

    private func store() -> HomeStore {
        let s = HomeStore(live: false)
        s.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                 session: StoredSession(token: "t", username: "maa", role: "user"), onLost: {}, onUnauthorized: {})
        return s
    }
    private let one = #"{"schedules":[{"id":"sch-1","deviceId":"d1","code":"switch_1","value":false,"runAt":1,"createdBy":"maa","createdAt":0}]}"#

    func testCreatePostsTheBodyAndRefreshes() async {
        StubProtocol.reset()
        StubProtocol.replies["/api/schedules"] = .init(status: 200, body: one)
        let s = store()
        let err = await s.createSchedule(deviceId: "d1", code: "switch_1", value: .bool(false), delayMin: 60)
        XCTAssertNil(err)
        let post = StubProtocol.seen.first { $0.httpMethod == "POST" }
        let body = StubProtocol.body(post)
        XCTAssertEqual(body["deviceId"] as? String, "d1")
        XCTAssertEqual(body["code"] as? String, "switch_1")
        XCTAssertEqual(body["value"] as? Bool, false)
        XCTAssertEqual(body["delayMin"] as? Int, 60)
        XCTAssertEqual(s.scheduleCount("d1", "switch_1"), 1)
        XCTAssertEqual(s.scheduleCount("d1", "switch_2"), 0)
    }

    func testLockedRoomMessageComesBack() async {
        StubProtocol.reset()
        StubProtocol.replies["/api/schedules"] = .init(status: 423, body: #"{"error":"This room is locked. Unlock it to schedule its switches.","locked":true}"#)
        let err = await store().createSchedule(deviceId: "d1", code: "switch_1", value: .string("50"), delayMin: 15)
        XCTAssertEqual(err, "This room is locked. Unlock it to schedule its switches.")
    }

    func testCancelSendsDeleteAndRefreshes() async {
        StubProtocol.reset()
        StubProtocol.replies["/api/schedules"] = .init(status: 200, body: one)
        StubProtocol.replies["/api/schedules/sch-1"] = .init(status: 200, body: #"{"ok":true}"#)
        let s = store()
        await s.refreshSchedules()
        XCTAssertEqual(s.schedules.count, 1)
        StubProtocol.replies["/api/schedules"] = .init(status: 200, body: #"{"schedules":[]}"#)
        let err = await s.cancelSchedule("sch-1")
        XCTAssertNil(err)
        XCTAssertEqual(StubProtocol.seen.first { $0.url?.path == "/api/schedules/sch-1" }?.httpMethod, "DELETE")
        XCTAssertTrue(s.schedules.isEmpty)
    }

    func testOlderHubWithoutSchedulesKeepsAnEmptyList() async {
        StubProtocol.reset()
        let s = store()
        await s.refreshSchedules()
        XCTAssertTrue(s.schedules.isEmpty)
        XCTAssertNil(s.lastError, "no error shown for a 404")
    }
}
