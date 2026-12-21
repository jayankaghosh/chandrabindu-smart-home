import Foundation

/// Nearby Share's peer protocol, the same on every client (components/share/shareProtocol.ts).

/// A control message on the `ctl` channel (or a `ctl` signal in relay mode).
enum Ctl: Equatable {
    case offer(id: String, name: String, size: Int64, mime: String)
    case accept(String), done(String), received(String), cancel(String)
    case close
}

enum ShareLimits {
    static let chunk = 65536
    static let highWater: UInt64 = 4194304
    static let lowWater: UInt64 = 1048576
    static let maxInFlight = 3
    static let relayPiece = 1048576
    static let connectTimeout: Duration = .seconds(10)
    /// How long an unexpected ctl close waits for a close or bye before it counts as the partner leaving.
    static let closeGrace: Duration = .seconds(2)
    static let maxCtl = 4096
}

func encodeCtl(_ m: Ctl) -> String {
    let o: [String: Any]
    switch m {
    case .offer(let id, let name, let size, let mime): o = ["t": "offer", "id": id, "name": name, "size": size, "mime": mime]
    case .accept(let id): o = ["t": "accept", "id": id]
    case .done(let id): o = ["t": "done", "id": id]
    case .received(let id): o = ["t": "received", "id": id]
    case .cancel(let id): o = ["t": "cancel", "id": id]
    case .close: o = ["t": "close"]
    }
    let data = (try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys, .withoutEscapingSlashes])) ?? Data()
    return String(decoding: data, as: UTF8.self)
}

/// nil for bad JSON, an unknown `t`, missing fields, a bad id or more than 4096 bytes.
func parseCtl(_ s: String) -> Ctl? {
    guard s.utf8.count <= ShareLimits.maxCtl,
          let o = (try? JSONSerialization.jsonObject(with: Data(s.utf8))) as? [String: Any],
          let t = o["t"] as? String else { return nil }
    if t == "close" { return .close }
    // The id becomes a temp file name, so it must be exactly what the protocol allows.
    guard let id = o["id"] as? String, id.count == 12, id.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }) else { return nil }
    switch t {
    case "offer":
        guard let name = o["name"] as? String, name.count <= 255, let mime = o["mime"] as? String,
              let n = o["size"] as? NSNumber, CFNumberIsFloatType(n) == false, n.int64Value >= 0 else { return nil }
        return .offer(id: id, name: name, size: n.int64Value, mime: mime)
    case "accept": return .accept(id)
    case "done": return .done(id)
    case "received": return .received(id)
    case "cancel": return .cancel(id)
    default: return nil
    }
}

func newFileId() -> String {
    let chars = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
    return String((0..<12).map { _ in chars.randomElement()! })
}

func sliceRanges(size: Int64, step: Int) -> [Range<Int64>] {
    guard step > 0, size > 0 else { return [] }
    return stride(from: Int64(0), to: size, by: step).map { $0..<min($0 + Int64(step), size) }
}

/// Counts a file's bytes as they arrive; more than `size` is refused.
struct Incoming {
    let size: Int64
    private(set) var got: Int64 = 0
    init(size: Int64) { self.size = size }
    mutating func add(_ n: Int) -> Bool {
        got += Int64(n)
        return got <= size
    }
    var complete: Bool { got == size }
}

/// Replace `/ \ :` and control characters, strip leading dots and spaces, cut to 200
/// characters keeping the extension, `file` when empty, `name (2).ext` on a clash.
func cleanFileName(_ name: String, taken: Set<String>) -> String {
    var s = String(String.UnicodeScalarView(name.unicodeScalars.map {
        "/\\:".unicodeScalars.contains($0) || $0.properties.generalCategory == .control ? "_" : $0
    }))
    while let f = s.first, f == "." || f == " " { s.removeFirst() }
    if s.isEmpty { s = "file" }
    // A suffix over 20 characters is not an extension.
    let dot = s.lastIndex(of: ".").flatMap { $0 == s.startIndex || s.distance(from: $0, to: s.endIndex) > 20 ? nil : $0 }
    var stem = dot.map { String(s[..<$0]) } ?? s
    let ext = dot.map { String(s[$0...]) } ?? ""
    if stem.count + ext.count > 200 { stem = String(stem.prefix(max(1, 200 - ext.count))) }
    var out = stem + ext
    var n = 2
    while taken.contains(out) { out = "\(stem) (\(n))\(ext)"; n += 1 }
    return out
}

/// At most `max` UTF-16 units (what a browser's `name.length` counts), never splitting a character.
func utf16Prefix(_ s: String, _ max: Int) -> String {
    var out = s
    while out.utf16.count > max { out.removeLast() }
    return out
}

func shouldPause(buffered: UInt64) -> Bool { buffered > ShareLimits.highWater }

/// What a waiting sender sees when the request ends without a connection.
func pendingCopy(name: String, reason: String) -> String {
    switch reason {
    case "busy": return "\(name) is receiving from someone else"
    case "timeout": return "\(name) didn't answer"
    default: return "\(name) declined"
    }
}

/// Bytes over the last 2 seconds, per second.
struct ShareSpeed {
    private var marks: [(at: TimeInterval, bytes: Int64)] = []
    mutating func add(_ bytes: Int64, at now: TimeInterval) {
        marks.append((now, bytes))
        marks.removeAll { now - $0.at > 2 }
    }
    func perSecond(at now: TimeInterval) -> Int64 {
        marks.filter { now - $0.at <= 2 }.reduce(0) { $0 + $1.bytes } / 2
    }
}
