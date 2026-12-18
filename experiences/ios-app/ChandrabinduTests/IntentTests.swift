import XCTest
@testable import Chandrabindu

final class IntentTests: XCTestCase {
    private var servers: ServerStore!
    private let address = "http://hub.test"

    override func setUp() {
        StubProtocol.reset()
        let suite = "test.\(UUID().uuidString)"
        servers = ServerStore(defaults: UserDefaults(suiteName: suite)!, keychainService: suite)
    }

    private func meta(_ id: String) {
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"\#(id)","onboarded":true}"#)
    }

    private func signedIn(hubId: String = "h1") {
        servers.remember(address)
        servers.setSession(StoredSession(token: "tok", username: "joy", role: "admin"), for: servers.sessionKey(for: address, hubId: hubId))
    }

    private func message(_ work: () async throws -> Void) async -> String? {
        do { try await work(); return nil } catch { return error.localizedDescription }
    }

    func testNoHubChosenYet() async {
        let m = await message { _ = try await IntentHub.connect(servers: self.servers, configuration: StubProtocol.configuration) }
        XCTAssertEqual(m, "Open Chandrabindu and choose your home hub first.")
    }

    func testUnreachableUsesTheMovedCopy() async {
        signedIn()
        StubProtocol.failAll = true
        let m = await message { _ = try await IntentHub.connect(servers: self.servers, configuration: StubProtocol.configuration) }
        XCTAssertEqual(m, "Can't reach your home at http://hub.test. Has it moved, or do you have another address?")
    }

    func testDifferentHubNeverGetsTheToken() async {
        signedIn(hubId: "h1")
        meta("someone-else")
        let m = await message { _ = try await IntentHub.connect(servers: self.servers, configuration: StubProtocol.configuration) }
        XCTAssertEqual(m, "Open Chandrabindu and sign in first.")
        XCTAssertFalse(StubProtocol.seen.contains { $0.value(forHTTPHeaderField: "Authorization") != nil })
    }

    func testControlsLeaveOutWhatSiriMustNotSwitch() async throws {
        signedIn(); meta("h1")
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: """
        {"rooms":[
          {"id":"k","name":"Kitchen","devices":[{"id":"d1","name":"Panel","functions":[
            {"code":"switch_1","name":"Light","type":"Boolean"},
            {"code":"switch_2","name":"Modem","type":"Boolean","protected":true},
            {"code":"switch_3","name":"Main","type":"Boolean","superProtected":true},
            {"code":"child_lock","name":"Lock","type":"Boolean"},
            {"code":"fan_speed","name":"Fan","type":"Enum","range":["1","2"]}]},
            {"id":"b1","name":"Speaker","bluetooth":true,"functions":[{"code":"switch","name":"Power","type":"Boolean"}]}]},
          {"id":"s","name":"Study","locked":true,"devices":[{"id":"d2","name":"Desk","functions":[{"code":"switch_1","name":"Lamp","type":"Boolean"}]}]}
        ]}
        """)
        let hub = try await IntentHub.connect(servers: servers, configuration: StubProtocol.configuration)
        let controls = try await hub.controls()
        XCTAssertEqual(controls.map(\.id), ["d1:switch_1"])
        XCTAssertEqual(controls.first?.title, "Kitchen Light")
        XCTAssertEqual(StubProtocol.seen.last?.value(forHTTPHeaderField: "Authorization"), "Bearer tok")
    }

    func testControlsNeverOfferTheMainsPlug() async throws {
        signedIn(); meta("h1")
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: """
        {"mains":{"deviceId":"m","code":"switch_1"},"rooms":[
          {"id":"h","name":"Hall","devices":[
            {"id":"d1","name":"Panel","functions":[{"code":"switch_1","name":"Light","type":"Boolean"}]},
            {"id":"m","name":"Mains","plug":true,"mains":true,"functions":[{"code":"switch_1","name":"Socket","type":"Boolean"}]}]}
        ]}
        """)
        let hub = try await IntentHub.connect(servers: servers, configuration: StubProtocol.configuration)
        let ids = try await hub.controls().map(\.id)
        XCTAssertEqual(ids, ["d1:switch_1"])
    }

    func testSpokenNamesCoverTheShortNameAndSplitWords() {
        let c = IntentControl(deviceId: "d", code: "switch_1", name: "MBR striplight", room: "Master bedroom")
        XCTAssertEqual(c.title, "Master bedroom MBR striplight")
        XCTAssertEqual(c.spokenNames, ["MBR striplight", "MBR strip light", "Master bedroom MBR strip light"])
        let plain = IntentControl(deviceId: "d", code: "switch_2", name: "Fan", room: "Kitchen")
        XCTAssertEqual(plain.spokenNames, ["Fan"])
    }

    func testAllOffPostsMasterOff() async throws {
        signedIn(); meta("h1")
        StubProtocol.replies["/api/master"] = .init(status: 200, body: #"{"ok":7,"skippedProtected":1}"#)
        let hub = try await IntentHub.connect(servers: servers, configuration: StubProtocol.configuration)
        let text = try await hub.allOff()
        XCTAssertEqual(StubProtocol.lastBody("/api/master")["on"] as? Bool, false)
        XCTAssertEqual(text, "Turned off 7 switches. 1 protected switch stayed on.")
    }

    func testRunRoutineSummarises() async throws {
        signedIn(); meta("h1")
        StubProtocol.replies["/api/routines/r1/run"] = .init(status: 200, body: #"{"ok":3,"failed":1}"#)
        let hub = try await IntentHub.connect(servers: servers, configuration: StubProtocol.configuration)
        let text = try await hub.runRoutine("r1")
        XCTAssertEqual(text, "Done: 3 worked, 1 failed.")
        StubProtocol.replies["/api/routines/r1/run"] = .init(status: 200, body: #"{"ok":0,"failed":2}"#)
        let none = try await hub.runRoutine("r1")
        XCTAssertEqual(none, "Nothing worked: 2 failed. Check the devices are online.")
    }

    func testAllOffReportsFailures() async throws {
        signedIn(); meta("h1")
        StubProtocol.replies["/api/master"] = .init(status: 200, body: #"{"ok":1,"failed":2}"#)
        let hub = try await IntentHub.connect(servers: servers, configuration: StubProtocol.configuration)
        let text = try await hub.allOff()
        XCTAssertEqual(text, "Turned off 1 switch. 2 didn't answer.")
    }

    func testShortcutWithUnmetConditionsSaysSo() async throws {
        signedIn(); meta("h1")
        StubProtocol.replies["/api/shortcuts/s1/run"] = .init(status: 200, body: #"{"ran":false,"conditionsMet":false}"#)
        let hub = try await IntentHub.connect(servers: servers, configuration: StubProtocol.configuration)
        let text = try await hub.runShortcut("s1")
        XCTAssertEqual(text, "Nothing ran: its conditions aren't met right now.")
    }
}
