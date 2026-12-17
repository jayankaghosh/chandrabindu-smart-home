import XCTest
@testable import Chandrabindu

final class ControlsTests: XCTestCase {
    private func fn(_ code: String, _ type: String, name: String? = nil, range: [String]? = nil,
                    min: Double? = nil, protected: Bool? = nil) -> DeviceFunction {
        DeviceFunction(code: code, name: name ?? code, type: type, range: range, min: min, max: nil,
                       step: nil, scale: nil, unit: nil, protected: protected, superProtected: nil)
    }

    func testFanLevel() {
        XCTAssertTrue(Controls.isFanLevel(fn("fan", "Enum", range: ["0", "25", "50"])))
        XCTAssertFalse(Controls.isFanLevel(fn("mode", "Enum", range: ["low", "high"])))
    }

    func testCountsAsOn() {
        XCTAssertFalse(Controls.countsAsOn(fn("switch_1", "Boolean", protected: true), .bool(true)))
        XCTAssertTrue(Controls.countsAsOn(fn("fan", "Enum", range: ["0", "50"]), .string("50")))
        XCTAssertFalse(Controls.countsAsOn(fn("child_lock", "Boolean"), .bool(true)))
    }

    func testValueLabel() {
        XCTAssertEqual(Controls.valueLabel(fn("bright", "Integer", min: 10), .number(10)), "Off")
        XCTAssertEqual(Controls.valueLabel(fn("fan", "Enum", range: ["0", "75"]), .string("75")), "High")
    }

    func testLightLike() {
        XCTAssertTrue(Controls.lightLike(fn("switch_1", "Boolean", name: "Ceiling Light")))
        XCTAssertTrue(Controls.lightLike(fn("bright", "Integer", name: "Dimmer")))
        XCTAssertFalse(Controls.lightLike(fn("switch_2", "Boolean", name: "Geyser")))
    }
}
