import AVFoundation
import XCTest
@testable import Chandrabindu

/// Writes small MKVs (the TV app's mkvFixture.ts).
private enum Fixture {
    typealias Bytes = [UInt8]
    static func be(_ n: Int, _ len: Int) -> Bytes { (0..<len).map { UInt8(truncatingIfNeeded: n >> (8 * (len - 1 - $0))) } }
    static func uint(_ n: Int) -> Bytes { be(n, 4) }
    static func float(_ d: Double) -> Bytes { be(Int(bitPattern: UInt(d.bitPattern)), 8) }
    static func el(_ id: Int, _ parts: Bytes...) -> Bytes {
        let d = parts.flatMap { $0 }
        return Bytes(be(id, 4).drop { $0 == 0 }) + [0x10] + be(d.count, 3) + d
    }
    static let avcc: Bytes = [1, 0x64, 0, 0x1F, 0xFF, 0xE1, 0]
    static func video(codec: String = "V_MPEG4/ISO/AVC", setup: Bytes = avcc, more: Bytes = []) -> Bytes {
        el(0xAE, el(0xD7, [1]), el(0x83, [1]), el(0x86, Bytes(codec.utf8)), el(0x23E383, uint(41_708_333)), el(0x63A2, setup), el(0xE0, el(0xB0, uint(640)), el(0xBA, uint(360))), more)
    }
    static func audio(_ no: UInt8 = 2, _ name: String = "", codec: String = "A_AAC", setup: Bytes = [0x11, 0x90], more: Bytes = []) -> Bytes {
        el(0xAE, el(0xD7, [no]), el(0x83, [2]), el(0x86, Bytes(codec.utf8)), el(0x63A2, setup), el(0x536E, Bytes(name.utf8)), el(0xE1, el(0xB5, float(48000)), el(0x9F, [2])), more)
    }
    static func words(_ no: UInt8, _ codec: String = "S_TEXT/ASS") -> Bytes { el(0xAE, el(0xD7, [no]), el(0x83, [17]), el(0x86, Bytes(codec.utf8))) }
    static func block(_ no: UInt8, _ rel: Int, _ data: Bytes, _ flags: UInt8 = 0x80) -> Bytes { el(0xA3, [0x80 | no], be(rel, 2), [flags], data) }
    static func group(_ no: UInt8, _ rel: Int, _ data: Bytes, _ lasts: Int) -> Bytes { el(0xA0, el(0xA1, [0x80 | no], be(rel, 2), [0], data), el(0x9B, uint(lasts))) }
    static func cluster(_ ms: Int, _ parts: Bytes...) -> Bytes { el(0x1F43B675, el(0xE7, uint(ms)), parts.flatMap { $0 }) }

    /// 23.976 pictures a second with B-frames, a keyframe and a cluster every 24, and AAC. The index is at the end.
    static func film(secs: Int, tracks: [Bytes] = [video(), audio()]) -> (bytes: Bytes, shown: [Double], clusters: [Int]) {
        func at(_ i: Int) -> Int { Int((Double(i * 1001) / 24).rounded()) }
        var shown: [Double] = [], clusters: [(ms: Int, bytes: Bytes)] = [], sound = 0
        for g in stride(from: 0, to: .max, by: 24) {
            let t = at(g)
            if t >= secs * 1000 { break }
            var inside: Bytes = []
            for i in 0..<24 {
                // Decoded I P B P B ... P: each pair after the keyframe is swapped.
                let s = g + (i == 0 || i == 23 ? i : i % 2 == 1 ? i + 1 : i - 1)
                shown.append(Double(at(s)))
                inside += block(1, at(s) - t, uint(g + i) + [7, 7], i == 0 ? 0x80 : 0)
            }
            while sound * 1024 / 48 < at(g + 24) { inside += block(2, Int((Double(sound * 1024) / 48).rounded()) - t, uint(sound) + [7, 7]); sound += 1 }
            clusters.append((t, cluster(t, inside)))
        }
        let info = el(0x1549A966, el(0x2AD7B1, uint(1_000_000)), el(0x4489, float(Double(secs * 1000)))), list = el(0x1654AE6B, tracks.flatMap { $0 })
        func seek(_ to: Int) -> Bytes { el(0x114D9B74, el(0x4DBB, el(0x53AB, [0x1C, 0x53, 0xBB, 0x6B]), el(0x53AC, uint(to)))) }
        var pos = seek(0).count + info.count + list.count, cues: Bytes = []
        for c in clusters { cues += el(0xBB, el(0xB3, uint(c.ms)), el(0xB7, el(0xF7, [1]), el(0xF1, uint(pos)))); pos += c.bytes.count }
        let body = seek(pos) + info + list + clusters.flatMap(\.bytes) + el(0x1C53BB6B, cues)
        return (el(0x1A45DFA3, el(0x4282, Bytes("matroska".utf8))) + [0x18, 0x53, 0x80, 0x67, 0x10] + be(body.count, 3) + body, shown, clusters.map(\.ms))
    }

    static func open(_ b: Bytes, reads: ((Int) -> Void)? = nil) async throws -> MkvFilm {
        try await MkvFilm.open(size: b.count) { at, n in reads?(n); return Bytes(b[min(at, b.count)..<min(at + n, b.count)]) }
    }
    static func frames(_ cluster: Bytes, tracks: [Bytes] = [video(), audio()]) async throws -> [MkvFrame] {
        try MkvReader(await open(film(secs: 2, tracks: tracks).bytes), wanted: [1, 2, 3, 4]).push(cluster)
    }
}

/// The same cases as the TV app's mkv.test.ts, and the frames for the system's decoders.
final class MkvTests: XCTestCase {
    private typealias F = Fixture

    private func refuses(_ why: String? = nil, _ work: () async throws -> Void, line: UInt = #line) async {
        do { try await work(); XCTFail("not refused", line: line) } catch {
            if let why { XCTAssertEqual((error as? FilmUnsupported)?.why, why, line: line) }
        }
    }

    func testReadsTheLengthTracksAndKeyframesInAFewSmallReads() async throws {
        let (bytes, _, clusters) = F.film(secs: 30, tracks: [F.video(), F.audio(2, "Main"), F.audio(4, "Commentary")])
        var reads = 0
        let f = try await F.open(bytes) { _ in reads += 1 }
        XCTAssertEqual(f.durationMs, 30000)
        XCTAssertEqual(f.tracks.map { "\($0.no) \($0.kind) \($0.name)" }, ["1 video ", "2 audio Main", "4 audio Commentary"])
        XCTAssertEqual(f.cues.map { Int($0.ms) }, clusters)
        XCTAssertLessThanOrEqual(reads, 3)
    }

    func testFindsTheKeyframeBeforeATime() async throws {
        let f = try await F.open(F.film(secs: 10).bytes)
        XCTAssertEqual([0, 2001, 2002].map { f.cue(before: $0).ms }, [0, 1001, 2002])
        XCTAssertEqual(f.cue(before: 1e9).ms, f.cues.last!.ms)
    }

    func testTurnsDownWhatItCannotRead() async throws {
        await refuses { _ = try await F.open([UInt8](repeating: 0, count: 100)) }
        await refuses("no picture") { _ = try await F.open(F.film(secs: 2, tracks: [F.audio()]).bytes) }
        let bytes = F.film(secs: 2).bytes
        await refuses { _ = try await F.open(Array(bytes.dropLast(40))) }
        // Broken anywhere at the front, it is refused or read, never a crash.
        for i in 0..<400 {
            var b = bytes
            b[i] ^= 0xFF
            if let f = try? await F.open(b) { _ = try? MkvReader(f, wanted: [1, 2]).push(Array(b[f.cues[0].at...])) }
        }
    }

    func testLeavesOutPackedTracksAndPutsBackSharedFirstBytes() async throws {
        func packed(_ algo: UInt8, _ more: [UInt8] = []) -> [UInt8] { F.el(0x6D80, F.el(0x6240, F.el(0x5034, F.el(0x4254, [algo]), more))) }
        let f = try await F.open(F.film(secs: 2, tracks: [F.video(), F.audio(more: packed(0))]).bytes)
        XCTAssertEqual(f.tracks.count, 1)
        let got = try await F.frames(F.cluster(0, F.block(2, 0, [3, 4])), tracks: [F.video(), F.audio(more: packed(3, F.el(0x4255, [1, 2])))])
        XCTAssertEqual(got.map { Array($0.data) }, [[1, 2, 3, 4]])
    }

    func testFramesComeOutTheSameHoweverTheBytesAreCut() async throws {
        let (bytes, shown, _) = F.film(secs: 5)
        let f = try await F.open(bytes)
        func all(_ step: Int) throws -> [String] {
            let r = MkvReader(f, wanted: [1, 2])
            return try stride(from: f.cues[0].at, to: bytes.count, by: step).flatMap { try r.push(Array(bytes[$0..<min($0 + step, bytes.count)])) }
                .map { "\($0.track) \($0.ms) \($0.key) \(Array($0.data))" }
        }
        let whole = try all(1 << 30)
        XCTAssertEqual(whole.filter { $0.hasPrefix("1") }.count, shown.count)
        for step in [1, 7, 1000] { XCTAssertEqual(try all(step), whole) }
    }

    func testUnpacksSeveralFramesInOneBlockAllThreeWays() async throws {
        let want: [[UInt8]] = [[1, 1], [2, 2, 2], [3]], data = want.flatMap { $0 }
        for b in [F.block(2, 0, [2, 2, 3] + data, 0x82), F.block(2, 0, [2, 0x82, 0xC0] + data, 0x86)] {
            let got = try await F.frames(F.cluster(100, b))
            XCTAssertEqual(got.map { Array($0.data) }, want)
            XCTAssertEqual(got.map { Int($0.ms.rounded()) }, [100, 121, 143])
        }
        let same = try await F.frames(F.cluster(0, F.block(2, 0, [1, 5, 5, 6, 6], 0x84)))
        XCTAssertEqual(same.map { Array($0.data) }, [[5, 5], [6, 6]])
        await refuses("bad lace") { _ = try await F.frames(F.cluster(0, F.block(2, 0, [2, 200, 200, 1], 0x82))) }
    }

    func testKeyframesInGroupsHowLongALineLastsAndTimesBeforeTheCluster() async throws {
        let got = try await F.frames(F.cluster(1000, F.group(3, 5, [65], 1500), F.block(2, -20, [1])), tracks: [F.video(), F.audio(), F.words(3)])
        XCTAssertEqual(got.map { "\($0.ms) \($0.key) \($0.lastsMs)" }, ["1005.0 true 1500.0", "980.0 true 0.0"])
    }

    func testLinesInTheFilm() {
        func line(_ s: String, _ codec: String, lasts: Double = 2000) -> Cue? {
            MkvReader.line(MkvFrame(track: 3, ms: 1000, data: ArraySlice(Array(s.utf8)), key: true, lastsMs: lasts), codec: codec)
        }
        XCTAssertEqual(line("<i>Hi</i>\r\nthere", "S_TEXT/UTF8"), Cue(start: 1, end: 3, text: "Hi\nthere"))
        XCTAssertEqual(line(#"0,0,Default,,0,0,0,,{\an8}One, two\Nthree"#, "S_TEXT/ASS")?.text, "One, two\nthree")
        XCTAssertNil(line("  ", "S_TEXT/UTF8"))
        XCTAssertNil(line("Hi", "S_TEXT/UTF8", lasts: 0))
    }

    // MARK: - For the decoders

    func testOnlyFormatsThisPhoneHas() async throws {
        func plays(_ t: [UInt8]) async throws -> Bool { (try? MkvSamples(await F.open(F.film(secs: 1, tracks: [F.video(), t]).bytes).tracks[1])) != nil }
        var got: [Bool] = []
        for codec in ["A_AAC", "A_AC3", "A_EAC3", "A_MPEG/L3", "A_DTS", "A_TRUEHD", "A_OPUS"] { got.append(try await plays(F.audio(codec: codec))) }
        XCTAssertEqual(got, [true, true, true, true, false, false, false])
        let old = try await F.open(F.film(secs: 1, tracks: [F.video(codec: "V_MPEG2")]).bytes)
        XCTAssertThrowsError(try MkvSamples(old.video))
    }

    func testPicturesShowOnlyFromWhereTheFilmStarts() throws {
        let s = try MkvSamples(track(.video))
        func add(_ ms: Double, key: Bool = false) -> CMSampleBuffer? { s.sample(MkvFrame(track: 1, ms: ms, data: [1, 2, 3], key: key, lastsMs: 0), targetMs: 1050)?.buffer }
        // Before the first keyframe they need frames that were never read.
        XCTAssertNil(add(900))
        let first = try XCTUnwrap(add(1000, key: true)), after = try XCTUnwrap(add(1083))
        XCTAssertNil(add(958))
        XCTAssertEqual([first, after].map { $0.presentationTimeStamp.seconds }, [1, 1.083])
        func hidden(_ b: CMSampleBuffer) -> Bool { (CMSampleBufferGetSampleAttachmentsArray(b, createIfNecessary: false) as? [[CFString: Any]])?.first?[kCMSampleAttachmentKey_DoNotDisplay] as? Bool ?? false }
        XCTAssertEqual([first, after].map(hidden), [true, false])
    }

    func testSoundKeepsOneSteadyClockAndFollowsARealJump() throws {
        let s = try MkvSamples(track(.audio))
        let at = [0, 21, 43, 500].compactMap { s.sample(MkvFrame(track: 2, ms: $0, data: [1, 2], key: true, lastsMs: 0), targetMs: 0)?.buffer.presentationTimeStamp.value }
        XCTAssertEqual(at, [0, 1024, 2048, 24000])
        // What ends before the start isn't played.
        XCTAssertNil(try MkvSamples(track(.audio)).sample(MkvFrame(track: 2, ms: 0, data: [1], key: true, lastsMs: 0), targetMs: 500))
    }

    private func track(_ kind: MkvFilm.Track.Kind) -> MkvFilm.Track {
        MkvFilm.Track(no: 1, kind: kind, codec: kind == .video ? "V_MPEG4/ISO/AVC" : "A_AAC", setup: kind == .video ? F.avcc : [0x11, 0x90], frameMs: kind == .video ? 41.7 : 0,
                      width: 640, height: 360, rate: 48000, channels: 2, lang: nil, name: "", preferred: true, prefix: [])
    }
}
