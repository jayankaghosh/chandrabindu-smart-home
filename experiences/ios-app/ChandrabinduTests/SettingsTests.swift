import XCTest
@testable import Chandrabindu

final class SettingsTests: XCTestCase {
    override func setUp() { StubProtocol.reset() }

    func testPasswordChangeReadsReissuedSessionCookie() async throws {
        let client = HubClient(base: "http://hub.test", configuration: StubProtocol.configuration)
        client.token = "old"
        StubProtocol.replies["/api/auth/password"] = .init(status: 200, body: #"{"ok":true}"#,
            headers: ["Set-Cookie": "shc_session=new.jwt.sig; Path=/; HttpOnly; SameSite=Lax"])
        let token = try await client.changePassword(current: "abcd", new: "efgh")
        XCTAssertEqual(token, "new.jwt.sig")
        let body = StubProtocol.lastBody("/api/auth/password")
        XCTAssertEqual(body["currentPassword"] as? String, "abcd")
        XCTAssertEqual(body["newPassword"] as? String, "efgh")
    }

    func testPasswordChangeSurfacesHubMessage() async {
        let client = HubClient(base: "http://hub.test", configuration: StubProtocol.configuration)
        StubProtocol.replies["/api/auth/password"] = .init(status: 400, body: #"{"error":"Current password is incorrect"}"#)
        do { _ = try await client.changePassword(current: "x", new: "yyyy"); XCTFail("expected error") }
        catch { XCTAssertEqual(error.localizedDescription, "Current password is incorrect") }
    }

    func testEverySettingsPageIsInAShownSection() {
        XCTAssertEqual(SettingsGroup.visible(isAdmin: true).flatMap(\.panels).count, SettingsPanel.allCases.count)
        XCTAssertFalse(SettingsGroup.allCases.contains { $0.panels.isEmpty })
        XCTAssertEqual(SettingsGroup.visible(isAdmin: false), [.device, .account])
        XCTAssertTrue(SettingsGroup.account.panels.contains(.linkDevice))
    }

    func testPasswordProblem() {
        XCTAssertEqual(SettingsLogic.passwordProblem(new: "abcd", confirm: "abce"), "New passwords don't match")
        XCTAssertNil(SettingsLogic.passwordProblem(new: "abcd", confirm: "abcd"))
    }

    func testOnlyASignInQrGivesARequest() {
        let id = String(repeating: "Ab3_-", count: 4) + "xy"
        XCTAssertEqual(LinkQr.id(in: "http://192.168.68.68/link/\(id)"), id)
        XCTAssertEqual(LinkQr.id(in: "chandrabindu://link/\(id)"), id)
        XCTAssertNil(LinkQr.id(in: "http://192.168.68.68/link/\(id)/more"))
        XCTAssertNil(LinkQr.id(in: "http://192.168.68.68/rooms"))
        XCTAssertNil(LinkQr.id(in: "WIFI:S:home;T:WPA;P:secret;;"))
    }

    func testPairingCountdown() {
        let now = Date(timeIntervalSince1970: 1000)
        XCTAssertEqual(SettingsLogic.remaining(expiresAt: 1_000_000 + 299_400, now: now), 300)
        XCTAssertEqual(SettingsLogic.remaining(expiresAt: 999_000, now: now), 0)
        XCTAssertEqual(SettingsLogic.mmss(300), "5:00")
        XCTAssertEqual(SettingsLogic.mmss(65), "1:05")
    }

    func testGoodnightRowsKeepRoomsWithDevicesInSavedOrder() {
        let fn = DeviceFunction(code: "switch_1", name: "Light", type: "Boolean")
        let a = Room(id: "a", name: "A", devices: [UiDevice(id: "d1", name: "P", functions: [fn])])
        let b = Room(id: "b", name: "B", devices: [UiDevice(id: "d2", name: "P", functions: [fn])])
        let empty = Room(id: "e", name: "Empty", devices: [])
        let c = Room(id: "c", name: "C", devices: [UiDevice(id: "d3", name: "P", functions: [fn])])
        XCTAssertEqual(SettingsLogic.goodnightRows(rooms: [a, empty, b, c], order: ["b", "a"]).map(\.id), ["b", "a", "c"])
    }

    func testLocationBody() {
        XCTAssertEqual(SettingsLogic.locationBody(lat: " ", lng: "") as? [String: Bool], ["clear": true])
        let body = SettingsLogic.locationBody(lat: "12.97", lng: "77.59")
        XCTAssertEqual(body?["lat"] as? Double, 12.97)
        XCTAssertEqual(body?["lng"] as? Double, 77.59)
        XCTAssertNil(SettingsLogic.locationBody(lat: "12.9", lng: "east"))
        XCTAssertNil(SettingsLogic.locationBody(lat: "95", lng: "10"))
    }

    func testLifelineCurrentLabel() {
        let opts = [HomeStore.LifelineOption(deviceId: "d1", code: "switch_1", label: "Hall · Panel · Modem")]
        XCTAssertEqual(SettingsLogic.lifelineLabel(.init(configured: false, value: nil), options: opts), "Not set yet")
        XCTAssertEqual(SettingsLogic.lifelineLabel(.init(configured: true, value: .init(none: true)), options: opts), "Main switch is not a smart switch")
        XCTAssertEqual(SettingsLogic.lifelineLabel(.init(configured: true, value: .init(deviceId: "d1", code: "switch_1")), options: opts), "Hall · Panel · Modem")
        XCTAssertEqual(SettingsLogic.lifelineLabel(.init(configured: true, value: .init(deviceId: "zz", code: "switch_1")), options: opts), "A switch that is no longer in the catalog")
    }

    func testAiStatusDecodesOldAndNewHubs() throws {
        let old = try JSONDecoder().decode(AiStatus.self, from: Data(#"{"hasKey":true,"enabled":true,"available":true,"model":"qwen/qwen3-coder:free"}"#.utf8))
        XCTAssertEqual(old.activeProvider, "openrouter")
        XCTAssertTrue(old.isConfigured)
        XCTAssertFalse(old.supportsLocal)
        XCTAssertEqual(old.openrouterModel ?? old.model, "qwen/qwen3-coder:free")
        let new = try JSONDecoder().decode(AiStatus.self, from: Data(#"{"provider":"local","hasKey":false,"configured":true,"enabled":true,"available":true,"model":"qwen3:1.7b","openrouterModel":"x","local":{"baseUrl":"http://127.0.0.1:11434","model":"qwen3:1.7b"}}"#.utf8))
        XCTAssertEqual(new.activeProvider, "local")
        XCTAssertTrue(new.isConfigured)
        XCTAssertTrue(new.supportsLocal)
        XCTAssertEqual(new.local?.model, "qwen3:1.7b")
    }

    func testManualDeviceMessageEndsWithOneStop() {
        XCTAssertEqual(ManualDeviceView.sentence("Is it on the same Wi-Fi?"), "Is it on the same Wi-Fi?")
        XCTAssertEqual(ManualDeviceView.sentence("timed out"), "timed out.")
    }
}
