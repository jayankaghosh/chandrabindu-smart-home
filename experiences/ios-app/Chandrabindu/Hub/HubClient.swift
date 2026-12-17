import Foundation

enum HubError: LocalizedError, Equatable {
    case unreachable
    case unauthorized
    case server(Int, String)
    case badResponse

    var errorDescription: String? {
        switch self {
        case .unreachable: return "Can't reach your home hub."
        case .unauthorized: return "Your session has expired. Please sign in again."
        case .server(_, let message): return message
        case .badResponse: return "Unexpected response from the hub."
        }
    }
}

/// What answered at an address.
enum Probe {
    case hub(Metadata)
    case notHub
    case unreachable
}

/// Talks to the hub's REST API with the Bearer token native clients get from
/// /api/auth/login. Cookies stay on (shared storage) because a room unlock is
/// recorded in the `shc_unlocks` cookie, which later commands must carry.
final class HubClient: @unchecked Sendable {
    private(set) var base: String
    var token: String?
    private let session: URLSession
    private let streamSession: URLSession
    /// Asks "who are you?" before the answer decides whether this hub may see our
    /// credentials, so it carries no cookies at all (cookies match by host, not port).
    private let probeSession: URLSession
    var probeConfiguration: URLSessionConfiguration { probeSession.configuration }

    static let expectedName = "Chandrabindu Smart Home"

    init(base: String, configuration: URLSessionConfiguration = .default) {
        self.base = HubClient.normalize(base)

        let c = configuration.copy() as! URLSessionConfiguration
        c.timeoutIntervalForRequest = 15
        c.waitsForConnectivity = false
        c.httpCookieStorage = .shared
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        session = URLSession(configuration: c)

        // The event stream idles between messages; the gateway pings every 20s.
        let s = configuration.copy() as! URLSessionConfiguration
        s.timeoutIntervalForRequest = 90
        s.timeoutIntervalForResource = 60 * 60 * 24 * 7
        s.httpCookieStorage = .shared
        s.requestCachePolicy = .reloadIgnoringLocalCacheData
        streamSession = URLSession(configuration: s)

        let p = configuration.copy() as! URLSessionConfiguration
        p.httpCookieStorage = nil
        p.httpShouldSetCookies = false
        p.requestCachePolicy = .reloadIgnoringLocalCacheData
        probeSession = URLSession(configuration: p)
        HubClient.dropSessionCookie()
    }

    /// The hub also sets the Bearer token as the `shc_session` cookie (for browsers). We
    /// authenticate with the header only and keep the token in the Keychain, so the cookie
    /// is dropped: otherwise any server later found at the same host would receive it.
    /// `shc_unlocks` (room unlocks) stays.
    static func dropSessionCookie() {
        let jar = HTTPCookieStorage.shared
        jar.cookies?.filter { $0.name == "shc_session" }.forEach(jar.deleteCookie)
    }

    static func normalize(_ raw: String) -> String {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if !s.lowercased().hasPrefix("http://") && !s.lowercased().hasPrefix("https://") { s = "http://" + s }
        while s.hasSuffix("/") { s.removeLast() }
        return s
    }

    func setBase(_ raw: String) { base = HubClient.normalize(raw) }

    var host: String { URL(string: base)?.host ?? base }

    func request(_ path: String, method: String, body: [String: Any]?, timeout: TimeInterval) throws -> URLRequest {
        guard let url = URL(string: base + path) else { throw HubError.badResponse }
        var r = URLRequest(url: url, timeoutInterval: timeout)
        r.httpMethod = method
        r.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            r.httpBody = try JSONSerialization.data(withJSONObject: body)
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return r
    }

    private static func mapTransport(_ error: Error) -> Error {
        if error is CancellationError { return error }
        if let u = error as? URLError, u.code == .cancelled { return CancellationError() }
        return HubError.unreachable
    }

    @discardableResult
    func send(_ path: String, method: String = "POST", body: [String: Any]? = nil, timeout: TimeInterval = 25) async throws -> Data {
        try await perform(try request(path, method: method, body: body, timeout: timeout))
    }

    private func raw(_ req: URLRequest) async throws -> (Data, URLResponse) {
        let data: Data
        let response: URLResponse
        do { (data, response) = try await session.data(for: req) } catch { throw HubClient.mapTransport(error) }
        HubClient.dropSessionCookie()
        guard let http = response as? HTTPURLResponse else { throw HubError.badResponse }
        if http.statusCode == 401 { throw HubError.unauthorized }
        guard (200..<300).contains(http.statusCode) else {
            let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error
            throw HubError.server(http.statusCode, message ?? "Request failed (\(http.statusCode))")
        }
        return (data, response)
    }

    private func perform(_ req: URLRequest) async throws -> Data {
        try await raw(req).0
    }

    func get<T: Decodable>(_ path: String, timeout: TimeInterval = 15) async throws -> T {
        try decode(try await send(path, method: "GET", timeout: timeout))
    }

    func call<T: Decodable>(_ path: String, method: String = "POST", body: [String: Any]? = nil, timeout: TimeInterval = 25) async throws -> T {
        try decode(try await send(path, method: method, body: body, timeout: timeout))
    }

    private func decode<T: Decodable>(_ data: Data) throws -> T {
        do { return try JSONDecoder().decode(T.self, from: data) } catch { throw HubError.badResponse }
    }

    /// Is the hub there, and is it really our hub (not some other box at that
    /// address)? Never carries the token: the answer decides whether it may.
    func probe() async -> Probe {
        guard let url = URL(string: base + "/api/metadata") else { return .unreachable }
        var req = URLRequest(url: url, timeoutInterval: 3)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        do {
            let (data, response) = try await probeSession.data(for: req)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200,
                  let meta = try? JSONDecoder().decode(Metadata.self, from: data),
                  meta.name == HubClient.expectedName else { return .notHub }
            return .hub(meta)
        } catch {
            return .unreachable
        }
    }

    /// multipart/form-data upload (restore, screensaver images).
    @discardableResult
    func upload(_ path: String, fileField: String, data: Data, filename: String, mime: String,
                extra: [String: String] = [:], timeout: TimeInterval = 120) async throws -> Data {
        var req = try request(path, method: "POST", body: nil, timeout: timeout)
        let boundary = "cnbdu-\(UUID().uuidString)"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        var body = Data()
        func line(_ s: String) { body.append(Data((s + "\r\n").utf8)) }
        for (k, v) in extra {
            line("--\(boundary)"); line("Content-Disposition: form-data; name=\"\(k)\""); line(""); line(v)
        }
        line("--\(boundary)")
        line("Content-Disposition: form-data; name=\"\(fileField)\"; filename=\"\(filename)\"")
        line("Content-Type: \(mime)"); line("")
        body.append(data); line("")
        line("--\(boundary)--")
        req.httpBody = body
        return try await perform(req)
    }

    /// Change your own password. The hub re-issues the session only as the shc_session cookie
    /// (every older token for the account is now stale), so hand that value back to be stored.
    func changePassword(current: String, new: String) async throws -> String? {
        let req = try request("/api/auth/password", method: "POST", body: ["currentPassword": current, "newPassword": new], timeout: 15)
        let (_, response) = try await raw(req)
        guard let http = response as? HTTPURLResponse, let url = http.url,
              let fields = http.allHeaderFields as? [String: String] else { return nil }
        return HTTPCookie.cookies(withResponseHeaderFields: fields, for: url).first { $0.name == "shc_session" }?.value
    }

    /// Raw POST body (item import).
    @discardableResult
    func sendRaw(_ path: String, data: Data, contentType: String = "application/json", timeout: TimeInterval = 60) async throws -> Data {
        var req = try request(path, method: "POST", body: nil, timeout: timeout)
        req.httpBody = data
        req.setValue(contentType, forHTTPHeaderField: "Content-Type")
        return try await perform(req)
    }

    /// GET that returns the bytes and the server's suggested file name.
    func download(_ path: String, timeout: TimeInterval = 60) async throws -> (Data, String?) {
        let req = try request(path, method: "GET", body: nil, timeout: timeout)
        let (data, response) = try await raw(req)
        let disposition = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition") ?? ""
        let name = disposition.range(of: #"filename="?([^";]+)"?"#, options: .regularExpression)
            .map { String(disposition[$0]).replacingOccurrences(of: "filename=", with: "").replacingOccurrences(of: "\"", with: "") }
        return (data, name)
    }

    var cookieStorage: HTTPCookieStorage? { session.configuration.httpCookieStorage }

    /// Streams /api/events until it ends or fails. Returns false (immediately)
    /// when the hub has no live stream (no device gateway, HTTP 204).
    func streamEvents(_ onEvent: @escaping @Sendable (String, Data) async -> Void) async throws -> Bool {
        var req = try request("/api/events", method: "GET", body: nil, timeout: 90)
        req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        let bytes: URLSession.AsyncBytes
        let response: URLResponse
        do { (bytes, response) = try await streamSession.bytes(for: req) } catch { throw HubClient.mapTransport(error) }
        guard let http = response as? HTTPURLResponse else { throw HubError.badResponse }
        if http.statusCode == 204 { return false }
        if http.statusCode == 401 { throw HubError.unauthorized }
        guard http.statusCode == 200 else { throw HubError.server(http.statusCode, "Event stream failed") }

        // The gateway writes `event: <name>` then a single-line `data: <json>`,
        // so each data line is a complete message.
        var event = "message"
        do {
            for try await line in bytes.lines {
                if line.hasPrefix(":") { continue }
                if line.hasPrefix("event:") {
                    event = String(line.dropFirst(6)).trimmingCharacters(in: .whitespaces)
                } else if line.hasPrefix("data:") {
                    let payload = String(line.dropFirst(5)).trimmingCharacters(in: .whitespaces)
                    await onEvent(event, Data(payload.utf8))
                    event = "message"
                }
            }
        } catch {
            throw HubClient.mapTransport(error)
        }
        throw HubError.unreachable // the stream ended; caller reconnects
    }
}
