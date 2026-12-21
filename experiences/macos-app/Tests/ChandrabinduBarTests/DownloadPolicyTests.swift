import XCTest
@testable import ChandrabinduBar

final class DownloadPolicyTests: XCTestCase {
    func testActionFollowsTheDownloadAttribute() {
        XCTAssertTrue(DownloadPolicy.forAction(shouldPerformDownload: true))
        XCTAssertFalse(DownloadPolicy.forAction(shouldPerformDownload: false))
    }

    func testResponseRule() {
        XCTAssertTrue(DownloadPolicy.forResponse(disposition: "attachment; filename=a.cnbdu", canShowMIMEType: true))
        XCTAssertFalse(DownloadPolicy.forResponse(disposition: "inline", canShowMIMEType: true))
        XCTAssertTrue(DownloadPolicy.forResponse(disposition: "", canShowMIMEType: false))
    }
}
