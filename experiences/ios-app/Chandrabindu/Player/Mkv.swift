import Foundation

/// Not a film this app can play.
struct FilmUnsupported: Error, Equatable {
    var why: String
    init(_ why: String) { self.why = why }
}

/// Reads an MKV in pieces: what is in it (tracks, length, where the keyframes are), then its frames as the bytes arrive
/// (the TV app's mkv.ts). AVPlayer can't open this kind of file. Every size comes from the file, so each is checked before it is used.
struct MkvFilm {
    struct Track: Equatable {
        enum Kind { case video, audio, text }
        var no: Int
        var kind: Kind
        var codec: String
        /// What the decoder must know before the first frame.
        var setup: [UInt8]
        /// Milliseconds a frame lasts; 0 when the file doesn't say.
        var frameMs: Double
        var width: Int
        var height: Int
        var rate: Double
        var channels: Int
        var lang: String?
        var name: String
        var preferred: Bool
        /// Bytes every frame starts with, left out of the file to save room.
        var prefix: [UInt8]
    }

    var durationMs: Double
    /// Milliseconds a timestamp tick lasts.
    var tickMs: Double
    var tracks: [Track]
    /// Keyframes: when, and the file offset of their cluster.
    var cues: [(ms: Double, at: Int)]
    /// Where the frames end.
    var end: Int

    var video: Track { tracks.first { $0.kind == .video }! }

    typealias Read = (_ at: Int, _ count: Int) async throws -> [UInt8]
    static let head = 64 << 10

    /// Two or three small reads, wherever the file's index is kept.
    static func open(size: Int, read: Read) async throws -> MkvFilm {
        var window = try await read(0, head), windowAt = 0
        func load(_ at: Int, _ n: Int) async throws -> ArraySlice<UInt8> {
            if at < windowAt || at + n > windowAt + window.count {
                window = try await read(at, max(n, head))
                windowAt = at
            }
            let from = at - windowAt
            guard from + n <= window.count else { throw FilmUnsupported("cut short") }
            return window[from..<(from + n)]
        }
        func header(_ at: Int) async throws -> Ebml.Element {
            guard at < size, let e = try Ebml.element(try await load(at, min(12, size - at))) else { throw FilmUnsupported("cut short") }
            return e
        }
        func body(_ at: Int, _ e: Ebml.Element) async throws -> ArraySlice<UInt8> {
            guard let n = e.size, n <= Ebml.most, at + e.head + n <= size else { throw FilmUnsupported("bad size") }
            return try await load(at + e.head, n)
        }

        let top = try await header(0)
        guard top.id == 0x1A45DFA3, let topSize = top.size, topSize < size else { throw FilmUnsupported("not an MKV") }
        let segmentAt = top.head + topSize
        let segment = try await header(segmentAt)
        guard segment.id == 0x18538067 else { throw FilmUnsupported("no segment") }
        let base = segmentAt + segment.head
        let end = segment.size.map { min(base + $0, size) } ?? size

        var info: [Int: ArraySlice<UInt8>]?, tracks: [Track]?, cues: [(id: Int, data: ArraySlice<UInt8>)]?
        var seek: [Int: Int] = [:]
        func take(_ at: Int, _ e: Ebml.Element) async throws {
            switch e.id {
            case 0x114D9B74:
                for kid in try Ebml.children(try await body(at, e)) where kid.id == 0x4DBB {
                    let f = try Ebml.fields(kid.data)
                    if let id = f[0x53AB].map({ Ebml.uint($0) }), let to = f[0x53AC], seek[id] == nil { seek[id] = base + Ebml.uint(to) }
                }
            case 0x1549A966: if info == nil { info = try Ebml.fields(try await body(at, e)) }
            case 0x1654AE6B: if tracks == nil { tracks = try Ebml.children(try await body(at, e)).compactMap { $0.id == 0xAE ? try track($0.data) : nil } }
            case 0x1C53BB6B: if cues == nil { cues = try Ebml.children(try await body(at, e)) }
            default: break
            }
        }
        var at = base
        while at < end {
            let e = try await header(at)
            // The rest is found by the index at the front.
            guard e.id != 0x1F43B675, let n = e.size else { break }
            try await take(at, e)
            at += e.head + n
        }
        for (id, have) in [(0x1549A966, info != nil), (0x1654AE6B, tracks != nil), (0x1C53BB6B, cues != nil)] where !have {
            guard let at = seek[id], at < end else { continue }
            let e = try await header(at)
            if e.id == id { try await take(at, e) }
        }
        guard let info, let tracks, let cues else { throw FilmUnsupported("no index") }
        let tickMs = Double(Ebml.uint(info[0x2AD7B1], 1_000_000)) / 1e6
        let durationMs = Ebml.float(info[0x4489]) * tickMs
        // Anything longer isn't a film but a broken file.
        guard tickMs > 0, durationMs > 0, durationMs < 1e9 else { throw FilmUnsupported("no length") }
        guard let video = tracks.first(where: { $0.kind == .video }) else { throw FilmUnsupported("no picture") }
        var keys: [(ms: Double, at: Int)] = []
        for cue in cues where cue.id == 0xBB {
            let kids = try Ebml.children(cue.data)
            let ms = Double(Ebml.uint(kids.first { $0.id == 0xB3 }?.data)) * tickMs
            for kid in kids where kid.id == 0xB7 {
                let f = try Ebml.fields(kid.data)
                if Ebml.uint(f[0xF7]) == video.no, let to = f[0xF1] { keys.append((ms, base + Ebml.uint(to))) }
            }
        }
        keys.sort { $0.ms < $1.ms }
        guard !keys.isEmpty, keys.allSatisfy({ $0.at < end }) else { throw FilmUnsupported("no index") }
        return MkvFilm(durationMs: durationMs, tickMs: tickMs, tracks: tracks, cues: keys, end: end)
    }

    private static func track(_ b: ArraySlice<UInt8>) throws -> Track? {
        let k = try Ebml.fields(b)
        guard let kind = [1: Track.Kind.video, 2: .audio, 17: .text][Ebml.uint(k[0x83])] else { return nil }
        var prefix: [UInt8] = []
        if let encodings = k[0x6D80] {
            let all = try Ebml.children(encodings)
            let e = try Ebml.fields(all.first?.data), c = try Ebml.fields(e[0x5034])
            // Only "the same first bytes left out" is undone here; packed or encrypted frames aren't.
            guard all.count == 1, Ebml.uint(e[0x5033]) == 0, Ebml.uint(e[0x5032], 1) == 1, Ebml.uint(c[0x4254]) == 3 else { return nil }
            prefix = Array(c[0x4255] ?? [])
        }
        let v = try Ebml.fields(k[0xE0]), a = try Ebml.fields(k[0xE1])
        let lang = k[0x22B59D].map(Ebml.text) ?? k[0x22B59C].map(Ebml.text) ?? "eng"
        return Track(no: Ebml.uint(k[0xD7]), kind: kind, codec: Ebml.text(k[0x86] ?? []), setup: Array(k[0x63A2] ?? []), frameMs: Double(Ebml.uint(k[0x23E383])) / 1e6,
                     width: Ebml.uint(v[0xB0]), height: Ebml.uint(v[0xBA]), rate: Ebml.float(a[0xB5], 8000), channels: Ebml.uint(a[0x9F], 1),
                     lang: lang == "und" ? nil : lang, name: Ebml.text(k[0x536E] ?? []), preferred: Ebml.uint(k[0x88], 1) != 0, prefix: prefix)
    }

    /// Where to start reading to show the film at `ms`: the last keyframe before it.
    func cue(before ms: Double) -> (ms: Double, at: Int) {
        var lo = 0, hi = cues.count - 1
        while lo < hi {
            let mid = (lo + hi + 1) / 2
            if cues[mid].ms <= ms { lo = mid } else { hi = mid - 1 }
        }
        return cues[lo]
    }
}

/// The boxes an MKV is made of.
enum Ebml {
    /// `head`: the bytes before its content. `size`: nil when the file doesn't say.
    struct Element { var id: Int; var head: Int; var size: Int? }
    static let most = 32 << 20

    /// The element at the start of `b`, or nil when its header isn't all there yet.
    static func element(_ b: ArraySlice<UInt8>) throws -> Element? {
        guard let first = b.first else { return nil }
        let i = b.startIndex, n = first.leadingZeroBitCount + 1
        guard n <= 4 else { throw FilmUnsupported("bad element") }
        guard i + n < b.endIndex else { return nil }
        let m = b[i + n].leadingZeroBitCount + 1
        guard m <= 8 else { throw FilmUnsupported("bad element") }
        guard i + n + m <= b.endIndex else { return nil }
        let mask = (1 << (7 * m)) - 1
        let size = b[(i + n)..<(i + n + m)].reduce(0) { $0 << 8 | Int($1) } & mask
        return Element(id: b[i..<(i + n)].reduce(0) { $0 << 8 | Int($1) }, head: n + m, size: size == mask ? nil : size)
    }

    static func children(_ b: ArraySlice<UInt8>) throws -> [(id: Int, data: ArraySlice<UInt8>)] {
        var out: [(id: Int, data: ArraySlice<UInt8>)] = [], rest = b
        while !rest.isEmpty {
            guard let e = try element(rest), let n = e.size, e.head + n <= rest.count else { throw FilmUnsupported("bad element") }
            out.append((e.id, rest.dropFirst(e.head).prefix(n)))
            rest = rest.dropFirst(e.head + n)
        }
        return out
    }

    /// Children by id; the first of each.
    static func fields(_ b: ArraySlice<UInt8>?) throws -> [Int: ArraySlice<UInt8>] {
        guard let b else { return [:] }
        return Dictionary(try children(b).map { ($0.id, $0.data) }, uniquingKeysWith: { a, _ in a })
    }

    /// Held to 2^52, so that adding to it can't overflow.
    static func uint(_ b: ArraySlice<UInt8>?, _ fallback: Int = 0) -> Int {
        guard let b else { return fallback }
        return b.reduce(0) { min($0 * 256 + Int($1), 1 << 52) }
    }

    static func float(_ b: ArraySlice<UInt8>?, _ fallback: Double = 0) -> Double {
        guard let b, b.count == 4 || b.count == 8 else { return fallback }
        let bits = b.reduce(UInt64(0)) { $0 << 8 | UInt64($1) }
        return b.count == 8 ? Double(bitPattern: bits) : Double(Float(bitPattern: UInt32(bits)))
    }

    static func text(_ b: ArraySlice<UInt8>) -> String { String(decoding: b.prefix { $0 != 0 }, as: UTF8.self) }
}

struct MkvFrame {
    var track: Int
    var ms: Double
    var data: ArraySlice<UInt8>
    var key: Bool
    /// How long it shows, for text.
    var lastsMs: Double
}

/// Takes the file's bytes from a cluster on, in pieces of any size, and hands back the frames of the `wanted` tracks.
/// Not for two threads at once.
final class MkvReader {
    private let tickMs: Double
    private let tracks: [Int: MkvFilm.Track]
    private var rest: ArraySlice<UInt8> = []
    private var skip = 0
    private var clusterTime = 0

    init(_ film: MkvFilm, wanted: Set<Int>) {
        tickMs = film.tickMs
        tracks = Dictionary(film.tracks.filter { wanted.contains($0.no) }.map { ($0.no, $0) }, uniquingKeysWith: { a, _ in a })
    }

    func push(_ bytes: [UInt8]) throws -> [MkvFrame] {
        if skip >= bytes.count { skip -= bytes.count; return [] }
        var b = rest.isEmpty ? bytes[skip...] : (rest + bytes[skip...])
        skip = 0
        var out: [MkvFrame] = []
        while let e = try Ebml.element(b) {
            // Clusters are walked into, so one of unknown length needs no end.
            if e.id == 0x1F43B675 { b = b.dropFirst(e.head); continue }
            guard let n = e.size else { throw FilmUnsupported("unknown size") }
            if e.id == 0xAF { throw FilmUnsupported("encrypted") }
            if e.head + n > b.count {
                if [0xE7, 0xA3, 0xA0].contains(e.id) {
                    if n > Ebml.most { throw FilmUnsupported("bad size") }
                    break
                }
                skip = e.head + n - b.count
                b = []
                break
            }
            let d = b.dropFirst(e.head).prefix(n)
            switch e.id {
            case 0xE7: clusterTime = Ebml.uint(d)
            case 0xA3: try block(d, key: nil, lasts: 0, &out)
            case 0xA0:
                let g = try Ebml.fields(d)
                if let inner = g[0xA1] { try block(inner, key: g[0xFB] == nil, lasts: Ebml.uint(g[0x9B]), &out) }
            default: break
            }
            b = b.dropFirst(e.head + n)
        }
        // A copy, so the piece it was cut from can go.
        rest = ArraySlice(Array(b))
        return out
    }

    private func block(_ b: ArraySlice<UInt8>, key: Bool?, lasts: Int, _ out: inout [MkvFrame]) throws {
        let n = (b.first?.leadingZeroBitCount ?? 8) + 1
        guard n <= 4, b.count >= n + 3 else { throw FilmUnsupported("bad block") }
        let no = b.prefix(n).reduce(0) { $0 << 8 | Int($1) } & ((1 << (7 * n)) - 1)
        guard let t = tracks[no] else { return }
        let i = b.startIndex + n
        let rel = Int(Int16(bitPattern: UInt16(b[i]) << 8 | UInt16(b[i + 1]))), flags = b[i + 2]
        let ms = Double(clusterTime + rel) * tickMs
        var p = b[(i + 3)...], sizes: [Int] = []
        if flags & 6 != 0 {
            // Several frames in one block: all sizes but the last come first.
            func byte() throws -> Int {
                guard let x = p.popFirst() else { throw FilmUnsupported("bad lace") }
                return Int(x)
            }
            let count = try byte() + 1
            if flags & 6 == 4 {
                guard p.count % count == 0 else { throw FilmUnsupported("bad lace") }
                sizes = Array(repeating: p.count / count, count: count)
            } else {
                for k in 1..<max(count, 1) {
                    var z = 0
                    if flags & 6 == 2 {
                        while true { let c = try byte(); z += c; if c < 255 { break } }
                    } else {
                        let first = try byte(), l = UInt8(first).leadingZeroBitCount + 1
                        guard l <= 6 else { throw FilmUnsupported("bad lace") }
                        z = first
                        for _ in 1..<l { z = z << 8 | (try byte()) }
                        z &= (1 << (7 * l)) - 1
                        if k > 1 { z += sizes[k - 2] - ((1 << (7 * l - 1)) - 1) }
                    }
                    sizes.append(z)
                }
                sizes.append(p.count - sizes.reduce(0, +))
            }
            guard sizes.allSatisfy({ $0 > 0 }) else { throw FilmUnsupported("bad lace") }
        } else {
            sizes = [p.count]
        }
        let each = t.frameMs > 0 ? t.frameMs : t.kind == .audio && t.rate > 0 ? 1_024_000 / t.rate : 0
        for (k, z) in sizes.enumerated() {
            let data = p.prefix(z)
            p = p.dropFirst(z)
            out.append(MkvFrame(track: no, ms: ms + Double(k) * each, data: t.prefix.isEmpty ? data : ArraySlice(t.prefix) + data,
                                key: key ?? (flags & 0x80 != 0), lastsMs: Double(lasts) * tickMs))
        }
    }

    static let texts: Set<String> = ["S_TEXT/UTF8", "S_TEXT/ASS", "S_TEXT/SSA"]

    /// A subtitle line in the film: plain text, or the last column of an ASS event.
    static func line(_ f: MkvFrame, codec: String) -> Cue? {
        var s = Ebml.text(f.data).replacingOccurrences(of: "\r", with: "")
        if codec != "S_TEXT/UTF8" {
            s = s.split(separator: ",", maxSplits: 8, omittingEmptySubsequences: false).dropFirst(8).joined()
                .replacingOccurrences(of: #"\{[^}]*\}"#, with: "", options: .regularExpression)
                .replacingOccurrences(of: #"\\[Nn]"#, with: "\n", options: .regularExpression)
                .replacingOccurrences(of: "\\h", with: " ")
        }
        s = Subtitle.withoutTags(s)
        return s.isEmpty || f.lastsMs <= 0 ? nil : Cue(start: f.ms / 1000, end: (f.ms + f.lastsMs) / 1000, text: s)
    }
}
