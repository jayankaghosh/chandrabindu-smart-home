import AVFoundation
import Observation
import UIKit

/// The film player's state: one film after another in the same screen, each asked for, opened, played and its place kept.
@MainActor
@Observable
final class FilmModel {
    enum Stage: Equatable {
        /// Something may have to be agreed to first (FilmGate).
        case gate
        /// It was left somewhere: carry on, or start over?
        case resume(Place)
        case opening
        case showing
        case trouble(FilmTrouble)
    }
    /// Which way it goes, twice as fast, while the picture is held down.
    enum Hold { case forward, back }
    enum CueSize: String, CaseIterable {
        case small, medium, large
        var points: CGFloat { self == .small ? 15 : self == .medium ? 19 : 24 }
    }

    static let speeds: [Float] = [0.75, 1, 1.25, 1.5, 2]
    static let upNextSeconds = 10
    /// Films ended with nobody touching anything before it asks.
    static let unwatchedMost = 3
    private static let subsKey = "theatre-subs", sizeKey = "theatre-cue-size"

    private(set) var card: DriveCard
    private(set) var stage: Stage = .gate
    private(set) var pos = 0
    private(set) var dur = 0
    private(set) var playing = false
    private(set) var waiting = false
    private(set) var ended = false
    private(set) var cue: String?
    private(set) var sounds: [String] = []
    private(set) var sound: Int?
    private(set) var subs: [Subtitle] = []
    private(set) var chosen: Subtitle?
    private(set) var note: String?
    private(set) var upNext: DriveCard?
    private(set) var countdown = 0
    /// Nobody has touched anything for a few films: this one waits to be asked for.
    private(set) var still: DriveCard?
    private(set) var layer: CALayer?
    private(set) var speed: Float = 1
    /// `playing` and `speed` meanwhile stay what they are to go back to.
    private(set) var held: Hold?
    var size: CueSize { didSet { defaults.set(size.rawValue, forKey: Self.sizeKey) } }

    @ObservationIgnored private let store: TheatreStore
    /// The films beside this one, for what comes next.
    @ObservationIgnored private let row: [DriveCard]
    @ObservationIgnored private let makeEngine: (DriveCard) -> (any FilmEngine)?
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var startAt: Int?
    @ObservationIgnored private var engine: (any FilmEngine)?
    @ObservationIgnored private var loop: Task<Void, Never>?
    @ObservationIgnored private var counting: Task<Void, Never>?
    @ObservationIgnored private var rewinding: Task<Void, Never>?
    @ObservationIgnored private var fileCues: [Cue] = []
    @ObservationIgnored private var savedAt = Date.distantPast
    @ObservationIgnored private var keptSound: String?
    @ObservationIgnored private var unwatched = 0
    /// The next episode was offered before the end of this one.
    @ObservationIgnored private var offered = false
    /// A list or the like is open over it: the next episode waits.
    @ObservationIgnored var busy = false
    @ObservationIgnored private var watches: [NSObjectProtocol] = []

    init(store: TheatreStore, card: DriveCard, row: [DriveCard], startAt: Int?, defaults: UserDefaults = .standard, makeEngine: ((DriveCard) -> (any FilmEngine)?)? = nil) {
        self.store = store; self.card = card; self.row = row; self.startAt = startAt; self.defaults = defaults
        size = defaults.string(forKey: Self.sizeKey).flatMap(CueSize.init) ?? .medium
        self.makeEngine = makeEngine ?? { [home = store.home] card in
            guard let drive = home.drive else { return nil }
            let path = card.entry.path
            if DriveTitles.ext(card.entry.name) == "mkv" { return MkvEngine { try await drive.bytes(path, at: $0, count: $1) } }
            return drive.mediaAsset(path).map(SystemEngine.init)
        }
    }

    var title: String { card.title }
    /// The word for it in messages.
    var word: String { card.episode == nil ? "film" : "episode" }
    var next: DriveCard? {
        if let s = card.series { return s.next(after: card.entry.path).map { DriveCard(s, $0) } }
        guard let i = row.firstIndex(where: { $0.id == card.id }) else { return nil }
        return row[(i + 1)...].first
    }

    // MARK: - From one stage to the next

    /// Everything asked before this film is agreed to.
    func agreed() {
        guard stage == .gate else { return }
        if startAt == nil, let p = store.place(of: card.entry.path), p.offered { stage = .resume(p) } else { open(at: startAt ?? 0) }
    }

    func open(at ms: Int) {
        guard let e = makeEngine(card) else { stage = .trouble(.lost); return }
        stage = .opening
        engine = e
        layer = e.layer
        pos = ms
        watchSystem()
        // Films play with the silent switch on.
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
        try? AVAudioSession.sharedInstance().setActive(true)
        e.speed = speed
        loop = Task {
            await e.open(at: ms)
            guard !Task.isCancelled else { return }
            sounds = e.sounds
            if let i = sounds.firstIndex(where: { $0 == keptSound }) { e.pickSound(i) }
            sound = e.sound
            note = e.note
            subs = Subtitle.files(for: card.entry.name, in: await store.folder(card.entry.parent).filter { $0.parent == card.entry.parent }) + e.texts
            guard !Task.isCancelled else { return }
            use(Subtitle.pick(defaults.string(forKey: Self.subsKey), from: subs))
            play()
            while !Task.isCancelled {
                tick()
                try? await Task.sleep(for: .milliseconds(100))
            }
        }
    }

    private func tick() {
        guard let e = engine else { return }
        if let t = e.trouble {
            save()
            leaveFilm()
            stage = .trouble(t)
            return
        }
        if stage == .opening, e.opened { stage = .showing }
        // A slider that moves twice a second is enough, and the page isn't drawn again for nothing.
        if abs(e.pos - pos) >= 500 || e.dur != dur { pos = e.pos; dur = e.dur }
        if waiting != e.waiting { waiting = e.waiting }
        let line = chosen.flatMap { Cue.at($0.track.map(e.cues) ?? fileCues, Double(e.pos) / 1000) }
        if line != cue { cue = line }
        if playing, -savedAt.timeIntervalSinceNow > 5 { save() }
        if e.ended, !ended { finish() } else { offer(e) }
    }

    /// The next episode, once this one's story is over.
    private func offer(_ e: any FilmEngine) {
        guard e.pos >= offerAt(e) else { offered = false; return }
        // Whether anyone is still there is asked at the end.
        guard !offered, !ended, playing, held == nil, still == nil, !busy, !e.seeking, unwatched + 1 < Self.unwatchedMost, let n = next else { return }
        offered = true
        unwatched += 1
        count(to: n, from: min(Self.upNextSeconds, max(1, (e.dur - e.pos + 999) / 1000)))
    }

    private func offerAt(_ e: any FilmEngine) -> Int { card.episode?.offerAt(e.dur) ?? .max }

    private func finish() {
        ended = true
        playing = false
        letGo()
        awake()
        pos = dur
        save()
        // Already being counted down to, or said no to a moment ago.
        if upNext != nil { return }
        if offered, let e = engine, e.dur - offerAt(e) <= Self.upNextSeconds * 1000 { return }
        guard let n = next else { return }
        unwatched += 1
        if unwatched >= Self.unwatchedMost { still = n; return }
        count(to: n, from: Self.upNextSeconds)
    }

    private func count(to n: DriveCard, from seconds: Int) {
        upNext = n
        countdown = seconds
        counting = Task {
            while countdown > 0 {
                try? await Task.sleep(for: .seconds(1))
                if Task.isCancelled { return }
                // It waits while this one is paused.
                if playing || ended { countdown -= 1 }
            }
            turn(to: n)
        }
    }

    func stay() {
        counting?.cancel()
        upNext = nil
    }

    /// Another film or episode takes the screen.
    func turn(to other: DriveCard, at ms: Int? = nil) {
        save()
        leaveFilm()
        card = other
        startAt = ms
        stage = .gate
    }

    func keepWatching() {
        guard let n = still else { return }
        unwatched = 0
        turn(to: n)
    }

    private func leaveFilm() {
        loop?.cancel()
        rewinding?.cancel()
        held = nil
        stay()
        still = nil
        offered = false
        engine?.close()
        engine = nil
        layer = nil
        (pos, dur, playing, waiting, ended) = (0, 0, false, false, false)
        (cue, note, chosen, sound) = (nil, nil, nil, nil)
        (sounds, subs, fileCues) = ([], [], [])
        watches.forEach(NotificationCenter.default.removeObserver)
        watches = []
        awake()
    }

    func close() {
        save()
        leaveFilm()
        store.showPlaces()
        // Back to the app's usual session: mixes with other audio, quiet on silent.
        let session = AVAudioSession.sharedInstance()
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        try? session.setCategory(.ambient, options: .mixWithOthers)
        Task { [store] in await store.syncPlaces() }
    }

    /// Only a film that has shown a picture has a place worth keeping.
    private func save() {
        guard stage == .showing, let e = engine, let place = Place.toKeep(pos: ended || e.pos >= offerAt(e) ? e.dur : e.pos, dur: e.dur, at: Int(Date().timeIntervalSince1970 * 1000)) else { return }
        savedAt = Date()
        store.save(card, place)
    }

    /// Calls, headphones pulled out and leaving the app all pause it.
    private func watchSystem() {
        func on(_ name: Notification.Name, _ when: @escaping (Notification) -> Bool = { _ in true }) {
            watches.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] n in
                guard when(n) else { return }
                MainActor.assumeIsolated { self?.pause() }
            })
        }
        on(UIApplication.didEnterBackgroundNotification)
        on(AVAudioSession.interruptionNotification) { $0.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue }
        on(AVAudioSession.routeChangeNotification) { $0.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue }
    }

    // MARK: - The controls

    /// Somebody is there.
    func touched() { unwatched = 0 }

    func play() {
        letGo()
        if ended { seek(to: 0) }
        engine?.play()
        playing = engine != nil
        awake()
    }

    func pause() {
        letGo()
        guard playing else { return }
        engine?.pause()
        playing = false
        awake()
        save()
    }

    /// The screen stays on while a film plays.
    private func awake() { UIApplication.shared.isIdleTimerDisabled = playing || held != nil }

    func seek(to ms: Int) {
        letGo()
        stay()
        still = nil
        ended = false
        pos = ms
        engine?.seek(to: ms)
    }

    func step(_ delta: Int) { seek(to: DriveTime.seek(pos, dur, by: delta)) }

    /// Twice as fast, forwards or backwards, until letGo().
    func hold(_ way: Hold) {
        guard stage == .showing, held == nil, !ended, let e = engine else { return }
        touched()
        held = way
        awake()
        if way == .forward {
            e.speed = 2
            e.play()
            return
        }
        // Few files, and no MKV, can be played backwards, so it is one jump back after another.
        e.pause()
        let from = e.pos, began = ContinuousClock.now
        rewinding = Task {
            while true {
                // Long enough for the picture just reached to be seen.
                try? await Task.sleep(for: .milliseconds(150))
                if Task.isCancelled { return }
                if e.seeking { continue }
                pos = DriveTime.rewind(from, after: Int((ContinuousClock.now - began) / .milliseconds(1)))
                e.seek(to: pos)
                if pos == 0 { return }
            }
        }
    }

    /// Back to the speed chosen, and to paused if it was.
    func letGo() {
        guard held != nil, let e = engine else { return }
        held = nil
        rewinding?.cancel()
        e.speed = speed
        // Told to play at its end, an engine would start the film over.
        if playing, !e.ended { e.play() } else { e.pause() }
        awake()
    }

    func pickSpeed(_ s: Float) {
        letGo()
        speed = s
        engine?.speed = s
    }

    func pickSound(_ i: Int) {
        engine?.pickSound(i)
        sound = i
        keptSound = sounds[i]
    }

    func pickSubtitle(_ s: Subtitle?) {
        defaults.set(Subtitle.choice(s), forKey: Self.subsKey)
        use(s)
    }

    private func use(_ s: Subtitle?) {
        chosen = s
        cue = nil
        fileCues = []
        guard let s, s.track == nil, let drive = store.home.drive else { return }
        Task {
            guard let data = try? await drive.bytes(s.path, at: 0, count: 4 << 20).0, chosen == s else { return }
            fileCues = Subtitle.cues(String(data: data, encoding: .utf8) ?? String(data: data, encoding: .windowsCP1252) ?? "")
        }
    }
}
