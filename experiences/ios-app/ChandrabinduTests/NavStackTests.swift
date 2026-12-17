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

    func testGreeting() {
        func at(_ h: Int) -> Date { Calendar.current.date(bySettingHour: h, minute: 0, second: 0, of: Date())! }
        XCTAssertEqual(Greeting.text(at(9)), "Good morning")
        XCTAssertEqual(Greeting.text(at(14)), "Good afternoon")
        XCTAssertEqual(Greeting.text(at(20)), "Good evening")
    }
}
