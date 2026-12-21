import Foundation

let driveUnconfirmed = "Couldn't confirm the upload. Check the folder before trying again."

/// `status` 0 = no answer from the hub. `code` is the hub's `error` string.
struct DriveError: LocalizedError, Equatable {
    var message: String
    var status: Int
    var code: String?
    var lanUrl: String?
    var offset: Int64?

    var errorDescription: String? { message }
    /// Off the home Wi-Fi (the hub says so, or we have no LAN address to ask).
    var lanOnly: Bool { status == 403 && code == "lanOnly" }
    var notConnected: Bool { status == 503 }

    static let offLan = DriveError(message: "Connect to your home Wi-Fi to use the drive.", status: 403, code: "lanOnly")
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
        guard let base = base(), var parts = URLComponents(url: base, resolvingAgainstBaseURL: false) else { throw DriveError.offLan }
        parts.path = path
        let items = query.compactMap { k, v in v.map { URLQueryItem(name: k, value: $0) } }
        parts.queryItems = items.isEmpty ? nil : items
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

    private func run(_ req: URLRequest) async throws -> Data {
        let data: Data, response: URLResponse
        do { (data, response) = try await session.data(for: req) }
        catch { throw DriveClient.mapTransport(error) }
        guard let http = response as? HTTPURLResponse else { throw DriveError(message: "Unexpected response from the hub.", status: 0) }
        return try check(data, http)
    }

    static func mapTransport(_ error: Error) -> Error {
        if error is CancellationError || error is DriveError { return error }
        if let u = error as? URLError, u.code == .cancelled { return CancellationError() }
        return DriveError(message: "Can't reach your home hub.", status: 0)
    }

    private func get<T: Decodable>(_ path: String, _ q: [(String, String?)] = []) async throws -> T {
        let data = try await run(try request(try url(path, q), method: "GET"))
        do { return try JSONDecoder().decode(T.self, from: data) }
        catch { throw DriveError(message: "Unexpected response from the hub.", status: 0) }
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

    private struct Found: Decodable { var entries: [DriveEntry] = [] }

    func search(_ q: String, scope: String, kind: String? = nil) async throws -> [DriveEntry] {
        let f: Found = try await get("/api/drive/search", [("scope", scope), ("q", q), ("kind", kind == "all" ? nil : kind)])
        return f.entries
    }

    /// Null off the home Wi-Fi. Fetch with the Bearer token (the hub has no signed links).
    func fileURL(_ path: String, download: Bool = false) -> URL? {
        try? url("/api/drive/file", [("path", path), ("download", download ? "1" : nil)])
    }

    func thumbURL(_ path: String) -> URL? { try? url("/api/drive/thumb", [("path", path)]) }

    /// A request for a file or thumbnail URL, with the token.
    func authorized(_ u: URL) -> URLRequest? { try? request(u, method: "GET", timeout: 60) }

    func folder(in path: String, name: String) async throws -> String {
        try pathIn(try await run(try request(try url("/api/drive/folder"), method: "POST", body: ["path": path, "name": name])))
    }

    func rename(_ path: String, to name: String) async throws -> String {
        try pathIn(try await run(try request(try url("/api/drive/entry"), method: "PATCH", body: ["path": path, "name": name])))
    }

    func move(_ path: String, to: String) async throws -> String {
        try pathIn(try await run(try request(try url("/api/drive/entry"), method: "PATCH", body: ["path": path, "to": to])))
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

    /// A failed chunk is retried 3 times, first asking the hub where its copy ends. A 404
    /// from that question means the hub may have finished the file, so we stop and say we
    /// couldn't confirm.
    func uploadSlices(name: String, size: Int64, dir: String, slice: (Int64, Int64) throws -> URL,
                      onProgress: @escaping @Sendable (Int64) -> Void,
                      pause: (UInt64) async -> Void = { try? await Task.sleep(nanoseconds: $0 * 1_000_000) }) async throws {
        struct Started: Decodable { var uploadId: String; var chunkSize: Int64; var offset: Int64? }
        struct Offset: Decodable { var offset: Int64 }
        struct Sent: Decodable { var done: Bool?; var offset: Int64? }

        let started = try JSONDecoder().decode(Started.self, from: try await run(
            try request(try url("/api/drive/upload"), method: "POST", body: ["dir": dir, "name": name, "size": size])))
        var offset = started.offset ?? 0
        var failures = 0
        // An empty file still needs one (empty) PUT to finish.
        while true {
            let end = min(size, offset + started.chunkSize)
            do {
                let part = try slice(offset, end - offset)
                defer { try? FileManager.default.removeItem(at: part) }
                var req = try request(try url("/api/drive/upload/\(started.uploadId)", [("offset", String(offset))]), method: "PUT", timeout: 120)
                req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
                let base = offset
                let (data, http): (Data, HTTPURLResponse)
                do { (data, http) = try await sender.put(req, file: part) { onProgress(base + $0) } }
                catch { throw DriveClient.mapTransport(error) }
                let body = try check(data, http)
                guard let sent = try? JSONDecoder().decode(Sent.self, from: body)
                else { throw DriveError(message: "Unexpected response from the hub.", status: 0) }
                failures = 0
                if sent.done == true { break }
                offset = sent.offset ?? end
            } catch let e as DriveError {
                let fatal = (400..<500).contains(e.status) && e.status != 409 && e.status != 413
                failures += 1
                if fatal || failures > 3 { throw e }
                await pause(500 << UInt64(failures - 1))
                do {
                    offset = try JSONDecoder().decode(Offset.self, from: try await run(
                        try request(try url("/api/drive/upload/\(started.uploadId)"), method: "GET"))).offset
                } catch let s as DriveError {
                    if s.status == 404 { throw DriveError(message: driveUnconfirmed, status: 404) }
                    throw s
                }
            }
        }
        onProgress(size)
    }
}
