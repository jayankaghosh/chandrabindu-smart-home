import XCTest
@testable import Chandrabindu

final class RuleTextTests: XCTestCase {
    private let rooms = [Room(id: "r1", name: "Kitchen", devices: [
        UiDevice(id: "d1", name: "Panel", functions: [
            DeviceFunction(code: "switch_1", name: "Light", type: "Boolean"),
            DeviceFunction(code: "fan", name: "Fan", type: "Enum", range: ["0", "1", "2"])])])]
    private var text: RuleText { RuleText(rooms: rooms, routines: [EnrichedRoutine(id: "rt", name: "Movie night", actions: [])]) }

    func testDescribeTime() {
        XCTAssertEqual(text.describe(AutomationCondition.time("07:30")), "At 07:30")
    }

    func testDescribeSunOffset() {
        XCTAssertEqual(text.describe(AutomationCondition.sun(event: "sunset", offsetMin: -15)), "At Sunset −15m")
        XCTAssertEqual(text.describe(AutomationCondition.sun(event: "sunrise", offsetMin: 10)), "At Sunrise +10m")
        XCTAssertEqual(text.describe(AutomationCondition.sun(event: "sunrise", offsetMin: nil)), "At Sunrise")
    }

    func testDescribeGroup() {
        XCTAssertEqual(text.describe(ShortcutCondition.group(scope: "house", kind: "lights", state: "allOff")), "All lights in the house off")
        XCTAssertEqual(text.describe(ShortcutCondition.group(scope: "r1", kind: "switches", state: "anyOn")), "Any switch in Kitchen on")
    }

    func testDescribeWindow() {
        XCTAssertEqual(text.describe(ShortcutCondition.window(from: .time("22:00"), to: .sun(event: "sunrise", offsetMin: 0))), "Between 22:00 and Sunrise")
    }

    func testDescribeDeviceConditionAndActions() {
        XCTAssertEqual(text.describe(AutomationCondition.device(DeviceCondition(deviceId: "d1", code: "switch_1", value: .bool(true)))), "Light is On")
        XCTAssertEqual(text.describe(AutomationAction.device(deviceId: "d1", code: "switch_1", value: .bool(false))), "Light → Off")
        XCTAssertEqual(text.describe(AutomationAction.routine("rt")), "Run Movie night")
        XCTAssertEqual(text.describe(AutomationAction.device(deviceId: "gone", code: "x", value: .bool(true))), "A missing switch → true")
    }
}

@MainActor
final class RulesStoreTests: XCTestCase {
    private func makeStore() async -> (HomeStore, RulesStore) {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[],"superProtected":{"configured":true}}"#)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        let home = HomeStore(live: false)
        home.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                    session: StoredSession(token: "t", username: "admin", role: "admin"), onLost: {}, onUnauthorized: {})
        await home.refresh()
        return (home, RulesStore(home: home))
    }

    func testRunRoutineSummary() async {
        let (_, rules) = await makeStore()
        StubProtocol.replies["/api/routines/rt/run"] = .init(status: 200, body: #"{"ok":3,"failed":1,"ignoredLocked":2}"#)
        let text = await rules.runRoutine("rt")
        XCTAssertEqual(text, "3 done · 1 failed · 2 locked")
    }

    func testRunShortcutNotMet() async {
        let (_, rules) = await makeStore()
        StubProtocol.replies["/api/shortcuts/s1/run"] = .init(status: 200, body: #"{"ran":false,"conditionsMet":false,"message":"no","conditions":[{"label":"Light is On","met":false}]}"#)
        let r = await rules.runShortcut("s1")
        XCTAssertEqual(r.text, "Conditions not met")
        XCTAssertFalse(r.ok)
        XCTAssertEqual(r.conditions.first?.label, "Light is On")
    }

    func testRunShortcutRan() async {
        let (_, rules) = await makeStore()
        StubProtocol.replies["/api/shortcuts/s1/run"] = .init(status: 200, body: #"{"ran":true,"message":"Done 2"}"#)
        let r = await rules.runShortcut("s1")
        XCTAssertEqual(r.text, "Done 2")
        XCTAssertTrue(r.ok)
    }

    func testToggleAutomationPutsEnabledAndReloads() async {
        let (_, rules) = await makeStore()
        StubProtocol.replies["/api/automations"] = .init(status: 200, body: #"{"automations":[{"id":"a1","name":"Night","enabled":true,"conditions":[],"actions":[]}]}"#)
        await rules.load()
        StubProtocol.replies["/api/automations/a1"] = .init(status: 200, body: #"{"ok":true}"#)
        StubProtocol.replies["/api/automations"] = .init(status: 200, body: #"{"automations":[{"id":"a1","name":"Night","enabled":false,"conditions":[],"actions":[]}]}"#)
        await rules.setAutomationEnabled("a1", false)
        XCTAssertEqual(StubProtocol.lastBody("/api/automations/a1")["enabled"] as? Bool, false)
        XCTAssertEqual(rules.automations.first?.enabled, false)
    }

    func testShortcutRunURL() async {
        let (_, rules) = await makeStore()
        rules.shortcutToken = "a b"
        XCTAssertEqual(rules.runURL(shortcutId: "s1", address: "http://192.168.68.68"),
                       "http://192.168.68.68/api/shortcuts/s1/run?shortcut_token=a%20b")
    }
}
