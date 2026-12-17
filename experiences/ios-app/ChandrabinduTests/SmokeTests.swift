import XCTest
@testable import Chandrabindu

final class SmokeTests: XCTestCase {
    func testAppModuleLoads() {
        XCTAssertEqual(AppInfo.bundleID, "com.chandrabindu.home")
    }
}
