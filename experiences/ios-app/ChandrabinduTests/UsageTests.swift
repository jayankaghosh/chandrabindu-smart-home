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

    // MARK: Charts and power cuts (GET /api/energy range.series / range.power)

    private func report(_ range: String) throws -> EnergyReport {
        let json = #"{"isMains":true,"recordingSince":null,"cycle":{"start":"2026-12-01","end":"2026-12-31","units":1,"projectedUnits":2,"bill":{"energy":1,"fixed":1,"tax":0,"total":2,"free":false},"projectedBill":{"energy":1,"fixed":1,"tax":0,"total":2,"free":false}},"cuts":[],"range":"# + range + "}"
        return try JSONDecoder().decode(EnergyReport.self, from: Data(json.utf8))
    }
    private let bill = #"{"energy":1,"fixed":1,"tax":0,"total":2,"free":false}"#

    func testDecodesSeriesAndPowerWithNullVolts() throws {
        let r = try report(#"{"from":0,"to":100,"days":[],"units":1,"bill":"# + bill + #","series":[{"at":10,"w":345,"maxW":623,"v":226,"minV":221,"maxV":230},{"at":20,"w":0,"maxW":0,"v":null,"minV":null,"maxV":null}],"power":{"gridSec":500,"batterySec":60,"cuts":[{"start":50,"end":null,"minutes":3},{"start":20,"end":30,"minutes":1}],"longestMin":3}}"#).range!
        XCTAssertEqual(r.series?.count, 2)
        XCTAssertEqual(r.series?[0].maxW, 623)
        XCTAssertNil(r.series?[1].v)
        XCTAssertEqual(r.power?.cuts.first?.end, nil, "end null = still out")
        XCTAssertEqual(r.power?.cuts.last?.end, 30)
        XCTAssertEqual(r.power?.longestMin, 3)
    }

    func testOlderHubWithoutSeriesOrPowerStillDecodes() throws {
        let r = try report(#"{"from":0,"to":100,"days":[],"units":1,"bill":"# + bill + "}").range!
        XCTAssertNil(r.series)
        XCTAssertNil(r.power)
    }

    func testCutStripPositions() {
        let cuts = [EnergyReport.PowerCut(start: 50, end: nil, minutes: 1), EnergyReport.PowerCut(start: 10, end: 20, minutes: 1),
                    EnergyReport.PowerCut(start: -30, end: 5, minutes: 1)]
        let segs = Energy.strip(from: 0, to: 100, cuts: cuts)
        XCTAssertEqual(segs.map(\.start), [0.5, 0.1, 0])
        XCTAssertEqual(segs.map(\.end), [1, 0.2, 0.05], "still out runs to the end; a cut begun before the range is clipped")
        XCTAssertTrue(Energy.strip(from: 5, to: 5, cuts: cuts).isEmpty, "an empty range draws nothing")
    }

    func testVoltageAxisZoomsToTheData() {
        let d = Energy.voltDomain([221, 230, nil, 219.5, 238])
        XCTAssertEqual(d, 210...245)
        XCTAssertNil(Energy.voltDomain([nil, nil]))
    }

    func testTopSwitchesSortByOnTimeAndSkipIdle() throws {
        let json = #"{"rooms":[{"id":"r1","name":"Hall","devices":[{"id":"d","name":"Panel","controls":[{"code":"a","name":"Light","protected":false,"onMs":60000,"offMs":0,"toggles":3,"hasData":true},{"code":"b","name":"Fan","protected":false,"onMs":0,"offMs":9,"toggles":0,"hasData":true}]}]},{"id":"r2","name":"Bed","devices":[{"id":"e","name":"Board","controls":[{"code":"c","name":"Lamp","protected":false,"onMs":7260000,"offMs":0,"toggles":1,"hasData":true}]}]}]}"#
        let rooms = try JSONDecoder().decode(Usage.Response.self, from: Data(json.utf8)).rooms
        let top = Usage.topSwitches(rooms)
        XCTAssertEqual(top.map(\.label), ["Bed · Board · Lamp", "Hall · Panel · Light"])
        XCTAssertEqual(top.map(\.sub), ["2h 1m on · 1×", "1m on · 3×"])
        let many = (0..<12).map { i in #"{"code":"c\#(i)","name":"S\#(i)","protected":false,"onMs":\#(i + 1),"offMs":0,"toggles":0,"hasData":true}"# }.joined(separator: ",")
        let big = try JSONDecoder().decode(Usage.Response.self, from: Data(#"{"rooms":[{"id":"r","name":"R","devices":[{"id":"d","name":"D","controls":[\#(many)]}]}]}"#.utf8)).rooms
        XCTAssertEqual(Usage.topSwitches(big).count, 8)
        XCTAssertEqual(Usage.topSwitches(big).first?.ms, 12)
    }

    func testHoursAndMinutesFromSeconds() {
        XCTAssertEqual(Energy.hm(9420), "2 h 37 m")
        XCTAssertEqual(Energy.hm(60), "1 min")
    }

    func testHubDowntimeDecodesWhenPresentEmptyOrMissing() throws {
        let some = try JSONDecoder().decode(EnergyResponse.self, from: Data(#"{"report":null,"hubDown":[{"down":1000,"up":2000,"back":2500,"minutes":42}]}"#.utf8))
        XCTAssertEqual(some.hubDown?.first?.minutes, 42)
        XCTAssertEqual(some.hubDown?.first?.up, 2000)
        XCTAssertEqual(try JSONDecoder().decode(EnergyResponse.self, from: Data(#"{"report":null,"hubDown":[]}"#.utf8)).hubDown?.count, 0)
        XCTAssertNil(try JSONDecoder().decode(EnergyResponse.self, from: Data(#"{"report":null}"#.utf8)).hubDown, "older hubs don't send it")
    }
}
