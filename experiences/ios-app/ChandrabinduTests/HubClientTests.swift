import XCTest
@testable import Chandrabindu

final class HubClientTests: XCTestCase {
    private var client: HubClient!

    override func setUp() {
        StubProtocol.reset()
        client = HubClient(base: "http://hub.test", configuration: StubProtocol.configuration)
    }

    func testProbeHub() async {
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Chandrabindu Smart Home","hubId":"h1","onboarded":true}"#)
        guard case .hub(let meta) = await client.probe() else { return XCTFail("expected hub") }
        XCTAssertEqual(meta.hubId, "h1")
    }

    private var hubURL: URL { URL(string: "http://hub.test")! }
    private func clearCookies() { HTTPCookieStorage.shared.cookies(for: hubURL)?.forEach(HTTPCookieStorage.shared.deleteCookie) }

    func testSessionCookieIsNeverKept() async throws {
        clearCookies()
        // As login, onboarding or a password change would leave it.
        HTTPCookieStorage.shared.setCookie(HTTPCookie(properties: [.name: "shc_session", .value: "secret", .domain: "hub.test", .path: "/"])!)
        HTTPCookieStorage.shared.setCookie(HTTPCookie(properties: [.name: "shc_unlocks", .value: "u", .domain: "hub.test", .path: "/"])!)
        StubProtocol.replies["/api/auth/login"] = .init(status: 200, body: #"{"token":"t","username":"u","role":"admin"}"#)
        try await client.send("/api/auth/login", body: [:])
        let names = HTTPCookieStorage.shared.cookies(for: hubURL)?.map(\.name) ?? []
        XCTAssertFalse(names.contains("shc_session"))
        XCTAssertTrue(names.contains("shc_unlocks"), "room unlocks must survive")
        clearCookies()
    }

    func testProbeCarriesNoCookies() {
        XCTAssertNil(client.probeConfiguration.httpCookieStorage)
        XCTAssertFalse(client.probeConfiguration.httpShouldSetCookies)
    }

    func testProbeNotHub() async {
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Other"}"#)
        guard case .notHub = await client.probe() else { return XCTFail("expected notHub") }
    }

    func testProbeUnreachable() async {
        StubProtocol.failAll = true
        guard case .unreachable = await client.probe() else { return XCTFail("expected unreachable") }
    }

    func testProbeNeverSendsToken() async {
        client.token = "secret"
        StubProtocol.replies["/api/metadata"] = .init(status: 200, body: #"{"name":"Other"}"#)
        _ = await client.probe()
        XCTAssertNil(StubProtocol.seen.last?.value(forHTTPHeaderField: "Authorization"))
    }

    func testUnauthorizedMaps401() async {
        StubProtocol.replies["/api/rooms"] = .init(status: 401, body: #"{"error":"Unauthorized"}"#)
        do { let _: RoomsResponse = try await client.get("/api/rooms"); XCTFail("expected throw") }
        catch { XCTAssertEqual(error as? HubError, .unauthorized) }
    }

    func testServerErrorCarriesMessage() async {
        StubProtocol.replies["/api/devices/d/commands"] = .init(status: 403, body: #"{"error":"Protected control"}"#)
        do { try await client.send("/api/devices/d/commands", body: ["code": "x", "value": true]); XCTFail("expected throw") }
        catch { XCTAssertEqual(error.localizedDescription, "Protected control") }
    }

    func testTransportErrorIsUnreachable() async {
        StubProtocol.failAll = true
        do { try await client.send("/api/master"); XCTFail("expected throw") }
        catch { XCTAssertEqual(error as? HubError, .unreachable) }
    }
}
