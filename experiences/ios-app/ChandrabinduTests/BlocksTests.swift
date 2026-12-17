import XCTest
@testable import Chandrabindu

final class BlocksTests: XCTestCase {
    private func fn(_ code: String = "switch_1", protected: Bool? = nil, superP: Bool? = nil) -> DeviceFunction {
        DeviceFunction(code: code, name: "Light", type: "Boolean", protected: protected, superProtected: superP)
    }
    private let room = Room(id: "r", name: "R", devices: [])
    private let device = UiDevice(id: "d", name: "Panel", functions: [])

    private func ctx(admin: Bool = true, locked: Bool = false, gate: Bool = false) -> Blocks.Context {
        Blocks.Context(isAdmin: admin, appLocked: locked, setupGateOpen: gate, offline: [])
    }

    func testSuperProtectedOffBlockedEvenForAdmin() {
        XCTAssertEqual(Blocks.reason(fn(superP: true), device, room, newValue: .bool(false), ctx()), .superProtected)
        XCTAssertNil(Blocks.reason(fn(superP: true), device, room, newValue: .bool(true), ctx()))
    }

    func testProtectedIsAdminOnly() {
        XCTAssertEqual(Blocks.reason(fn(protected: true), device, room, newValue: .bool(true), ctx(admin: false)), .adminOnly)
        XCTAssertNil(Blocks.reason(fn(protected: true), device, room, newValue: .bool(true), ctx()))
    }

    func testChildLockIsAdminOnly() {
        XCTAssertEqual(Blocks.reason(fn("child_lock"), device, room, newValue: .bool(true), ctx(admin: false)), .adminOnly)
    }

    func testBluetoothBlocked() {
        var bt = device; bt.bluetooth = true
        XCTAssertEqual(Blocks.reason(fn(), bt, room, newValue: .bool(true), ctx()), .bluetooth)
    }

    func testLockedRoomBlocked() {
        var r = room; r.locked = true; r.unlocked = false
        XCTAssertEqual(Blocks.reason(fn(), device, r, newValue: .bool(true), ctx()), .roomLocked)
    }

    func testAppLockAndGateBlockFirst() {
        XCTAssertEqual(Blocks.reason(fn(), device, room, newValue: .bool(true), ctx(locked: true)), .appLocked)
        XCTAssertEqual(Blocks.reason(fn(), device, room, newValue: .bool(true), ctx(gate: true)), .setupGate)
    }
}
