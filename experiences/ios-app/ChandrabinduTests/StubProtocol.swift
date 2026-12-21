import Foundation

/// Serves canned responses for any request, keyed by URL path.
final class StubProtocol: URLProtocol {
    struct Reply { var status: Int; var body: String; var headers: [String: String] = [:] }
    nonisolated(unsafe) static var replies: [String: Reply] = [:]
    /// Replies served once each, in order, before `replies` (for a path that is hit repeatedly).
    nonisolated(unsafe) static var queued: [String: [Reply]] = [:]
    nonisolated(unsafe) static var failAll = false
    nonisolated(unsafe) static var seen: [URLRequest] = []

    /// The JSON body a request carried (URLSession moves it to a stream).
    static func body(_ r: URLRequest?) -> [String: Any] {
        guard let r else { return [:] }
        var data = r.httpBody ?? Data()
        if data.isEmpty, let s = r.httpBodyStream {
            s.open(); defer { s.close() }
            var buf = [UInt8](repeating: 0, count: 4096)
            while s.hasBytesAvailable { let n = s.read(&buf, maxLength: buf.count); if n <= 0 { break }; data.append(buf, count: n) }
        }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }

    static func lastBody(_ path: String) -> [String: Any] { body(seen.last { $0.url?.path == path }) }

    static func reset() { replies = [:]; queued = [:]; failAll = false; seen = [] }

    static var configuration: URLSessionConfiguration {
        let c = URLSessionConfiguration.ephemeral
        c.protocolClasses = [StubProtocol.self]
        return c
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        Self.seen.append(request)
        if Self.failAll {
            client?.urlProtocol(self, didFailWithError: URLError(.cannotConnectToHost)); return
        }
        let path = request.url?.path ?? ""
        let next = Self.queued[path]?.first
        if next != nil { Self.queued[path]?.removeFirst() }
        let reply = next ?? Self.replies[path] ?? Reply(status: 404, body: #"{"error":"Not found"}"#)
        let resp = HTTPURLResponse(url: request.url!, statusCode: reply.status, httpVersion: nil,
                                   headerFields: ["Content-Type": "application/json"].merging(reply.headers) { $1 })!
        client?.urlProtocol(self, didReceive: resp, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(reply.body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}
}
