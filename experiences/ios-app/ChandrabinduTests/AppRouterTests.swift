import XCTest
@testable import Chandrabindu

private final class FakeProber: HubProbing {
    var answers: [String: Probe] = [:]
    func probe(_ address: String) async -> Probe { answers[address] ?? .unreachable }
}

private func hub(_ id: String?, onboarded: Bool = true) -> Probe {
    .hub(Metadata(name: HubClient.expectedName, hubId: id, onboarded: onboarded))
}

@MainActor
final class AppRouterTests: XCTestCase {
    private var servers: ServerStore!
    private var prober: FakeProber!
    private var router: AppRouter!

    override func setUp() {
        let suite = "test.\(UUID().uuidString)"
        servers = ServerStore(defaults: UserDefaults(suiteName: suite)!, keychainService: suite)
        prober = FakeProber()
        router = AppRouter(servers: servers, prober: prober)
    }

    func testFirstRunGoesToServer() async {
        await router.start()
        XCTAssertEqual(router.phase, .server(.firstRun))
        XCTAssertTrue(servers.history.isEmpty)
    }

    func testFirstRunUsesDefaultAddressWhenItAnswers() async {
        prober.answers["http://192.168.68.68"] = hub("h1")
        await router.start()
        XCTAssertEqual(router.phase, .login)
        XCTAssertEqual(servers.current, "http://192.168.68.68")
    }

    func testConnectAcceptsHttpsAndHostnames() async {
        prober.answers["https://home.example.com:8443/hub"] = hub("h1")
        prober.answers["http://chandrabindu"] = hub("h1")
        let e1 = await router.connect("https://home.example.com:8443/hub/")
        XCTAssertNil(e1)
        let e2 = await router.connect("chandrabindu")
        XCTAssertNil(e2)
        XCTAssertEqual(servers.history, ["http://chandrabindu", "https://home.example.com:8443/hub"])
    }

    func testUnreachableSavedAddressShowsServerWithAddress() async {
        servers.remember("http://a.lan")
        await router.start()
        XCTAssertEqual(router.phase, .server(.unreachable("http://a.lan")))
    }

    func testConnectSuccessRemembersAndGoesToLogin() async {
        prober.answers["http://192.168.68.68"] = hub("h1")
        let error = await router.connect(" 192.168.68.68/ ")
        XCTAssertNil(error)
        XCTAssertEqual(servers.current, "http://192.168.68.68")
        XCTAssertEqual(servers.history, ["http://192.168.68.68"])
        XCTAssertEqual(router.phase, .login)
    }

    func testConnectNotHubIsNotRemembered() async {
        prober.answers["http://other.lan"] = .notHub
        let error = await router.connect("other.lan")
        XCTAssertEqual(error, "That address answered, but it isn't your Chandrabindu hub.")
        XCTAssertTrue(servers.history.isEmpty)
    }

    func testConnectUnreachableIsNotRemembered() async {
        let error = await router.connect("10.0.0.9")
        XCTAssertNotNil(error)
        XCTAssertTrue(servers.history.isEmpty)
    }

    func testConnectRejectsGarbage() async {
        let error = await router.connect("not a url")
        XCTAssertNotNil(error)
    }

    func testNotOnboardedGoesToOnboarding() async {
        prober.answers["http://a.lan"] = hub("h1", onboarded: false)
        _ = await router.connect("a.lan")
        XCTAssertEqual(router.phase, .onboarding)
    }

    func testOnboardingStoresAdminTokenAndWaitsForFinish() async {
        StubProtocol.reset()
        router = AppRouter(servers: servers, prober: prober, configuration: StubProtocol.configuration)
        prober.answers["http://a.lan"] = hub("h1", onboarded: false)
        _ = await router.connect("a.lan")
        StubProtocol.replies["/api/onboarding/password"] = .init(status: 200, body: #"{"ok":true,"token":"tok"}"#)
        let err = await router.onboard(password: "abcd", confirm: "abcd", houseName: " Sharma Residence ")
        XCTAssertNil(err)
        XCTAssertEqual(router.phase, .onboarding)
        XCTAssertEqual(router.client?.token, "tok")
        XCTAssertEqual(StubProtocol.lastBody("/api/onboarding/password")["houseName"] as? String, "Sharma Residence")
        router.finishOnboarding()
        XCTAssertEqual(router.phase, .home)
        XCTAssertEqual(router.session?.isAdmin, true)
    }

    func testEverySignInBeginsWithTheChoiceAndALostHubKeepsThePlace() async {
        await atLogin()
        router.signedIn(StoredSession(token: "t", username: "maya", role: "user"))
        XCTAssertEqual(router.side, .start)
        router.side = .theatre
        prober.answers = [:]
        await router.hubLost()
        XCTAssertTrue(router.homeBehind)
        XCTAssertEqual(router.side, .theatre)
        router.unauthorized()
        XCTAssertEqual(router.side, .start)
    }

    // MARK: Two-factor sign-in

    private func atLogin() async {
        StubProtocol.reset()
        router = AppRouter(servers: servers, prober: prober, configuration: StubProtocol.configuration)
        prober.answers["http://a.lan"] = hub("h1")
        _ = await router.connect("a.lan")
    }

    func testCodeStepThenHome() async {
        await atLogin()
        StubProtocol.replies["/api/auth/login"] = .init(status: 200, body: #"{"username":"maya","twoFactor":"verify","challenge":"c1"}"#)
        let err = await router.login(username: "maya", password: "pw")
        XCTAssertNil(err)
        XCTAssertEqual(router.phase, .login)
        XCTAssertEqual(router.twoFactor?.challenge, "c1")
        XCTAssertNil(router.session, "no session until the code is right")
        StubProtocol.replies["/api/auth/2fa"] = .init(status: 200, body: #"{"ok":true,"username":"maya","role":"user","token":"tok"}"#)
        let err2 = await router.verifyCode(" 123 456 ")
        XCTAssertNil(err2)
        XCTAssertEqual(StubProtocol.lastBody("/api/auth/2fa")["challenge"] as? String, "c1")
        XCTAssertEqual(StubProtocol.lastBody("/api/auth/2fa")["code"] as? String, "123 456")
        XCTAssertEqual(router.phase, .home)
        XCTAssertEqual(router.client?.token, "tok")
        XCTAssertNil(router.twoFactor)
    }

    func testSetupShowsBackupCodesBeforeHome() async {
        await atLogin()
        StubProtocol.replies["/api/auth/login"] = .init(status: 200, body: #"{"username":"maya","twoFactor":"setup","challenge":"c1","secret":"ABCD","otpauthUrl":"otpauth://totp/x","qr":"data:image/png;base64,iVBORw=="}"#)
        _ = await router.login(username: "maya", password: "pw")
        XCTAssertEqual(router.twoFactor?.isSetup, true)
        XCTAssertEqual(router.twoFactor?.qrData, Data(base64Encoded: "iVBORw=="))
        StubProtocol.replies["/api/auth/2fa"] = .init(status: 200, body: #"{"ok":true,"username":"maya","role":"user","token":"tok","backupCodes":["aaaa-bbbb","cccc-dddd"]}"#)
        _ = await router.verifyCode("123456")
        XCTAssertEqual(router.backupCodes, ["aaaa-bbbb", "cccc-dddd"])
        XCTAssertEqual(router.phase, .login, "the codes are shown before the house")
        router.finishTwoFactor()
        XCTAssertEqual(router.phase, .home)
        XCTAssertEqual(router.client?.token, "tok")
        XCTAssertNil(router.backupCodes)
    }

    func testWrongCodeKeepsTheStep() async {
        await atLogin()
        StubProtocol.replies["/api/auth/login"] = .init(status: 200, body: #"{"username":"maya","twoFactor":"verify","challenge":"c1"}"#)
        _ = await router.login(username: "maya", password: "pw")
        StubProtocol.replies["/api/auth/2fa"] = .init(status: 400, body: #"{"error":"That code isn't right, or was already used."}"#)
        let err = await router.verifyCode("000000")
        XCTAssertEqual(err, "That code isn't right, or was already used.")
        XCTAssertNotNil(router.twoFactor)
        XCTAssertNil(router.session)
    }

    func testExpiredStepGoesBackToPassword() async {
        await atLogin()
        StubProtocol.replies["/api/auth/login"] = .init(status: 200, body: #"{"username":"maya","twoFactor":"verify","challenge":"c1"}"#)
        _ = await router.login(username: "maya", password: "pw")
        StubProtocol.replies["/api/auth/2fa"] = .init(status: 401, body: #"{"error":"That took too long. Sign in again.","expired":true}"#)
        let err = await router.verifyCode("123456")
        XCTAssertEqual(err, "That took too long. Sign in again.")
        XCTAssertNil(router.twoFactor)
        XCTAssertEqual(router.notice, "That took too long. Sign in again.", "shown on the password form")
    }

    func testOnboardingChecksPasswordBeforeSending() async {
        StubProtocol.reset()
        router = AppRouter(servers: servers, prober: prober, configuration: StubProtocol.configuration)
        prober.answers["http://a.lan"] = hub("h1", onboarded: false)
        _ = await router.connect("a.lan")
        let short = await router.onboard(password: "abc", confirm: "abc", houseName: "")
        XCTAssertEqual(short, "Password must be at least 4 characters")
        let mismatch = await router.onboard(password: "abcd", confirm: "abce", houseName: "")
        XCTAssertEqual(mismatch, "Passwords don't match")
        XCTAssertTrue(StubProtocol.seen.isEmpty)
    }

    func testSavedSessionGoesHome() async {
        servers.remember("http://a.lan")
        servers.setSession(StoredSession(token: "t", username: "admin", role: "admin"), for: "hub:h1")
        prober.answers["http://a.lan"] = hub("h1")
        await router.start()
        XCTAssertEqual(router.phase, .home)
        XCTAssertEqual(router.client?.token, "t")
    }

    func testHubLostThenProbeOkReturnsHome() async {
        servers.remember("http://a.lan")
        servers.setSession(StoredSession(token: "t", username: "u", role: "user"), for: "hub:h1")
        prober.answers["http://a.lan"] = hub("h1")
        await router.start()
        prober.answers["http://a.lan"] = .unreachable
        await router.hubLost()
        XCTAssertEqual(router.phase, .server(.unreachable("http://a.lan")))
        XCTAssertTrue(router.homeBehind)
        prober.answers["http://a.lan"] = hub("h1")
        await router.start()
        XCTAssertEqual(router.phase, .home)
    }

    func testHubLostOnlyOnce() async {
        servers.remember("http://a.lan")
        servers.setSession(StoredSession(token: "t", username: "u", role: "user"), for: "hub:h1")
        prober.answers["http://a.lan"] = hub("h1")
        await router.start()
        prober.answers["http://a.lan"] = .unreachable
        async let first: Void = router.hubLost()
        async let second: Void = router.hubLost()
        _ = await (first, second)
        XCTAssertEqual(router.phase, .server(.unreachable("http://a.lan")))
    }

    func testSlowRequestWhileHubAnswersKeepsHome() async {
        servers.remember("http://a.lan")
        servers.setSession(StoredSession(token: "t", username: "u", role: "user"), for: "hub:h1")
        prober.answers["http://a.lan"] = hub("h1")
        await router.start()
        await router.hubLost()
        XCTAssertEqual(router.phase, .home)
        XCTAssertFalse(router.homeBehind)
    }

    func testAnotherHubAtTheAddressCountsAsLost() async {
        servers.remember("http://a.lan")
        servers.setSession(StoredSession(token: "t", username: "u", role: "user"), for: "hub:h1")
        prober.answers["http://a.lan"] = hub("h1")
        await router.start()
        prober.answers["http://a.lan"] = hub("h2")
        await router.hubLost()
        XCTAssertEqual(router.phase, .server(.unreachable("http://a.lan")))
    }

    func testUnauthorizedGoesToLoginKeepsHistory() async {
        servers.remember("http://a.lan")
        servers.setSession(StoredSession(token: "t", username: "u", role: "user"), for: "hub:h1")
        prober.answers["http://a.lan"] = hub("h1")
        await router.start()
        router.unauthorized()
        XCTAssertEqual(router.phase, .login)
        XCTAssertNil(servers.session(for: "hub:h1"))
        XCTAssertEqual(servers.history, ["http://a.lan"])
        XCTAssertNotNil(router.notice)
    }

    func testSameHubNewAddressKeepsToken() async {
        servers.setSession(StoredSession(token: "t1", username: "u", role: "user"), for: "hub:h1")
        prober.answers["http://b.lan"] = hub("h1")
        _ = await router.connect("b.lan")
        XCTAssertEqual(router.phase, .home)
        XCTAssertEqual(router.client?.token, "t1")
    }

    func testNewHubIdNeverGetsOldToken() async {
        servers.setSession(StoredSession(token: "t1", username: "u", role: "user"), for: "hub:h1")
        prober.answers["http://b.lan"] = hub("h2")
        _ = await router.connect("b.lan")
        XCTAssertEqual(router.phase, .login)
        XCTAssertNil(router.client?.token)
    }
}
