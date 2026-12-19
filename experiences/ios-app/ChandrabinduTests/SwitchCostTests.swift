import XCTest
@testable import Chandrabindu

@MainActor
final class SwitchCostTests: XCTestCase {
    func testDecodesTheSwitchCostReport() throws {
        let json = #"{"from":1,"to":2,"rate":6.7,"rooms":[{"id":"r1","name":"Hall","kwh":0.4,"cost":2.68,"switches":[{"deviceId":"d1","deviceName":"Panel","code":"switch_1","name":"Light","onMs":3600000,"watts":40,"kwh":0.04,"cost":0.27,"learning":false,"averaged":false},{"deviceId":"d1","deviceName":"Panel","code":"switch_2","name":"Lamp","onMs":60000,"watts":null,"kwh":0,"cost":0,"learning":true,"averaged":false}]}],"switchesKwh":0.4,"switchesCost":2.68,"other":{"kwh":1.2,"cost":8.04}}"#
        let r = try JSONDecoder().decode(SwitchCostReport.self, from: Data(json.utf8))
        XCTAssertEqual(r.rooms.first?.switches.count, 2)
        XCTAssertNil(r.rooms.first?.switches[1].watts)
        XCTAssertEqual(r.other?.kwh, 1.2)
        let noMains = try JSONDecoder().decode(SwitchCostReport.self, from: Data(#"{"rate":6,"rooms":[],"switchesKwh":0,"switchesCost":0,"other":null}"#.utf8))
        XCTAssertNil(noMains.other)
    }

    func testDecodesWattageEstimates() throws {
        let json = #"{"estimates":{"d1::switch_1":{"watts":40,"source":"learned","count":7},"d1::fan::50":{"watts":null,"source":"learning","count":0}}}"#
        let r = try JSONDecoder().decode(WattageResponse.self, from: Data(json.utf8))
        XCTAssertEqual(r.estimates["d1::switch_1"]?.watts, 40)
        XCTAssertNil(r.estimates["d1::fan::50"]?.watts)
    }

    private func est(_ w: Double?) -> WattEstimate { WattEstimate(watts: w, source: "learned", count: 5) }

    func testUsingNowCountsOnSwitchesAndFanSpeeds() {
        let e: [String: WattEstimate] = [
            "d1::switch_1": est(40), "d1::fan::25": est(20), "d1::fan::75": est(60), "m::switch_1": est(999),
        ]
        let values: [String: [String: JSONValue]] = [
            "d1": ["switch_1": .bool(true), "switch_2": .bool(true), "fan": .string("50"), "child_lock": .bool(true), "mode": .string("eco")],
            "d2": ["switch_1": .bool(false), "fan": .string("0")],
            "m": ["switch_1": .bool(true)],
        ]
        let u = SwitchCost.usingNow(values, e, mainsId: "m", mainsW: 300)
        // 40 for the light, the fan's unknown speed uses its average (20 + 60) / 2 = 40.
        XCTAssertEqual(u.watts, 80)
        XCTAssertEqual(u.unknown, 1, "switch_2 has no wattage; the lock, the mode and the mains plug don't count")
        XCTAssertEqual(u.other, 220)
        XCTAssertNil(SwitchCost.usingNow(values, e, mainsId: "m", mainsW: nil).other)
        XCTAssertEqual(SwitchCost.usingNow(values, e, mainsId: "m", mainsW: 10).other, 0, "never below zero")
    }

    func testEditKeysAndFormatting() {
        let d = UiDevice(id: "d1", name: "P", functions: [
            DeviceFunction(code: "switch_1", name: "L", type: "Boolean"),
            DeviceFunction(code: "child_lock", name: "Lock", type: "Boolean"),
            DeviceFunction(code: "fan", name: "Fan", type: "Enum", range: ["0", "50", "100"]),
            DeviceFunction(code: "bright", name: "Dim", type: "Integer"),
        ])
        XCTAssertEqual(SwitchCost.editKeys(d), ["switch_1", "fan::50", "fan::100"])
        XCTAssertEqual(SwitchCost.duration(45 * 60_000), "45m")
        XCTAssertEqual(SwitchCost.duration(125 * 60_000), "2h 5m")
        XCTAssertEqual(SwitchCost.rupees(2.684), "₹2.68")
        XCTAssertEqual(SwitchCost.rupees(1234.4), "₹1,234")
    }

    func testSaveWattagesSendsLevelAndNullForBlank() async {
        StubProtocol.reset()
        StubProtocol.replies["/api/wattage"] = .init(status: 200, body: #"{"ok":true,"estimates":{}}"#)
        let s = HomeStore(live: false)
        s.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                 session: StoredSession(token: "t", username: "admin", role: "admin"), onLost: {}, onUnauthorized: {})
        let err = await s.saveWattages("d1", ["fan::50": "35", "switch_1": " "])
        XCTAssertNil(err)
        let bodies = StubProtocol.seen.filter { $0.url?.path == "/api/wattage" }.map { StubProtocol.body($0) }
        XCTAssertEqual(bodies.count, 2)
        XCTAssertEqual(bodies[0]["code"] as? String, "fan")
        XCTAssertEqual(bodies[0]["level"] as? String, "50")
        XCTAssertEqual(bodies[0]["watts"] as? Double, 35)
        XCTAssertEqual(bodies[1]["code"] as? String, "switch_1")
        XCTAssertNil(bodies[1]["level"])
        XCTAssertTrue(bodies[1]["watts"] is NSNull, "blank clears the manual figure")
        XCTAssertEqual(StubProtocol.seen.last?.httpMethod, "PUT")
    }
}
