import XCTest
@testable import Chandrabindu

final class GameLinkTests: XCTestCase {
    private func page(_ hub: String, code: String = "1234", saved: String? = nil) -> String? {
        var c = URLComponents(string: "chandrabindu://play")!
        c.queryItems = [.init(name: "hub", value: hub), .init(name: "c", value: code)]
        return GameLink.page(for: c.url!, savedHub: saved)?.absoluteString
    }

    func testAHubAtHomeOpens() {
        XCTAssertEqual(GameLink.page(for: URL(string: "chandrabindu://play?hub=http%3A%2F%2F192.168.68.68%3A3000&c=0412")!, savedHub: nil)?.absoluteString,
                       "http://192.168.68.68:3000/play?c=0412")
        for host in ["10.0.0.5", "172.16.0.1", "172.31.255.1", "192.168.1.2", "hub.local"] {
            XCTAssertEqual(page("http://\(host)"), "http://\(host)/play?c=1234")
        }
        XCTAssertEqual(page("https://home.example.com", saved: "https://home.example.com"), "https://home.example.com/play?c=1234")
    }

    func testThePathIsAlwaysTheGame() {
        XCTAssertEqual(page("http://192.168.1.2/api/master?x=1#y"), "http://192.168.1.2/play?c=1234")
    }

    func testAnywhereElseIsIgnored() {
        for hub in ["http://evil.com", "http://8.8.8.8", "http://172.32.0.1", "http://192.169.1.1", "http://010.0.0.1", "http://10.1",
                    "http://10.0.0.1.evil.com", "http://evil.com/.local", "http://evil.com%23.local", "http://192.168.1.2@evil.com",
                    "http://me:pw@192.168.1.2", "javascript:alert(1)", "file:///etc/hosts", "ftp://192.168.1.2", "192.168.1.2", ""] {
            XCTAssertNil(page(hub, saved: "http://192.168.68.68"), hub)
        }
        XCTAssertNil(GameLink.page(for: URL(string: "chandrabindu://link/play?hub=http://10.0.0.1&c=1234")!, savedHub: nil))
        XCTAssertNil(GameLink.page(for: URL(string: "chandrabindu://play?c=1234")!, savedHub: nil))
    }

    func testTheCodeIsFourDigits() {
        for code in ["", "123", "12345", "12a4", "١٢٣٤", "1234&x"] { XCTAssertNil(page("http://10.0.0.1", code: code), code) }
    }

    func testThePageStaysOnTheGame() {
        let game = URL(string: "http://192.168.1.2:3000/play?c=1234")!
        XCTAssertTrue(GameLink.stays(URL(string: "http://192.168.1.2:3000/play?c=9999")!, on: game))
        for other in ["http://192.168.1.2:3000/", "http://192.168.1.2:3000/play/x", "http://192.168.1.2/play", "https://192.168.1.2:3000/play", "http://evil.com:3000/play"] {
            XCTAssertFalse(GameLink.stays(URL(string: other)!, on: game), other)
        }
    }
}
