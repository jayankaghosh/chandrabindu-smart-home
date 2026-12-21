import XCTest
@testable import Chandrabindu

@MainActor
final class NavStackTests: XCTestCase {
    func testNavPersistsAndRestores() {
        let defaults = UserDefaults(suiteName: "test.\(UUID().uuidString)")!
        let a = NavStack(defaults: defaults)
        a.push(.rooms); a.push(.room("r1"))
        let b = NavStack(defaults: defaults)
        XCTAssertEqual(b.path, [.rooms, .room("r1")])
    }

    func testRestoreDropsMissingRoom() {
        let defaults = UserDefaults(suiteName: "test.\(UUID().uuidString)")!
        let a = NavStack(defaults: defaults)
        a.push(.rooms); a.push(.room("gone"))
        let b = NavStack(defaults: defaults)
        b.prune(knownRooms: ["r1"])
        XCTAssertEqual(b.path, [.rooms])
    }

    func testHomeClearsPath() {
        let n = NavStack(defaults: UserDefaults(suiteName: "test.\(UUID().uuidString)")!)
        n.push(.rooms); n.push(.room("r1"))
        n.home()
        XCTAssertTrue(n.path.isEmpty)
    }

    private func nav() -> NavStack { NavStack(defaults: UserDefaults(suiteName: "test.\(UUID().uuidString)")!) }

    func testBackGoesUpOneDriveFolderThenLeaves() {
        let n = nav()
        n.push(.drive); n.push(.driveAt(scope: "mine", path: "joy/a")); n.push(.driveAt(scope: "mine", path: "joy/a/b"))
        n.back()
        XCTAssertEqual(n.path.last, .driveAt(scope: "mine", path: "joy/a"))
        n.back()
        XCTAssertEqual(n.path, [.drive])
        n.back()
        XCTAssertTrue(n.path.isEmpty)
    }

    func testInterceptedBackClosesSearchFirst() {
        let n = nav()
        n.push(.drive); n.push(.driveAt(scope: "mine", path: "joy"))
        var searching = true
        n.interceptBack = { if searching { searching = false; return true }; return false }
        n.back()
        XCTAssertEqual(n.path.count, 2)
        n.back()
        XCTAssertEqual(n.path, [.drive])
    }

    func testBreadcrumbJumpAndScopeSwitch() {
        let n = nav()
        n.push(.rooms)
        n.push(.drive); n.push(.driveAt(scope: "mine", path: "joy")); n.push(.driveAt(scope: "mine", path: "joy/a"))
        n.driveJump(scope: "mine", to: "joy")
        XCTAssertEqual(n.path, [.rooms, .drive, .driveAt(scope: "mine", path: "joy")])
        n.driveJump(scope: "mine", to: "")
        XCTAssertEqual(n.path, [.rooms, .drive])
        n.driveRestart(scope: "shared")
        XCTAssertEqual(n.path, [.rooms, .driveAt(scope: "shared", path: "")])
        n.driveRestart(scope: "mine")
        XCTAssertEqual(n.path, [.rooms, .drive])
    }

    func testGreeting() {
        func at(_ h: Int) -> Date { Calendar.current.date(bySettingHour: h, minute: 0, second: 0, of: Date())! }
        XCTAssertEqual(Greeting.text(at(9)), "Good morning")
        XCTAssertEqual(Greeting.text(at(14)), "Good afternoon")
        XCTAssertEqual(Greeting.text(at(20)), "Good evening")
    }
}
