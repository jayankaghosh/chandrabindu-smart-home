import AVFoundation
import UIKit

/// Plays an MKV: reads it from the hub a few seconds at a time and hands its frames, as they are, to the system's decoders.
/// A jump is just reading on from another keyframe, so the hub has nothing to prepare (the TV app's feed.ts).
@MainActor
final class MkvEngine: FilmEngine {
    typealias Read = @Sendable (_ at: Int, _ count: Int) async throws -> (Data, size: Int)

    private static let aheadMs = 30_000.0, aheadBytes = 24.0 * 1024 * 1024
    /// Enough in hand to start.
    private static let startMs = 1_500.0
    /// A break in the network this long ends the film.
    private static let giveUp: TimeInterval = 30

    /// One of the two ways out: picture or sound. Only touched on the main thread.
    private final class Sink: @unchecked Sendable {
        let out: any AVQueuedSampleBufferRendering
        var queue: ArraySlice<CMSampleBuffer> = []
        /// Read up to here.
        var untilMs = 0.0
        init(_ out: any AVQueuedSampleBufferRendering) { self.out = out }
    }

    private let read: Read
    private let display = AVSampleBufferDisplayLayer()
    private let speaker = AVSampleBufferAudioRenderer()
    private let clock = AVSampleBufferRenderSynchronizer()
    private let picture: Sink
    private let voice: Sink
    private var film: MkvFilm?
    private var audios: [MkvFilm.Track] = []
    private var lines: [Int: [Double: Cue]] = [:]
    private var reading: Task<Void, Never>?
    private var ticking: Task<Void, Never>?
    private var allRead = false
    /// Where the film starts or a jump is heading, until there is enough to play from there.
    private var target: Double? = 0
    private var targetSince = Date()
    private var wants = false
    private var restarts = 0
    private var restartedAt = 0.0
    private var flushWatch: NSObjectProtocol?

    private(set) var opened = false
    private(set) var ended = false
    private(set) var trouble: FilmTrouble?
    private(set) var note: String?
    private(set) var sounds: [String] = []
    private(set) var sound: Int?
    private(set) var texts: [Subtitle] = []

    init(read: @escaping Read) {
        self.read = read
        picture = Sink(display.sampleBufferRenderer)
        voice = Sink(speaker)
        clock.delaysRateChangeUntilHasSufficientMediaData = false
        clock.addRenderer(display.sampleBufferRenderer)
        speaker.audioTimePitchAlgorithm = .timeDomain
        // Another way out for the sound, such as headphones, can drop what was waiting.
        flushWatch = NotificationCenter.default.addObserver(forName: .AVSampleBufferAudioRendererWasFlushedAutomatically, object: speaker, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.again() }
        }
    }

    var layer: CALayer { display }
    var dur: Int { Int(film?.durationMs ?? 0) }
    var pos: Int { min(max(Int(posMs), 0), dur > 0 ? dur : .max) }
    var waiting: Bool { target != nil }
    var seeking: Bool { target != nil }
    var speed: Float = 1 { didSet { if clock.rate != 0 { clock.rate = speed } } }

    private var posMs: Double { target ?? clock.currentTime().seconds * 1000 }
    private var sinks: [Sink] { sound == nil ? [picture] : [picture, voice] }
    /// Sound that stops early mustn't have the whole rest of the picture read ahead.
    private var fedMs: Double { max(sinks.map(\.untilMs).min()!, sinks.map(\.untilMs).max()! - 10_000) }

    // MARK: - Opening

    func open(at ms: Int) async {
        do {
            var first: (Data, size: Int)? = try await read(0, MkvFilm.head)
            let size = first!.size
            let film = try await MkvFilm.open(size: size) { [read] at, n in
                if at == 0, let head = first { first = nil; return [UInt8](head.0) }
                return [UInt8](try await read(at, min(n, size - at)).0)
            }
            guard trouble == nil else { return }
            _ = try MkvSamples(film.video)
            let all = film.tracks.filter { $0.kind == .audio }
            audios = all.filter { (try? MkvSamples($0)) != nil }
            if audios.isEmpty, !all.isEmpty { note = "This device can't play this film's sound" }
            sounds = Subtitle.trackLabels(audios.map { ($0.lang, $0.name) })
            sound = audios.firstIndex { $0.preferred } ?? (audios.isEmpty ? nil : 0)
            if sound != nil { clock.addRenderer(speaker) }
            let words = film.tracks.filter { $0.kind == .text && MkvReader.texts.contains($0.codec) }
            texts = zip(words, Subtitle.trackLabels(words.map { ($0.lang, $0.name) })).map { Subtitle(path: "#\($0.no)", lang: Subtitle.language($0.lang), label: $1, track: $0.no) }
            for t in words { lines[t.no] = [:] }
            self.film = film
            restart(at: Double(ms))
            ticking = Task { [weak self] in
                while !Task.isCancelled {
                    self?.tick()
                    try? await Task.sleep(for: .milliseconds(100))
                }
            }
        } catch { fail(error) }
    }

    private func fail(_ error: Error) {
        guard trouble == nil, !(error is CancellationError) else { return }
        trouble = (error as? DriveError)?.unreachable == true ? .lost : .unplayable
        stop()
    }

    // MARK: - Reading

    /// Empties the decoders and reads on from the keyframe before `ms`.
    private func restart(at ms: Double) {
        guard let film, trouble == nil else { return }
        reading?.cancel()
        let ms = min(max(ms, 0), max(film.durationMs - 1000, 0))
        target = ms
        targetSince = Date()
        ended = false
        allRead = false
        clock.setRate(0, time: MkvSamples.time(ms))
        for s in [picture, voice] {
            s.out.stopRequestingMediaData()
            s.out.flush()
            s.queue = []
            s.untilMs = ms
        }
        let audio = sound.map { audios[$0] }
        reading = Task { [weak self] in
            do {
                let batches = try MkvBatches(film, audio: audio, texts: self?.lines.keys.map { $0 } ?? [], targetMs: ms)
                try await self?.readOn(film, from: film.cue(before: ms).at, batches)
            } catch { if !Task.isCancelled { self?.fail(error) } }
        }
    }

    private func readOn(_ film: MkvFilm, from start: Int, _ batches: MkvBatches) async throws {
        let bytesPerMs = Double(film.end) / film.durationMs
        let ahead = min(Self.aheadMs, Self.aheadBytes / bytesPerMs)
        let piece = Int(min(max(bytesPerMs * 3000, 256 * 1024), 2 * 1024 * 1024))
        var at = start, broken: Date?
        while at < film.end {
            while fedMs - posMs >= ahead { try await Task.sleep(for: .milliseconds(200)) }
            do {
                let (data, _) = try await read(at, min(piece, film.end - at))
                if data.isEmpty { throw DriveError.badReply }
                let batch = try await batches.push(data)
                try Task.checkCancellation()
                broken = nil
                at += data.count
                picture.queue += batch.video
                voice.queue += batch.audio
                picture.untilMs = max(picture.untilMs, batch.videoUntilMs)
                voice.untilMs = max(voice.untilMs, batch.audioUntilMs)
                for (track, cue) in batch.lines { lines[track]?[cue.start] = cue }
                sinks.forEach(feed)
            } catch let e as DriveError where e.unreachable {
                try Task.checkCancellation()
                broken = broken ?? Date()
                if -broken!.timeIntervalSinceNow > Self.giveUp { throw e }
                try await Task.sleep(for: .seconds(1))
            }
        }
        allRead = true
    }

    /// Hands over what waits, as fast as it is taken.
    private func feed(_ s: Sink) {
        guard !s.queue.isEmpty else { return }
        s.out.requestMediaDataWhenReady(on: .main) { [weak s] in
            MainActor.assumeIsolated {
                guard let s else { return }
                while s.out.isReadyForMoreMediaData {
                    guard let next = s.queue.popFirst() else { return s.out.stopRequestingMediaData() }
                    s.out.enqueue(next)
                }
            }
        }
    }

    // MARK: - Playing

    private func tick() {
        guard trouble == nil else { return }
        if display.sampleBufferRenderer.requiresFlushToResumeDecoding || display.sampleBufferRenderer.status == .failed || speaker.status == .failed { return again() }
        if target != nil {
            let full = allRead || fedMs - posMs >= Self.startMs
            // The decoders say when they have enough; near the end of a film they never do.
            guard full, sinks.allSatisfy({ $0.out.hasSufficientMediaDataForReliablePlaybackStart }) || -targetSince.timeIntervalSinceNow > 3 else { return }
            opened = true
            let from = target!
            target = nil
            if wants { clock.setRate(speed, time: MkvSamples.time(from)) }
            return
        }
        guard clock.rate != 0 else { return }
        let now = posMs
        // Played on for a while since the last trouble.
        if restarts > 0, now - restartedAt > 5_000 { restarts = 0 }
        if allRead {
            let last = sinks.map(\.untilMs).max()!
            if now >= last - 40, sinks.allSatisfy({ $0.queue.isEmpty }) {
                clock.rate = 0
                wants = false
                ended = true
            }
        } else if fedMs - now < 200 {
            // Ran dry: hold here until there is enough again.
            clock.rate = 0
            target = now
            targetSince = Date()
        }
    }

    /// The decoders dropped everything, as they do when the app was away. More than a few times in a row, they can't manage this film.
    private func again() {
        guard film != nil, trouble == nil else { return }
        restarts += 1
        if restarts > 3 { trouble = .unplayable; return stop() }
        restartedAt = posMs
        restart(at: restartedAt)
    }

    func play() {
        wants = true
        if ended { restart(at: 0) } else if target == nil, film != nil { clock.rate = speed }
    }

    func pause() {
        wants = false
        clock.rate = 0
    }

    func seek(to ms: Int) { restarts = 0; restart(at: Double(ms)) }

    func pickSound(_ i: Int) {
        guard audios.indices.contains(i), i != sound else { return }
        sound = i
        restart(at: posMs)
    }

    func cues(_ track: Int) -> [Cue] { lines[track].map { Array($0.values) } ?? [] }

    private func stop() {
        reading?.cancel()
        ticking?.cancel()
        clock.rate = 0
        for s in [picture, voice] {
            s.out.stopRequestingMediaData()
            s.out.flush()
            s.queue = []
        }
    }

    func close() {
        if let flushWatch { NotificationCenter.default.removeObserver(flushWatch) }
        trouble = trouble ?? .lost
        stop()
    }
}

/// Makes the decoders' frames out of the bytes read, away from the main thread. One piece at a time.
final class MkvBatches: @unchecked Sendable {
    struct Batch: @unchecked Sendable {
        var video: [CMSampleBuffer] = []
        var audio: [CMSampleBuffer] = []
        var videoUntilMs = 0.0
        var audioUntilMs = 0.0
        var lines: [(track: Int, cue: Cue)] = []
    }

    private let reader: MkvReader
    private let video: MkvSamples
    private let audio: MkvSamples?
    private let codecs: [Int: String]
    private let targetMs: Double

    init(_ film: MkvFilm, audio: MkvFilm.Track?, texts: [Int], targetMs: Double) throws {
        video = try MkvSamples(film.video)
        self.audio = try audio.map(MkvSamples.init)
        codecs = Dictionary(film.tracks.filter { texts.contains($0.no) }.map { ($0.no, $0.codec) }, uniquingKeysWith: { a, _ in a })
        self.targetMs = targetMs
        reader = MkvReader(film, wanted: Set(texts + [film.video.no] + (audio.map { [$0.no] } ?? [])))
    }

    nonisolated func push(_ data: Data) async throws -> Batch {
        var out = Batch()
        for f in try reader.push([UInt8](data)) {
            if let codec = codecs[f.track] {
                if let line = MkvReader.line(f, codec: codec) { out.lines.append((f.track, line)) }
            } else if f.track == video.track.no {
                guard let s = video.sample(f, targetMs: targetMs) else { continue }
                out.video.append(s.buffer)
                out.videoUntilMs = max(out.videoUntilMs, s.untilMs)
            } else if let s = audio?.sample(f, targetMs: targetMs) {
                out.audio.append(s.buffer)
                out.audioUntilMs = max(out.audioUntilMs, s.untilMs)
            }
        }
        return out
    }
}
