import Foundation
import Observation

enum UploadStatus: Equatable { case queued, uploading, done, failed, cancelled }

struct UploadItem: Identifiable, Equatable {
    let id: Int
    let name: String
    let dir: String
    let size: Int64
    var loaded: Int64 = 0
    var status: UploadStatus = .queued
    var error: String?

    var active: Bool { status == .queued || status == .uploading }
}

/// The upload tray's state changes, pure so they can be tested (the web's uploadQueue.ts,
/// Android's UploadTray).
enum UploadTray {
    static let concurrency = 2

    private static func change(_ items: [UploadItem], _ id: Int, _ f: (inout UploadItem) -> Void) -> [UploadItem] {
        items.map { var i = $0; if i.id == id { f(&i) }; return i }
    }

    static func busy(_ items: [UploadItem]) -> Bool { items.contains(where: \.active) }

    /// The next files to start so at most `concurrency` run at once, oldest first.
    static func next(_ items: [UploadItem]) -> [UploadItem] {
        let room = max(0, concurrency - items.filter { $0.status == .uploading }.count)
        return Array(items.filter { $0.status == .queued }.prefix(room))
    }

    static func start(_ items: [UploadItem], _ id: Int) -> [UploadItem] {
        change(items, id) { if $0.status == .queued { $0.status = .uploading; $0.loaded = 0; $0.error = nil } }
    }

    static func progress(_ items: [UploadItem], _ id: Int, _ loaded: Int64) -> [UploadItem] {
        change(items, id) { if $0.status == .uploading { $0.loaded = min(max(loaded, 0), $0.size) } }
    }

    static func done(_ items: [UploadItem], _ id: Int) -> [UploadItem] {
        change(items, id) { if $0.status == .uploading { $0.status = .done; $0.loaded = $0.size } }
    }

    static func fail(_ items: [UploadItem], _ id: Int, _ error: String) -> [UploadItem] {
        change(items, id) { if $0.active { $0.status = .failed; $0.error = error } }
    }

    /// A queued or running file stops; finished ones are left alone.
    static func cancel(_ items: [UploadItem], _ id: Int) -> [UploadItem] {
        change(items, id) { if $0.active { $0.status = .cancelled } }
    }

    /// Forget finished, failed and cancelled files, keeping the tray short.
    static func clearFinished(_ items: [UploadItem]) -> [UploadItem] { items.filter(\.active) }

    /// What the tray says about a failed upload.
    static func message(_ error: Error) -> String {
        guard let e = error as? DriveError else { return "Upload failed" }
        if e.lanOnly { return driveLanOnly }
        if e.notConnected { return driveNotConnected }
        return e.message
    }
}

let driveLanOnly = "Only available on the home Wi-Fi"
let driveNotConnected = "The drive isn't connected"

/// Who may do what in the drive (components/drive/DriveBrowser.tsx).
enum DriveRules {
    /// Rename, move and delete: your own things (admins: everything), but never the drive
    /// root or a person's top-level folder. Top-level house folders are fine.
    static func canModify(_ e: DriveEntry, username: String, isAdmin: Bool) -> Bool {
        let structural = !e.path.contains("/") && e.owner != "house"
        return (isAdmin || e.owner == username) && !structural
    }

    /// The visibility switch: your own items (admins: anyone's) inside a person's folder,
    /// never a top-level folder and never house items.
    static func canShare(_ e: DriveEntry, username: String, isAdmin: Bool) -> Bool {
        e.owner != "house" && e.path.contains("/") && (isAdmin || e.owner == username)
    }

    /// Breadcrumb parts after the root label. My Drive hides the user's own top folder.
    static func crumbs(path: String, scope: String) -> [(name: String, path: String)] {
        let segs = path.isEmpty ? [] : path.split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        let skip = scope == "mine" ? 1 : 0
        return segs.indices.dropFirst(skip).map { (segs[$0], segs[...$0].joined(separator: "/")) }
    }

    static func size(_ n: Int64) -> String {
        let mb = 1024.0 * 1024
        if n < 1024 { return "\(n) B" }
        if Double(n) < mb { return "\(n / 1024) KB" }
        if Double(n) < 1024 * mb { return String(format: "%.1f MB", Double(n) / mb) }
        return String(format: "%.2f GB", Double(n) / mb / 1024)
    }
}

/// A file picked for upload: a security-scoped file from Files, or our own temp copy of a photo.
struct PickedUpload {
    let url: URL
    var scoped = false
    var temp = false
}

/// Runs the tray: two files at a time, each through DriveClient.upload (which resumes chunks).
@MainActor
@Observable
final class DriveUploads {
    private(set) var items: [UploadItem] = []
    /// Bumped when a file finishes, so the open folder reloads.
    private(set) var finished = 0
    private var sources: [Int: (PickedUpload, DriveClient)] = [:]
    private var tasks: [Int: Task<Void, Never>] = [:]
    private var seq = 0

    func add(_ files: [PickedUpload], dir: String, client: DriveClient) {
        for f in files {
            seq += 1
            let scoped = f.scoped && f.url.startAccessingSecurityScopedResource()
            let size = Int64((try? f.url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0)
            if scoped { f.url.stopAccessingSecurityScopedResource() }
            items.append(UploadItem(id: seq, name: f.url.lastPathComponent, dir: dir, size: size))
            sources[seq] = (f, client)
        }
        pump()
    }

    func cancel(_ id: Int) {
        items = UploadTray.cancel(items, id)
        tasks[id]?.cancel()
        if tasks[id] == nil { release(id) }
        pump()
    }

    func clearFinished() { items = UploadTray.clearFinished(items) }

    /// Sign-out or a hub change: stop everything, drop temp copies and forget the rows.
    /// Running uploads end their security-scoped access themselves as their tasks stop.
    func cancelAll() {
        tasks.values.forEach { $0.cancel() }
        for id in Array(sources.keys) { release(id) }
        items = []
    }

    private func pump() {
        // A cancelled file still holds its slot until its task has really stopped.
        for item in UploadTray.next(items).prefix(max(0, UploadTray.concurrency - tasks.count)) {
            guard let (file, client) = sources[item.id] else { continue }
            items = UploadTray.start(items, item.id)
            let id = item.id, dir = item.dir
            tasks[id] = Task { [weak self] in
                let scoped = file.scoped && file.url.startAccessingSecurityScopedResource()
                defer { if scoped { file.url.stopAccessingSecurityScopedResource() } }
                do {
                    try await client.upload(file: file.url, dir: dir) { n in
                        Task { @MainActor in self?.progress(id, n) }
                    }
                    self?.finish(id, error: nil)
                } catch {
                    self?.finish(id, error: error)
                }
            }
        }
    }

    private func progress(_ id: Int, _ n: Int64) { items = UploadTray.progress(items, id, n) }

    private func finish(_ id: Int, error: Error?) {
        if let error {
            // A cancelled file already says so; a detach (hub change) cancels too.
            if error is CancellationError { items = UploadTray.cancel(items, id) }
            else { items = UploadTray.fail(items, id, UploadTray.message(error)) }
        } else {
            items = UploadTray.done(items, id)
            finished += 1
        }
        tasks[id] = nil
        release(id)
        pump()
    }

    private func release(_ id: Int) {
        if let (file, _) = sources.removeValue(forKey: id), file.temp {
            try? FileManager.default.removeItem(at: file.url.deletingLastPathComponent())
        }
    }
}
