import Foundation

/// `status` 0 = no answer from the hub. `code` is the hub's `error` string.
struct ShareError: LocalizedError, Equatable {
    var status: Int
    var code: String?
    var expected: Int?
    var errorDescription: String? { code ?? "Can't reach your home hub." }
    static let offLan = ShareError(status: 403, code: "lanOnly")
}

enum ShareRole: String { case send, receive }

struct ShareHello: Decodable, Equatable {
    var peerId: String
    var peerToken: String
    var name: String
    var guest: Bool
}

struct SharePeer: Decodable, Equatable, Identifiable {
    var peerId: String
    var name: String
    var device: String
    var guest: Bool
    var id: String { peerId }
}

/// The hub's /api/share routes, spoken only to its probed LAN address (nil off the home
/// Wi-Fi: every call then fails as lanOnly without sending anything). Bearer token, no cookies.
final class ShareClient: @unchecked Sendable {
    private let base: URL?
    private let token: String?
    private let session: URLSession

    init(base: URL?, token: String?, configuration: URLSessionConfiguration = .ephemeral) {
        self.base = base
        self.token = token
        let c = configuration.copy() as! URLSessionConfiguration
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        c.timeoutIntervalForRequest = 60 // relay waits up to 25 s; events send a keep-alive every 20 s
        c.timeoutIntervalForResource = 7 * 24 * 3600
        session = URLSession(configuration: c)
    }

    private func request(_ path: String, _ query: [String: String] = [:], method: String, body: [String: Any]? = nil) throws -> URLRequest {
        guard let base, var parts = URLComponents(url: base, resolvingAgainstBaseURL: false) else { throw ShareError.offLan }
        parts.path = path
        parts.queryItems = query.isEmpty ? nil : query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        guard let u = parts.url else { throw ShareError.offLan }
        var r = URLRequest(url: u)
        r.httpMethod = method
        if let token { r.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            r.httpBody = try JSONSerialization.data(withJSONObject: body)
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return r
    }

    private func run(_ r: URLRequest, body: Data? = nil) async throws -> (Data, Int) {
        let data: Data, response: URLResponse
        do {
            if let body { (data, response) = try await session.upload(for: r, from: body) }
            else { (data, response) = try await session.data(for: r) }
        } catch {
            if error is CancellationError || (error as? URLError)?.code == .cancelled { throw CancellationError() }
            throw ShareError(status: 0)
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if (200..<300).contains(status) { return (data, status) }
        let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        throw ShareError(status: status, code: o["error"] as? String, expected: (o["expected"] as? NSNumber)?.intValue)
    }

    func hello(role: ShareRole, device: String) async throws -> ShareHello {
        let (data, _) = try await run(try request("/api/share/hello", method: "POST", body: ["role": role.rawValue, "device": device]))
        guard let h = try? JSONDecoder().decode(ShareHello.self, from: data) else { throw ShareError(status: 0, code: "badReply") }
        return h
    }

    func signal(_ me: ShareHello, to: String, type: String, data: [String: Any] = [:]) async throws {
        _ = try await run(try request("/api/share/signal", method: "POST",
                                      body: ["peerId": me.peerId, "peerToken": me.peerToken, "to": to, "type": type, "data": data]))
    }

    func bye(_ me: ShareHello) async throws {
        _ = try await run(try request("/api/share/bye", method: "POST", body: ["peerId": me.peerId, "peerToken": me.peerToken]))
    }

    func relayPut(_ me: ShareHello, to: String, file: String, seq: Int, bytes: Data) async throws {
        var r = try request("/api/share/relay", ["peerId": me.peerId, "peerToken": me.peerToken, "to": to, "file": file, "seq": String(seq)], method: "PUT")
        r.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        _ = try await run(r, body: bytes)
    }

    /// A piece, or nil when none arrived within the hub's wait (204).
    func relayGet(_ me: ShareHello, from: String, file: String, seq: Int) async throws -> Data? {
        let r = try request("/api/share/relay", ["peerId": me.peerId, "peerToken": me.peerToken, "from": from, "file": file, "seq": String(seq)], method: "GET")
        let (data, status) = try await run(r)
        return status == 204 ? nil : data
    }

    /// Streams /api/share/events until it ends (throws; the caller reconnects).
    func events(_ me: ShareHello, _ onEvent: @escaping @MainActor (String, Data) -> Void) async throws {
        var r = try request("/api/share/events", ["peerId": me.peerId, "peerToken": me.peerToken], method: "GET")
        r.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        let bytes: URLSession.AsyncBytes, response: URLResponse
        do { (bytes, response) = try await session.bytes(for: r) } catch { throw ShareError(status: 0) }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == 200 else { throw ShareError(status: status, code: status == 401 ? "badPeer" : nil) }
        // The hub writes `event: <name>` then one `data: <json>` line.
        var event = "message"
        do {
            for try await line in bytes.lines {
                if line.hasPrefix("event:") { event = line.dropFirst(6).trimmingCharacters(in: .whitespaces) }
                else if line.hasPrefix("data:") {
                    await onEvent(event, Data(line.dropFirst(5).trimmingCharacters(in: .whitespaces).utf8))
                    event = "message"
                }
            }
        } catch { if error is CancellationError { throw error } }
        throw ShareError(status: 0)
    }
}
