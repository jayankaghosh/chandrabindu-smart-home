import XCTest
@testable import Chandrabindu

final class ModelTests: XCTestCase {
    private func decode<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(T.self, from: Data(json.utf8))
    }

    func testConditionWithoutTypeIsDevice() throws {
        let c = try decode(AutomationCondition.self, #"{"deviceId":"d","code":"switch_1","value":true}"#)
        XCTAssertEqual(c, .device(DeviceCondition(deviceId: "d", code: "switch_1", value: .bool(true))))
    }

    func testRoundTripAutomation() throws {
        let a = Automation(id: "a1", name: "Evening", enabled: true, match: "any",
                           conditions: [.time("07:30"), .sun(event: "sunset", offsetMin: -15),
                                        .device(DeviceCondition(deviceId: "d", code: "c", value: .string("50")))],
                           actions: [.routine("r1"), .device(deviceId: "d", code: "switch_1", value: .bool(false))])
        let data = try JSONEncoder().encode(a)
        XCTAssertEqual(try JSONDecoder().decode(Automation.self, from: data), a)
        let raw = String(decoding: data, as: UTF8.self)
        XCTAssertTrue(raw.contains(#""type":"routine""#))
        XCTAssertTrue(raw.contains(#""routineId":"r1""#))
    }

    func testShortcutConditionsDecode() throws {
        let s = try decode(Shortcut.self, #"""
        {"id":"s","name":"Bed","match":"all","apiEnabled":true,"actions":[],
         "conditions":[{"type":"group","scope":"house","kind":"lights","state":"allOff"},
                       {"type":"window","from":{"kind":"time","time":"22:00"},"to":{"kind":"sun","event":"sunrise","offsetMin":10}}]}
        """#)
        XCTAssertEqual(s.conditions[0], .group(scope: "house", kind: "lights", state: "allOff"))
        XCTAssertEqual(s.conditions[1], .window(from: .time("22:00"), to: .sun(event: "sunrise", offsetMin: 10)))
    }

    func testMetadataOptionalFields() throws {
        let old = try decode(Metadata.self, #"{"name":"Chandrabindu Smart Home"}"#)
        XCTAssertNil(old.hubId)
        let new = try decode(Metadata.self, #"{"name":"X","hubId":"h1","onboarded":false}"#)
        XCTAssertEqual(new.hubId, "h1")
        XCTAssertEqual(new.onboarded, false)
    }
}
