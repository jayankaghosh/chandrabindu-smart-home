import AVFoundation
import UIKit

enum FilmTrouble: Equatable {
    /// The hub stopped answering.
    case lost
    /// This phone has no way to play it.
    case unplayable
}

/// Plays one film. FilmModel asks it how things are a few times a second.
@MainActor
protocol FilmEngine: AnyObject {
    var layer: CALayer { get }
    /// Milliseconds; the length is 0 until it is known.
    var pos: Int { get }
    var dur: Int { get }
    /// A picture has shown.
    var opened: Bool { get }
    /// Wants to play but has nothing to play yet.
    var waiting: Bool { get }
    /// A jump hasn't ended yet.
    var seeking: Bool { get }
    var ended: Bool { get }
    var trouble: FilmTrouble? { get }
    /// Something to tell once, such as sound that can't be played.
    var note: String? { get }
    var speed: Float { get set }
    var sounds: [String] { get }
    var sound: Int? { get }
    /// Subtitles inside the film.
    var texts: [Subtitle] { get }
    func cues(_ track: Int) -> [Cue]
    func open(at ms: Int) async
    func play()
    func pause()
    func seek(to ms: Int)
    func pickSound(_ i: Int)
    func close()
}

/// MP4 and whatever else the system opens by itself.
@MainActor
final class SystemEngine: FilmEngine {
    private let player: AVPlayer
    private let item: AVPlayerItem
    private let picture: AVPlayerLayer
    private var options: [AVMediaSelectionOption] = []
    private var group: AVMediaSelectionGroup?
    /// Where a jump is heading, until it is there.
    private var target: Int?
    private var endWatch: NSObjectProtocol?

    private(set) var opened = false
    private(set) var ended = false
    private(set) var sounds: [String] = []
    private(set) var sound: Int?
    let note: String? = nil
    let texts: [Subtitle] = []
    func cues(_ track: Int) -> [Cue] { [] }

    init(asset: AVURLAsset) {
        item = AVPlayerItem(asset: asset)
        item.audioTimePitchAlgorithm = .timeDomain
        player = AVPlayer(playerItem: item)
        // The hub has no copy for a TV to fetch by itself.
        player.allowsExternalPlayback = false
        player.appliesMediaSelectionCriteriaAutomatically = false
        picture = AVPlayerLayer(player: player)
        endWatch = NotificationCenter.default.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.ended = true }
        }
    }

    var layer: CALayer { picture }
    var pos: Int { target ?? Self.ms(player.currentTime()) }
    var dur: Int { Self.ms(item.duration) }
    var waiting: Bool { player.timeControlStatus == .waitingToPlayAtSpecifiedRate || !opened }
    var seeking: Bool { target != nil }
    var trouble: FilmTrouble? {
        if picture.isReadyForDisplay { opened = true }
        guard item.status == .failed || player.status == .failed else { return nil }
        let e = item.error as NSError?
        return ([e, e?.userInfo[NSUnderlyingErrorKey] as? NSError].contains { $0?.domain == NSURLErrorDomain }) ? .lost : .unplayable
    }
    var speed: Float = 1 { didSet { player.defaultRate = speed; if player.rate != 0 { player.rate = speed } } }

    private static func ms(_ t: CMTime) -> Int { t.isNumeric ? max(Int(t.seconds * 1000), 0) : 0 }

    func open(at ms: Int) async {
        if ms > 0 { seek(to: ms) }
        guard let g = try? await item.asset.loadMediaSelectionGroup(for: .audible) else { return }
        group = g
        options = g.options
        sounds = Subtitle.trackLabels(options.map { ($0.extendedLanguageTag, $0.displayName) })
        sound = item.currentMediaSelection.selectedMediaOption(in: g).flatMap { options.firstIndex(of: $0) }
    }

    func play() { player.playImmediately(atRate: speed) }
    func pause() { player.pause() }

    func seek(to ms: Int) {
        ended = false
        target = ms
        player.seek(to: MkvSamples.time(Double(ms)), toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] done in
            Task { @MainActor in if done { self?.target = nil } }
        }
    }

    func pickSound(_ i: Int) {
        guard let group, options.indices.contains(i) else { return }
        item.select(options[i], in: group)
        sound = i
    }

    func close() {
        if let endWatch { NotificationCenter.default.removeObserver(endWatch) }
        player.pause()
        player.replaceCurrentItem(with: nil)
    }
}
