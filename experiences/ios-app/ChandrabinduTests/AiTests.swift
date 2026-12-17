import XCTest
@testable import Chandrabindu

@MainActor
final class AiTests: XCTestCase {
    private func makeHome(admin: Bool = true) async -> HomeStore {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[],"aiAvailable":true,"superProtected":{"configured":true}}"#)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        let home = HomeStore(live: false)
        home.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                    session: StoredSession(token: "t", username: admin ? "admin" : "kid", role: admin ? "admin" : "user"),
                    onLost: {}, onUnauthorized: {})
        await home.refresh()
        return home
    }

    private let report = #"""
    {"key":"7d_2026-12-17","days":7,"date":"2026-12-17","model":"m","logLines":40,"text":"",
     "report":{"headline":"Quiet week","sections":[{"title":"Rooms","bullets":["Kitchen busiest"]}],
       "recommendedRoutines":[{"name":"Night","actions":[{"deviceId":"d1","code":"switch_1","value":false,"deviceName":"Hall","controlName":"Light","valueLabel":"Off"}]}]}}
    """#

    func testInsightsOpensNewestAndSwitchesToTodaysMatch() async {
        let home = await makeHome()
        StubProtocol.replies["/api/insights"] = .init(status: 200, body: #"""
        {"hasKey":true,"available":true,"today":"2026-12-17","analyses":[
          {"key":"7d_2026-12-17","days":7,"date":"2026-12-17","model":"m","logLines":40},
          {"key":"30d_2026-12-10","days":30,"date":"2026-12-10","model":"m","logLines":90}]}
        """#)
        StubProtocol.replies["/api/insights/7d_2026-12-17"] = .init(status: 200, body: report)
        let m = InsightsModel(home: home)
        await m.load()
        XCTAssertEqual(m.current?.report?.headline, "Quiet week")
        XCTAssertEqual(m.current?.report?.sections.first?.icon, "info")
        XCTAssertEqual(m.days, 7)
        XCTAssertTrue(m.freshForSelected)
        await m.select(days: 30)
        XCTAssertNil(m.current, "a stale 30-day report is not opened for today")
        XCTAssertFalse(m.freshForSelected)
    }

    func testAnalyzePostsDaysAndCreateRoutineSendsActions() async {
        let home = await makeHome()
        StubProtocol.replies["/api/insights"] = .init(status: 200, body: report)
        StubProtocol.replies["/api/routines"] = .init(status: 200, body: #"{"routine":{"id":"r1"}}"#)
        let m = InsightsModel(home: home)
        m.days = 3
        await m.analyze()
        let post = StubProtocol.seen.last { $0.url?.path == "/api/insights" && $0.httpMethod == "POST" }
        XCTAssertEqual(StubProtocol.body(post)["days"] as? Int, 3)
        guard let r = m.current?.report?.recommended.first else { return XCTFail("no routine") }
        let err = await m.createRoutine(r)
        XCTAssertNil(err)
        let body = StubProtocol.body(StubProtocol.seen.last { $0.url?.path == "/api/routines" && $0.httpMethod == "POST" })
        XCTAssertEqual(body["name"] as? String, "Night")
        let action = (body["actions"] as? [[String: Any]])?.first
        XCTAssertEqual(action?["value"] as? Bool, false)
    }

    func testAssistantSendsHistoryAndAsksBeforeRunning() async {
        let home = await makeHome()
        StubProtocol.replies["/api/ai/chat"] = .init(status: 200, body: #"""
        {"reply":"Turning off the hall light.","actions":[{"deviceId":"d1","code":"switch_1","value":false,"deviceName":"Hall","roomName":"Hall","controlName":"Light","valueLabel":"Off","locked":false}],
         "routines":[{"routineId":"r1","name":"Night","actionCount":2}]}
        """#)
        let a = AssistantModel(home: home)
        await a.send("  turn off the hall  ")
        XCTAssertEqual(a.messages.map(\.role), ["user", "assistant"])
        XCTAssertEqual(a.messages[0].content, "turn off the hall")
        XCTAssertEqual(a.pending?.actions.count, 1)
        XCTAssertEqual(a.pending?.routines.first?.name, "Night")
        XCTAssertNil(StubProtocol.seen.first { $0.url?.path == "/api/ai/execute" }, "nothing runs before the confirm")

        StubProtocol.replies["/api/ai/execute"] = .init(status: 200, body: #"{"ok":1,"failed":0,"ignoredLocked":0}"#)
        StubProtocol.replies["/api/routines/r1/run"] = .init(status: 200, body: #"{"ok":1,"failed":1,"ignoredLocked":0}"#)
        await a.runConfirmed()
        XCTAssertNil(a.pending)
        XCTAssertEqual(a.messages.last?.content, "✓ 2 done · 1 failed.")
        let exec = StubProtocol.body(StubProtocol.seen.last { $0.url?.path == "/api/ai/execute" })
        XCTAssertEqual((exec["actions"] as? [[String: Any]])?.first?["code"] as? String, "switch_1")

        await a.send("and the kitchen?")
        let msgs = StubProtocol.body(StubProtocol.seen.last { $0.url?.path == "/api/ai/chat" })["messages"] as? [[String: String]]
        XCTAssertEqual(msgs?.count, 4, "the whole conversation, run note included, goes to the hub")
    }

    func testAssistantShowsHubError() async {
        let home = await makeHome()
        StubProtocol.replies["/api/ai/chat"] = .init(status: 502, body: #"{"error":"Model is busy"}"#)
        let a = AssistantModel(home: home)
        await a.send("hi")
        XCTAssertEqual(a.error, "Model is busy")
        XCTAssertEqual(a.messages.count, 1)
    }
}
