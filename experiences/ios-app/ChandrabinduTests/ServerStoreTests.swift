import XCTest
@testable import Chandrabindu

final class ServerStoreTests: XCTestCase {
    private var store: ServerStore!

    override func setUp() {
        let suite = "test.\(UUID().uuidString)"
        store = ServerStore(defaults: UserDefaults(suiteName: suite)!, keychainService: "test.\(suite)")
    }

    func testNormalize() {
        XCTAssertEqual(ServerStore.normalize(" HTTP://hub.local:3000/ "), "http://hub.local:3000")
        XCTAssertEqual(ServerStore.normalize("192.168.68.68/"), "http://192.168.68.68")
        XCTAssertEqual(ServerStore.normalize("https://home.example.com"), "https://home.example.com")
        XCTAssertEqual(ServerStore.normalize("chandrabindu:3000"), "http://chandrabindu:3000")
        XCTAssertEqual(ServerStore.normalize("https://home.example.com/hub/"), "https://home.example.com/hub")
        XCTAssertNil(ServerStore.normalize("not a url"))
        XCTAssertNil(ServerStore.normalize("ftp://x.lan"))
        XCTAssertNil(ServerStore.normalize(""))
    }

    func testRememberDedupesNewestFirst() {
        store.remember("http://a"); store.remember("http://b"); store.remember("http://a")
        XCTAssertEqual(store.history, ["http://a", "http://b"])
        XCTAssertEqual(store.current, "http://a")
    }

    func testForgetRemovesFromHistory() {
        store.remember("http://a"); store.remember("http://b")
        store.forget("http://a")
        XCTAssertEqual(store.history, ["http://b"])
    }

    func testHistoryPersists() {
        let suite = "test.\(UUID().uuidString)"
        let d = UserDefaults(suiteName: suite)!
        ServerStore(defaults: d, keychainService: suite).remember("http://a")
        XCTAssertEqual(ServerStore(defaults: d, keychainService: suite).history, ["http://a"])
    }

    func testSessionKeyPrefersHubId() {
        XCTAssertEqual(store.sessionKey(for: "http://a", hubId: "h1"), store.sessionKey(for: "http://b", hubId: "h1"))
        XCTAssertNotEqual(store.sessionKey(for: "http://a", hubId: nil), store.sessionKey(for: "http://b", hubId: nil))
    }

    func testSessionSavedPerKey() {
        let s = StoredSession(token: "t1", username: "admin", role: "admin")
        store.setSession(s, for: "hub:h1")
        XCTAssertEqual(store.session(for: "hub:h1"), s)
        XCTAssertNil(store.session(for: "hub:h2"))
        store.setSession(nil, for: "hub:h1")
        XCTAssertNil(store.session(for: "hub:h1"))
    }
}
