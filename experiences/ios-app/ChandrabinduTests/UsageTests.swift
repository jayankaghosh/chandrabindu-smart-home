import XCTest
@testable import Chandrabindu

final class UsageTests: XCTestCase {
    func testDurationFormat() {
        XCTAssertEqual(Usage.duration(42_000), "42s")
        XCTAssertEqual(Usage.duration(5 * 60_000), "5m")
        XCTAssertEqual(Usage.duration(2 * 3_600_000 + 7 * 60_000), "2h 7m")
        XCTAssertEqual(Usage.duration(0), "0s")
    }

    func testDecodeUsage() throws {
        let json = #"{"from":1,"to":2,"rooms":[{"id":"r","name":"Hall","devices":[{"id":"d","name":"Panel","controls":[{"code":"s1","name":"Light","protected":false,"onMs":60000,"offMs":0,"toggles":3,"hasData":true}]}]}]}"#
        let r = try JSONDecoder().decode(Usage.Response.self, from: Data(json.utf8))
        XCTAssertEqual(r.rooms.first?.devices.first?.controls.first?.toggles, 3)
    }
}
