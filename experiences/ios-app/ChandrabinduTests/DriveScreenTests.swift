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

    func testCanModifyAndShare() {
        let mine = DriveEntry(path: "Drive/Joy/a.jpg", name: "a.jpg", owner: "joy")
        let theirs = DriveEntry(path: "Drive/mum/a.jpg", name: "a.jpg", owner: "mum")
        let film = DriveEntry(path: "Theatre/Lost", name: "Lost", owner: "house", kind: .folder)
        XCTAssertTrue(DriveRules.canModify(mine, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canModify(theirs, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canModify(film, username: "joy", isAdmin: false))
        XCTAssertTrue(DriveRules.canModify(film, username: "admin", isAdmin: true))
        XCTAssertTrue(DriveRules.canShare(mine, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canShare(theirs, username: "joy", isAdmin: false))
        XCTAssertFalse(DriveRules.canShare(film, username: "admin", isAdmin: true), "everyone sees Theatre already")
    }

    // MARK: breadcrumb

    func testCrumbs() {
        for (path, scope) in [("", "mine"), ("Drive/Joy", "mine"), ("", "others"), ("Theatre", "theatre")] { XCTAssertTrue(DriveRules.crumbs(path: path, scope: scope).isEmpty, path) }
        let mine = DriveRules.crumbs(path: "Drive/Joy/Trips/2026", scope: "mine")
        XCTAssertEqual(mine.map(\.name), ["Trips", "2026"])
        XCTAssertEqual(mine.map(\.path), ["Drive/Joy/Trips", "Drive/Joy/Trips/2026"])
        XCTAssertEqual(DriveRules.crumbs(path: "Drive/mum/Goa", scope: "others").map(\.name), ["mum", "Goa"])
        XCTAssertEqual(DriveRules.crumbs(path: "Theatre/Lost", scope: "theatre").map(\.path), ["Theatre/Lost"])
    }

    func testSizes() {
        XCTAssertEqual(DriveRules.size(512), "512 B")
        XCTAssertEqual(DriveRules.size(2048), "2 KB")
        XCTAssertEqual(DriveRules.size(5 * 1024 * 1024 + 512 * 1024), "5.5 MB")
        XCTAssertEqual(DriveRules.size(3 * 1024 * 1024 * 1024), "3.00 GB")
    }

    // MARK: upload runner

    /// A photo-style temp copy: one file in a drive-pick- folder of its own.
    private func tempPick() throws -> URL {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("drive-pick-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let f = dir.appendingPathComponent("p.jpg")
        try Data(count: 10).write(to: f)
        return f
    }

    @MainActor
    func testRunnerKeepsTwoSlotsAndCancelAllCleansUp() async throws {
        StubProtocol.reset()
        StubProtocol.replies["/api/drive/upload"] = .init(status: 500, body: #"{"error":"boom"}"#)
        let lan = URL(string: "http://192.168.1.5")!
        let client = DriveClient(configuration: StubProtocol.configuration,
                                 sender: SessionSender(session: URLSession(configuration: StubProtocol.configuration)),
                                 base: { lan }, token: { "tok" })
        let files = try (0..<3).map { _ in try tempPick() }
        let up = DriveUploads()
        up.add(files.map { PickedUpload(url: $0, temp: true) }, dir: "joy", client: client)
        XCTAssertEqual(up.items.map(\.status), [.uploading, .uploading, .queued])

        // The cancelled file keeps its slot until its task has stopped.
        up.cancel(up.items[0].id)
        XCTAssertEqual(up.items.map(\.status), [.cancelled, .uploading, .queued])

        up.cancelAll()
        XCTAssertTrue(up.items.isEmpty)
        for f in files { XCTAssertFalse(FileManager.default.fileExists(atPath: f.deletingLastPathComponent().path)) }
        // Winding-down tasks must not bring rows back.
        try await Task.sleep(for: .milliseconds(300))
        XCTAssertTrue(up.items.isEmpty)
    }
}
