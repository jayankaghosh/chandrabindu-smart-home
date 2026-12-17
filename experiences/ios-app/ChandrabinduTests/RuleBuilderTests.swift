import XCTest
@testable import Chandrabindu

/// The builder must write what SleekAutomationBuilder.tsx writes, so the hub,
/// gateway and web read iOS-made rules the same way.
@MainActor
final class RuleBuilderTests: XCTestCase {
    private func json(_ s: String) -> NSDictionary { try! JSONSerialization.jsonObject(with: Data(s.utf8)) as! NSDictionary }

    func testRoundTripThroughBuilderModel() {
        var auto = RuleBuilder.Model(mode: .automation)
        auto.name = " Evening lights "
        auto.match = "any"
        auto.conditions = [.time("18:30"), .sun(event: "sunset", offsetMin: -15),
                           .device(DeviceCondition(deviceId: "d1", code: "switch_1", value: .bool(true)))]
        auto.actions = [.device(deviceId: "d2", code: "fan", value: .string("50")), .routine("rt1")]
        XCTAssertEqual(auto.body as NSDictionary, json(#"""
        {"name":"Evening lights","match":"any",
         "conditions":[{"type":"time","time":"18:30"},{"type":"sun","event":"sunset","offsetMin":-15},
                       {"type":"device","deviceId":"d1","code":"switch_1","value":true}],
         "actions":[{"type":"device","deviceId":"d2","code":"fan","value":"50"},{"type":"routine","routineId":"rt1"}]}
        """#))

        var short = RuleBuilder.Model(mode: .shortcut)
        short.name = "Welcome home"
        short.apiEnabled = true
        short.conditions = [.group(scope: "house", kind: "lights", state: "allOff"),
                            .window(from: .sun(event: "sunset", offsetMin: 0), to: .time("23:00"))]
        short.actions = [.device(deviceId: "d1", code: "bright", value: .number(500))]
        XCTAssertEqual(short.body as NSDictionary, json(#"""
        {"name":"Welcome home","match":"all","apiEnabled":true,
         "conditions":[{"type":"group","scope":"house","kind":"lights","state":"allOff"},
                       {"type":"window","from":{"kind":"sun","event":"sunset","offsetMin":0},"to":{"kind":"time","time":"23:00"}}],
         "actions":[{"type":"device","deviceId":"d1","code":"bright","value":500}]}
        """#))
    }

    func testModelSeedsFromExisting() {
        let a = Automation(id: "a1", name: "Night", enabled: true, match: "any", conditions: [.time("22:00")], actions: [.routine("r")])
        let edit = RuleBuilder.Model(automation: a, duplicate: false)
        XCTAssertEqual(edit.name, "Night"); XCTAssertEqual(edit.match, "any"); XCTAssertEqual(edit.editingId, "a1")
        let copy = RuleBuilder.Model(automation: a, duplicate: true)
        XCTAssertEqual(copy.name, "Copy of Night"); XCTAssertNil(copy.editingId)
        let s = Shortcut(id: "s1", name: "Go", match: "all", conditions: [], actions: [], apiEnabled: true)
        XCTAssertTrue(RuleBuilder.Model(shortcut: s, duplicate: false).apiEnabled)
    }

    func testValidation() {
        var m = RuleBuilder.Model(mode: .automation)
        XCTAssertEqual(m.problem, "Give the automation a name")
        m.name = "A"
        XCTAssertEqual(m.problem, "Add at least one IF condition")
        m.conditions = [.time("07:00")]
        XCTAssertEqual(m.problem, "Add at least one THEN action")
        m.actions = [.routine("r")]
        XCTAssertNil(m.problem)
        var s = RuleBuilder.Model(mode: .shortcut)
        s.name = "S"; s.actions = [.routine("r")]
        XCTAssertNil(s.problem)   // shortcuts may have no conditions
    }

    func testEditInPlaceKeepsPosition() {
        var m = RuleBuilder.Model(mode: .automation)
        m.conditions = [.time("07:00"), .time("08:00"), .time("09:00")]
        m.put(.time("08:30"), at: 1)
        XCTAssertEqual(m.conditions, [.time("07:00"), .time("08:30"), .time("09:00")])
        m.put(.time("10:00"), at: nil)
        XCTAssertEqual(m.conditions.count, 4)
    }
}
