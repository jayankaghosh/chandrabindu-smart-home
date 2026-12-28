import AVFoundation
import Foundation
import UIKit

let driveUnconfirmed = "Couldn't confirm the upload. Check the folder before trying again."

/// `status` 0 = no answer from the hub. `code` is the hub's `error` string.
struct DriveError: LocalizedError, Equatable {
    var message: String
    var status: Int
    var code: String?
    var lanUrl: String?
    var offset: Int64?
    /// Raised here (no LAN address yet), not by the hub: worth retrying, unlike the hub's own 403.
    var local = false

    var errorDescription: String? { message }
    /// Off the home Wi-Fi (the hub says so, or we have no LAN address to ask).
    var lanOnly: Bool { status == 403 && code == "lanOnly" }
    var notConnected: Bool { status == 503 }
    /// Nothing answered, or there is no address to ask just now: it may come back.
    var unreachable: Bool { local || (status == 0 && code == nil) }

    static let offLan = DriveError(message: "Connect to your home Wi-Fi to use the drive.", status: 403, code: "lanOnly", local: true)
    /// The hub answered with something that can't be right; retrying won't help.
    static let badReply = DriveError(message: "Unexpected response from the hub.", status: 0, code: "badReply")
}

/// Sends one chunk file as the body of a PUT.
protocol ChunkSender: Sendable {
    func put(_ request: URLRequest, file: URL, onSent: @escaping @Sendable (Int64) -> Void) async throws -> (Data, HTTPURLResponse)
}

/// Plain session sender (tests, and anything that doesn't need to outlive the app).
struct SessionSender: ChunkSender {
    let session: URLSession
    func put(_ request: URLRequest, file: URL, onSent: @escaping @Sendable (Int64) -> Void) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.upload(for: request, fromFile: file)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, http)
    }
}

/// Uploads through a background URLSession so a chunk in flight survives the app being
/// suspended. Background sessions only take delegate callbacks, so task results are
/// bridged back to async calls here.
final class BackgroundSender: NSObject, ChunkSender, URLSessionDataDelegate, @unchecked Sendable {
    static let shared = BackgroundSender()

    private struct Pending {
        var continuation: CheckedContinuation<(Data, HTTPURLResponse), Error>
        var onSent: @Sendable (Int64) -> Void
        var data = Data()
    }

    private let lock = NSLock()
    private var pending: [Int: Pending] = [:]
    private var made: URLSession?

    // Created on first use, so merely holding the sender costs nothing.
    private var session: URLSession {
        lock.lock(); defer { lock.unlock() }
        if let made { return made }
        let c = URLSessionConfiguration.background(withIdentifier: "com.chandrabindu.home.drive")
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.sessionSendsLaunchEvents = false
        c.timeoutIntervalForRequest = 120
        let s = URLSession(configuration: c, delegate: self, delegateQueue: nil)
        made = s
        return s
    }

    func put(_ request: URLRequest, file: URL, onSent: @escaping @Sendable (Int64) -> Void) async throws -> (Data, HTTPURLResponse) {
        let task = session.uploadTask(with: request, fromFile: file)
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { cont in
                lock.lock(); pending[task.taskIdentifier] = Pending(continuation: cont, onSent: onSent); lock.unlock()
                task.resume()
            }
        } onCancel: { task.cancel() }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64, totalBytesSent: Int64, totalBytesExpectedToSend: Int64) {
        lock.lock(); let cb = pending[task.taskIdentifier]?.onSent; lock.unlock()
        cb?(totalBytesSent)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock(); pending[dataTask.taskIdentifier]?.data.append(data); lock.unlock()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock(); let p = pending.removeValue(forKey: task.taskIdentifier); lock.unlock()
        guard let p else { return }
        if let error { p.continuation.resume(throwing: error) }
        else if let http = task.response as? HTTPURLResponse { p.continuation.resume(returning: (p.data, http)) }
        else { p.continuation.resume(throwing: URLError(.badServerResponse)) }
    }
}

/// The hub's /api/drive routes, spoken to its LAN address. Carries only the Bearer token
/// (no cookies). `base` is nil off the home Wi-Fi; every call then fails as lanOnly.
final class DriveClient: @unchecked Sendable {
    private let session: URLSession
    private let sender: ChunkSender
    private let base: @Sendable () -> URL?
    private let token: @Sendable () -> String?
    private let dead = LockedBox(false)
    private let running = LockedBox(0)

    /// Is an upload in progress? Drive opening must not re-probe the LAN address meanwhile.
    var isUploading: Bool { running.value > 0 }

    /// Sign-out or a hub change: every call from here on fails, so an upload that started
    /// against one hub can never carry its token to another hub's address.
    func invalidate() { dead.value = true }

    init(configuration: URLSessionConfiguration = .ephemeral, sender: ChunkSender? = nil,
         base: @escaping @Sendable () -> URL?, token: @escaping @Sendable () -> String?) {
        let c = configuration.copy() as! URLSessionConfiguration
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = URLSession(configuration: c)
        self.sender = sender ?? BackgroundSender.shared
        self.base = base
        self.token = token
    }

    // MARK: - Requests

    private func url(_ path: String, _ query: [(String, String?)] = []) throws -> URL {
        if dead.value { throw CancellationError() }
        guard let base = base(), var parts = URLComponents(url: base, resolvingAgainstBaseURL: false) else { throw DriveError.offLan }
        parts.path = path
        let items = query.compactMap { k, v in v.map { URLQueryItem(name: k, value: $0) } }
        parts.queryItems = items.isEmpty ? nil : items
        // The hub reads a bare plus as a space.
        parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        guard let u = parts.url else { throw DriveError(message: "Bad address", status: 0) }
        return u
    }

    private func request(_ u: URL, method: String, body: [String: Any]? = nil, timeout: TimeInterval = 30) throws -> URLRequest {
        var r = URLRequest(url: u, timeoutInterval: timeout)
        r.httpMethod = method
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        if let t = token() { r.setValue("Bearer \(t)", forHTTPHeaderField: "Authorization") }
        if let body {
            r.httpBody = try JSONSerialization.data(withJSONObject: body)
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return r
    }

    /// Turn a reply into its JSON, or a DriveError.
    private func check(_ data: Data, _ http: HTTPURLResponse) throws -> Data {
        if (200..<300).contains(http.statusCode) { return data }
        let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        let code = o["error"] as? String
        throw DriveError(message: code ?? "Something went wrong", status: http.statusCode, code: code,
                         lanUrl: http.statusCode == 403 && code == "lanOnly" ? o["lanUrl"] as? String : nil,
                         offset: (o["offset"] as? NSNumber)?.int64Value)
    }

    private func run(_ req: URLRequest) async throws -> Data { try await reply(req).0 }

    private func reply(_ req: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let data: Data, response: URLResponse
        do { (data, response) = try await session.data(for: req) }
        catch { throw DriveClient.mapTransport(error) }
        guard let http = response as? HTTPURLResponse else { throw DriveError.badReply }
        return (try check(data, http), http)
    }

    static func mapTransport(_ error: Error) -> Error {
        if error is CancellationError || error is DriveError { return error }
        if let u = error as? URLError, u.code == .cancelled { return CancellationError() }
        return DriveError(message: "Can't reach your home hub.", status: 0)
    }

    private func get<T: Decodable>(_ path: String, _ q: [(String, String?)] = [], timeout: TimeInterval = 30) async throws -> T {
        try decode(try await run(try request(try url(path, q), method: "GET", timeout: timeout)))
    }

    private func decode<T: Decodable>(_ data: Data) throws -> T {
        do { return try JSONDecoder().decode(T.self, from: data) } catch { throw DriveError.badReply }
    }

    private func pathIn(_ data: Data) throws -> String {
        guard let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any], let p = o["path"] as? String
        else { throw DriveError(message: "Unexpected response from the hub.", status: 0) }
        return p
    }

    // MARK: - Calls

    func status() async throws -> DriveStatus { try await get("/api/drive/status") }

    func list(scope: String, path: String, kind: String? = nil, sort: String = "name", order: String = "asc") async throws -> DriveList {
        try await get("/api/drive/list", [("scope", scope), ("path", path.isEmpty ? nil : path),
                                          ("kind", kind == "all" ? nil : kind), ("sort", sort), ("order", order)])
    }

    private struct Matches: Decodable { var entries: [DriveEntry] = []; var total: Int? }

    func search(_ q: String, scope: String, kind: String? = nil) async throws -> [DriveEntry] {
        let f: Matches = try await get("/api/drive/search", [("scope", scope), ("q", q), ("kind", kind == "all" ? nil : kind)])
        return f.entries
    }

    /// Null off the home Wi-Fi. Fetch with the Bearer token (the hub has no signed links).
    func fileURL(_ path: String, download: Bool = false) -> URL? {
        try? url("/api/drive/file", [("path", path), ("download", download ? "1" : nil)])
    }

    func thumbURL(_ path: String) -> URL? { try? url("/api/drive/thumb", [("path", path)]) }

    /// A request for a file or thumbnail URL, with the token.
    func authorized(_ u: URL) -> URLRequest? { try? request(u, method: "GET", timeout: 60) }

    /// Download a file (or, with `firstBytes`, its start) to a temp folder of its own, under
    /// `name`, so viewers can tell its type. Delete the folder when done.
    func fetch(_ path: String, name: String, download: Bool = false, firstBytes: Int? = nil) async throws -> URL {
        var req = try request(try url("/api/drive/file", [("path", path), ("download", download ? "1" : nil)]), method: "GET", timeout: 60)
        if let n = firstBytes { req.setValue("bytes=0-\(n - 1)", forHTTPHeaderField: "Range") }
        let tmp: URL, response: URLResponse
        do { (tmp, response) = try await session.download(for: req) }
        catch { throw DriveClient.mapTransport(error) }
        defer { try? FileManager.default.removeItem(at: tmp) }
        guard let http = response as? HTTPURLResponse else { throw DriveError.badReply }
        if !(200..<300).contains(http.statusCode) { _ = try check((try? Data(contentsOf: tmp)) ?? Data(), http) }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("drive-view-\(UUID().uuidString)")
        let safe = name.replacingOccurrences(of: "/", with: "_")
        let out = dir.appendingPathComponent(safe.isEmpty ? "file" : safe)
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: tmp, to: out)
        } catch { throw DriveError(message: "Couldn't save the file.", status: 0) }
        return out
    }

    /// A thumbnail's bytes, or nil (no thumbnail, off the home Wi-Fi, or an error).
    func thumb(_ path: String) async -> Data? {
        await picture(thumbURL(path))
    }

    /// A streamable asset for video and audio, carrying the Bearer header (seeking uses ranges).
    func mediaAsset(_ path: String) -> AVURLAsset? {
        guard let u = fileURL(path) else { return nil }
        let headers = token().map { ["Authorization": "Bearer \($0)"] } ?? [:]
        return AVURLAsset(url: u, options: ["AVURLAssetHTTPHeaderFieldsKey": headers])
    }

    // MARK: - Theatre

    /// Every video in Theatre, part by part. An older hub gives no total, and only the first part.
    func videos() async throws -> [DriveEntry] {
        var out: [DriveEntry] = [], seen = Set<String>(), offset = 0
        while true {
            let part: Matches = try await get("/api/drive/search", [("scope", "theatre"), ("own", "1"), ("q", ""), ("kind", "video"), ("limit", "1000"), ("offset", String(offset))])
            // By path: a file added meanwhile moves the rest along, and one can come twice.
            out += part.entries.filter { seen.insert($0.path).inserted }
            offset += part.entries.count
            if part.entries.isEmpty || offset >= part.total ?? 0 { return out }
        }
    }

    /// Up to `count` bytes of a file from `at` on, and the size of the whole file.
    func bytes(_ path: String, at: Int, count: Int) async throws -> (Data, size: Int) {
        var req = try request(try url("/api/drive/file", [("path", path)]), method: "GET")
        req.setValue("bytes=\(at)-\(at + count - 1)", forHTTPHeaderField: "Range")
        let (data, http) = try await reply(req)
        guard http.statusCode == 206, let size = http.value(forHTTPHeaderField: "Content-Range")?.split(separator: "/").last.flatMap({ Int($0) }) else { throw DriveError.badReply }
        return (data, size)
    }

    /// Something the hub shows by its own path (a confirmation's picture).
    func picture(_ url: URL?) async -> Data? {
        guard let url, let req = authorized(url) else { return nil }
        return try? await run(req)
    }

    func hubURL(_ path: String) -> URL? { path.hasPrefix("/") ? try? url(path) : nil }
    /// A picture as the hub's 1280-wide copy.
    func wideURL(_ path: String) -> URL? { try? url("/api/drive/thumb", [("path", path), ("size", "backdrop")]) }
    /// A film's picture near `second`: small, or wide enough for a whole screen.
    func frameURL(_ path: String, second: Int, whole: Bool = false) -> URL? {
        try? url("/api/drive/frame", [("path", path), ("t", String(second)), ("size", whole ? "screen" : nil)])
    }

    /// `wait`: the hub first asks its AI for new titles, which can take minutes.
    func taste(wait: Bool = false) async throws -> Taste { try await get("/api/drive/taste", [("wait", wait ? "1" : nil)], timeout: wait ? 200 : 30) }

    /// 1 likes it, -1 dislikes it, 0 takes that back.
    func rate(_ id: String, _ rating: Int) async throws -> Taste {
        try decode(try await run(try request(try url("/api/drive/taste"), method: "PUT", body: ["id": id, "rating": rating])))
    }

    func searchWithAi(_ q: String) async throws -> Found {
        try decode(try await run(try request(try url("/api/drive/ai-search"), method: "POST", body: ["q": q], timeout: 200)))
    }

    /// This phone's places in, this person's latest from every device out. A page waits for it, so not for long.
    func places(_ p: Places) async throws -> Places {
        try decode(try await run(try request(try url("/api/drive/places"), method: "PUT", body: ["films": p.films, "series": p.series], timeout: 2.5)))
    }

    /// What to ask before this video, first to last. A hub from before this (404) asks nothing; any other failure is thrown, so the film doesn't start unasked.
    func confirmations(_ path: String) async throws -> [Confirmation] {
        struct Asks: Decodable { var confirmations: [Confirmation]? }
        do {
            let a: Asks = try await get("/api/drive/confirm", [("path", path)])
            return a.confirmations ?? []
        } catch let e as DriveError where e.status == 404 { return [] }
    }

    /// What the player's About shows; nil when the library doesn't list the video, or the hub is from before this.
    func about(_ path: String) async throws -> About? {
        struct Reply: Decodable { var about: About? }
        do {
            let r: Reply = try await get("/api/drive/about", [("path", path)])
            return r.about
        } catch let e as DriveError where e.status == 404 { return nil }
    }

    func confirm(_ path: String, id: String) async throws {
        _ = try await run(try request(try url("/api/drive/confirm"), method: "POST", body: ["path": path, "id": id]))
    }

    // MARK: - Changing files

    func folder(in path: String, name: String) async throws -> String {
        try pathIn(try await run(try request(try url("/api/drive/folder"), method: "POST", body: ["path": path, "name": name])))
    }

    func rename(_ path: String, to name: String) async throws -> String {
        try pathIn(try await run(try request(try url("/api/drive/entry"), method: "PATCH", body: ["path": path, "name": name])))
    }

    func move(_ path: String, to: String) async throws -> String {
        try pathIn(try await run(try request(try url("/api/drive/entry"), method: "PATCH", body: ["path": path, "to": to])))
    }

    func setShared(path: String, on: Bool) async throws {
        _ = try await run(try request(try url("/api/drive/share"), method: "PUT", body: ["path": path, "shared": on]))
    }

    func delete(_ path: String) async throws {
        _ = try await run(try request(try url("/api/drive/entry"), method: "DELETE", body: ["path": path]))
    }

    // MARK: - Upload

    /// The byte ranges still to send, each at most `chunk` long.
    static func plan(size: Int64, chunk: Int64, from: Int64 = 0) -> [Range<Int64>] {
        guard chunk > 0 else { return [] }
        return stride(from: from, to: size, by: Int(chunk)).map { $0..<min($0 + chunk, size) }
    }

    /// Upload a local file into `dir`. Sliced into the hub's chunk size, one temp slice at a
    /// time, so a big video is never in memory.
    func upload(file: URL, dir: String, onProgress: @escaping @Sendable (Int64) -> Void) async throws {
        let size: Int64
        do {
            // An unknown size must never turn into an empty upload.
            guard let n = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize else { throw DriveError(message: "Can't read that file.", status: 0) }
            size = Int64(n)
        } catch let e as DriveError { throw e } catch { throw DriveError(message: "Can't read that file.", status: 0) }
        let handle: FileHandle
        do { handle = try FileHandle(forReadingFrom: file) } catch { throw DriveError(message: "Can't read that file.", status: 0) }
        defer { try? handle.close() }
        let grace = await BackgroundGrace.begin()
        defer { Task { await grace.end() } }
        try await uploadSlices(name: file.lastPathComponent, size: size, dir: dir, slice: { offset, length in
            try DriveClient.writeSlice(from: handle, offset: offset, length: length)
        }, onProgress: onProgress)
    }

    /// Copy `length` bytes at `offset` into a temp file, 1 MiB at a time.
    static func writeSlice(from handle: FileHandle, offset: Int64, length: Int64) throws -> URL {
        let out = FileManager.default.temporaryDirectory.appendingPathComponent("drive-slice-\(UUID().uuidString)")
        guard FileManager.default.createFile(atPath: out.path, contents: nil) else { throw DriveError(message: "Can't prepare the upload.", status: 0) }
        do {
            let w = try FileHandle(forWritingTo: out)
            defer { try? w.close() }
            try handle.seek(toOffset: UInt64(offset))
            var left = length
            while left > 0 {
                guard let part = try handle.read(upToCount: Int(min(1 << 20, left))), !part.isEmpty else { throw DriveError(message: "File ended early", status: 0) }
                try w.write(contentsOf: part)
                left -= Int64(part.count)
            }
        } catch { try? FileManager.default.removeItem(at: out); throw error }
        return out
    }

    /// Delete slices, viewer copies and picked photos a killed app left behind. Call once at launch.
    static func sweepSlices() {
        let dir = FileManager.default.temporaryDirectory
        let names = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        for n in names where ["drive-slice-", "drive-view-", "drive-pick-"].contains(where: n.hasPrefix) { try? FileManager.default.removeItem(at: dir.appendingPathComponent(n)) }
    }

    /// Wait (up to ~10 s) for the LAN address to be known again, e.g. while it is re-probed
    /// after a network change.
    private func waitForBase(_ pause: (UInt64) async -> Void) async throws {
        for _ in 0..<40 {
            if dead.value { throw CancellationError() }
            if base() != nil { return }
            await pause(250)
        }
        if dead.value { throw CancellationError() }
        if base() == nil { throw DriveError.offLan }
    }

    /// A failed chunk is retried 3 times, first asking the hub where its copy ends (a failure
    /// of that question counts as one more failure). A 404 from it means the hub may have
    /// finished the file, so we stop and say we couldn't confirm.
    func uploadSlices(name: String, size: Int64, dir: String, slice: (Int64, Int64) throws -> URL,
                      onProgress: @escaping @Sendable (Int64) -> Void,
                      pause: (UInt64) async -> Void = { try? await Task.sleep(nanoseconds: $0 * 1_000_000) }) async throws {
        struct Started: Decodable { var uploadId: String; var chunkSize: Int64; var offset: Int64? }
        struct Offset: Decodable { var offset: Int64 }
        struct Sent: Decodable { var done: Bool?; var offset: Int64? }
        running.update { $0 += 1 }
        defer { running.update { $0 -= 1 } }

        func sane(_ o: Int64) throws -> Int64 {
            guard o >= 0, o <= size else { throw DriveError.badReply }
            return o
        }

        var failures = 0
        var started: Started?
        var offset: Int64 = 0
        var needStatus = false
        var steps = 0
        var cap = 50 // widened once the chunk size is known
        // An empty file still needs one (empty) PUT to finish.
        while true {
            steps += 1
            if steps > cap { throw DriveError.badReply }
            // Outside the retries: after one full wait with no LAN address we are off the home Wi-Fi.
            try await waitForBase(pause)
            do {
                if dead.value { throw CancellationError() }
                guard let st = started else {
                    let body = try await run(try request(try url("/api/drive/upload"), method: "POST", body: ["dir": dir, "name": name, "size": size]))
                    guard let st = try? JSONDecoder().decode(Started.self, from: body), st.chunkSize > 0 else { throw DriveError.badReply }
                    started = st
                    offset = try sane(st.offset ?? 0)
                    cap = Int(size / st.chunkSize + 2) * 5 + 20
                    continue
                }
                if needStatus {
                    let body = try await run(try request(try url("/api/drive/upload/\(st.uploadId)"), method: "GET"))
                    guard let o = try? JSONDecoder().decode(Offset.self, from: body) else { throw DriveError.badReply }
                    offset = try sane(o.offset)
                    needStatus = false
                    continue
                }
                let end = min(size, offset + st.chunkSize)
                let part = try slice(offset, end - offset)
                defer { try? FileManager.default.removeItem(at: part) }
                var req = try request(try url("/api/drive/upload/\(st.uploadId)", [("offset", String(offset))]), method: "PUT", timeout: 120)
                req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
                let base = offset
                let (data, http): (Data, HTTPURLResponse)
                do { (data, http) = try await sender.put(req, file: part) { onProgress(base + $0) } }
                catch { throw DriveClient.mapTransport(error) }
                let reply = try check(data, http)
                guard let sent = try? JSONDecoder().decode(Sent.self, from: reply) else { throw DriveError.badReply }
                failures = 0
                if sent.done == true { break }
                offset = try sane(sent.offset ?? end)
            } catch {
                if error is CancellationError { throw error }
                // Anything else (a slice that couldn't be read, say) goes through the same retries.
                let e = (error as? DriveError) ?? DriveError(message: "Can't read that file.", status: 0)
                if needStatus && e.status == 404 { throw DriveError(message: driveUnconfirmed, status: 404) }
                let fatal = e.code == "badReply" || ((400..<500).contains(e.status) && !e.local && e.status != 409 && e.status != 413)
                failures += 1
                if fatal || failures > 3 { throw e }
                await pause(500 << UInt64(failures - 1))
                needStatus = started != nil
            }
        }
        onProgress(size)
    }
}

/// Keeps the app running for a while after it goes to the background, so the upload loop
/// can carry on between chunks. The chunk in flight rides on the background URLSession.
@MainActor
final class BackgroundGrace {
    private var id = UIBackgroundTaskIdentifier.invalid

    static func begin() -> BackgroundGrace {
        let g = BackgroundGrace()
        g.id = UIApplication.shared.beginBackgroundTask(withName: "drive-upload") { [g] in g.end() }
        return g
    }

    func end() {
        guard id != .invalid else { return }
        UIApplication.shared.endBackgroundTask(id)
        id = .invalid
    }
}
