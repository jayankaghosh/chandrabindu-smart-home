import XCTest
@testable import Chandrabindu

final class DriveScreenTests: XCTestCase {
    private func item(_ id: Int, _ status: UploadStatus = .queued, size: Int64 = 100) -> UploadItem {
        UploadItem(id: id, name: "f\(id)", dir: "joy", size: size, status: status)
    }

    // MARK: upload tray

    func testAtMostTwoRunAtOnceOldestFirst() {
        let items = [item(1), item(2), item(3)]
        XCTAssertEqual(UploadTray.next(items).map(\.id), [1, 2])
        XCTAssertEqual(UploadTray.next([item(1, .uploading), item(2), item(3)]).map(\.id), [2])
        XCTAssertEqual(UploadTray.next([item(1, .uploading), item(2, .uploading), item(3)]), [])
        XCTAssertEqual(UploadTray.next([item(1, .done), item(2, .failed), item(3)]).map(\.id), [3])
    }

    func testLifecycle() {
        var items = UploadTray.start([item(1)], 1)
        XCTAssertEqual(items[0].status, .uploading)
        items = UploadTray.progress(items, 1, 40)
        XCTAssertEqual(items[0].loaded, 40)
        items = UploadTray.progress(items, 1, 500)
        XCTAssertEqual(items[0].loaded, 100, "clamped to the size")
        items = UploadTray.done(items, 1)
        XCTAssertEqual(items[0].status, .done)
        XCTAssertEqual(items[0].loaded, 100)
        XCTAssertFalse(UploadTray.busy(items))
        // Late events don't touch a finished file.
        XCTAssertEqual(UploadTray.progress(items, 1, 3), items)
        XCTAssertEqual(UploadTray.fail(items, 1, "x"), items)
        XCTAssertEqual(UploadTray.cancel(items, 1), items)
    }

    func testCancelAndFailOnlyActiveFiles() {
        let items = [item(1), item(2, .uploading), item(3, .done)]
        let cancelled = UploadTray.cancel(UploadTray.cancel(UploadTray.cancel(items, 1), 2), 3)
        XCTAssertEqual(cancelled.map(\.status), [.cancelled, .cancelled, .done])
        let failed = UploadTray.fail(items, 2, "Nope")
        XCTAssertEqual(failed[1].status, .failed)
        XCTAssertEqual(failed[1].error, "Nope")
        XCTAssertEqual(UploadTray.done(cancelled, 2)[1].status, .cancelled, "a cancelled file never turns done")
    }

    func testClearFinishedKeepsQueuedAndRunning() {
        let items = [item(1, .done), item(2, .uploading), item(3, .failed), item(4), item(5, .cancelled)]
        XCTAssertEqual(UploadTray.clearFinished(items).map(\.id), [2, 4])
    }

    func testMessages() {
        XCTAssertEqual(UploadTray.message(DriveError.offLan), "Only available on the home Wi-Fi")
        XCTAssertEqual(UploadTray.message(DriveError(message: "x", status: 503)), "The drive isn't connected")
        XCTAssertEqual(UploadTray.message(DriveError(message: driveUnconfirmed, status: 404)),
                       "Couldn't confirm the upload. Check the folder before trying again.")
        XCTAssertEqual(UploadTray.message(URLError(.timedOut)), "Upload failed")
    }

    // MARK: permissions

    func testWhoMayChangeWhat() {
        let mine = DriveEntry(path: "joy/a.png", name: "a.png", owner: "joy")
        let theirs = DriveEntry(path: "ria/a.png", name: "a.png", owner: "ria")
        let myTop = DriveEntry(path: "joy", name: "joy", owner: "joy", kind: .folder)
        let houseTop = DriveEntry(path: "Photos", name: "Photos", owner: "house", kind: .folder)
        let houseInner = DriveEntry(path: "Photos/x.jpg", name: "x.jpg", owner: "house")

        XCTAssertTrue(DriveRules.canModify(mine, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canModify(theirs, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canModify(myTop, username: "joy", isAdmin: false), "your own top folder stays")
        XCTAssertFalse(DriveRules.canModify(houseTop, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canModify(houseInner, username: "joy", isAdmin: false))

        XCTAssertTrue(DriveRules.canModify(theirs, username: "admin", isAdmin: true))
        XCTAssertTrue(DriveRules.canModify(houseTop, username: "admin", isAdmin: true), "admins edit top-level house folders")
        XCTAssertTrue(DriveRules.canModify(houseInner, username: "admin", isAdmin: true))
        XCTAssertFalse(DriveRules.canModify(myTop, username: "admin", isAdmin: true), "a person's top folder is never changed")
    }

    func testCanShare() {
        let mine = DriveEntry(path: "joy/a.jpg", name: "a.jpg", owner: "joy")
        let theirs = DriveEntry(path: "mum/a.jpg", name: "a.jpg", owner: "mum")
        let myTop = DriveEntry(path: "joy", name: "joy", owner: "joy", kind: .folder)
        let house = DriveEntry(path: "Photos/x.jpg", name: "x.jpg", owner: "house")
        let houseTop = DriveEntry(path: "Photos", name: "Photos", owner: "house", kind: .folder)
        XCTAssertTrue(DriveRules.canShare(mine, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canShare(theirs, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canShare(myTop, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canShare(house, username: "joy", isAdmin: false))
        XCTAssertTrue(DriveRules.canShare(theirs, username: "admin", isAdmin: true))
        XCTAssertFalse(DriveRules.canShare(myTop, username: "admin", isAdmin: true))
        XCTAssertFalse(DriveRules.canShare(house, username: "admin", isAdmin: true))
        XCTAssertFalse(DriveRules.canShare(houseTop, username: "admin", isAdmin: true))
    }

    // MARK: breadcrumb

    func testCrumbs() {
        XCTAssertTrue(DriveRules.crumbs(path: "", scope: "mine").isEmpty)
        XCTAssertTrue(DriveRules.crumbs(path: "joy", scope: "mine").isEmpty, "My Drive hides your own top folder")
        let mine = DriveRules.crumbs(path: "joy/Trips/2026", scope: "mine")
        XCTAssertEqual(mine.map(\.name), ["Trips", "2026"])
        XCTAssertEqual(mine.map(\.path), ["joy/Trips", "joy/Trips/2026"])
        let shared = DriveRules.crumbs(path: "Photos/Goa", scope: "shared")
        XCTAssertEqual(shared.map(\.name), ["Photos", "Goa"])
        XCTAssertEqual(shared.map(\.path), ["Photos", "Photos/Goa"])
    }

    func testSizes() {
        XCTAssertEqual(DriveRules.size(512), "512 B")
        XCTAssertEqual(DriveRules.size(2048), "2 KB")
        XCTAssertEqual(DriveRules.size(5 * 1024 * 1024 + 512 * 1024), "5.5 MB")
        XCTAssertEqual(DriveRules.size(3 * 1024 * 1024 * 1024), "3.00 GB")
    }
}
