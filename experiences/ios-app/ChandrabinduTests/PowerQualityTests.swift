import XCTest
@testable import Chandrabindu

@MainActor
final class PowerQualityTests: XCTestCase {
    func testEnergyResponseDecodesQuality() throws {
        let json = #"{"report":null,"hubDown":[],"quality":[{"type":"sag","start":100000,"end":104000,"extremeV":180},{"type":"low","start":0,"end":3900000,"extremeV":198.6}]}"#
        let r = try JSONDecoder().decode(EnergyResponse.self, from: Data(json.utf8))
        XCTAssertEqual(r.quality?.count, 2)
        XCTAssertEqual(r.quality?[0].label, "Sudden dip")
        XCTAssertEqual(r.quality?[0].lasted, "4 s")
        XCTAssertEqual(r.quality?[1].label, "Low voltage")
        XCTAssertEqual(r.quality?[1].lasted, "1 h 5 m")
        let older = try JSONDecoder().decode(EnergyResponse.self, from: Data(#"{"report":null}"#.utf8))
        XCTAssertNil(older.quality, "older hubs leave the card out")
    }

    func testLiveQualityEventsSetAndClearTheBanner() {
        let s = HomeStore(live: false)
        XCTAssertNil(s.quality)
        s.handleEvent("snapshot", Data(#"{"devices":[],"quality":{"type":"high","start":5,"active":true,"voltage":262}}"#.utf8))
        XCTAssertEqual(s.quality, QualityState(type: "high", voltage: 262, start: 5))
        XCTAssertEqual(s.quality?.label, "High voltage")
        s.handleEvent("quality", Data(#"{"active":false}"#.utf8))
        XCTAssertNil(s.quality)
        s.handleEvent("quality", Data(#"{"type":"sag","start":9,"active":true,"voltage":181}"#.utf8))
        XCTAssertEqual(s.quality?.label, "Voltage dip")
        s.handleEvent("snapshot", Data(#"{"devices":[],"quality":null}"#.utf8))
        XCTAssertNil(s.quality)
        s.handleEvent("quality", Data(#"{"type":"low","start":12,"active":true,"voltage":199}"#.utf8))
        s.pause()
        XCTAssertNil(s.quality, "unknown once the stream is gone")
    }

    func testOlderSnapshotWithoutQualityStillApplies() {
        let s = HomeStore(live: false)
        s.handleEvent("snapshot", Data(#"{"devices":[{"id":"d1","connected":true,"status":{"switch_1":true}}]}"#.utf8))
        XCTAssertEqual(s.value("d1", "switch_1"), .bool(true))
        XCTAssertNil(s.quality)
    }

    func testDecodesLimits() throws {
        let l = try JSONDecoder().decode(PowerQualityLimits.self, from: Data(#"{"lowV":200,"highV":255,"minSec":10,"sagV":25}"#.utf8))
        XCTAssertEqual(l, PowerQualityLimits(lowV: 200, highV: 255, minSec: 10, sagV: 25))
    }
}
