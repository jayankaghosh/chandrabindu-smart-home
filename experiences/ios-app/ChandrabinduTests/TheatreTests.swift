import AVFoundation
import XCTest
@testable import Chandrabindu

/// An engine that plays nothing: the test says where it is.
@MainActor
private final class FakeEngine: FilmEngine {
    let layer = CALayer()
    var pos = 0, dur = 100_000, opened = true, waiting = false, ended = false
    var trouble: FilmTrouble?
    var note: String?
    var speed: Float = 1
    var sounds = ["English", "Hindi"], sound: Int? = 0
    var texts: [Subtitle] = []
    var openedAt: Int?, closed = false, running = false, seeking = false, seeks: [Int] = []
    func cues(_ track: Int) -> [Cue] { [] }
    func open(at ms: Int) async { openedAt = ms; pos = ms }
    func play() { running = true }
    func pause() { running = false }
    func seek(to ms: Int) { pos = ms; ended = false; seeks.append(ms) }
    func pickSound(_ i: Int) { sound = i }
    func close() { closed = true }
}

@MainActor
final class TheatreTests: XCTestCase {
    private var defaults: UserDefaults!
    private let suite = "theatre-tests"

    override func setUp() {
        StubProtocol.reset()
        defaults = UserDefaults(suiteName: suite)
        defaults.removePersistentDomain(forName: suite)
    }

    private func client() -> DriveClient { DriveClient(configuration: StubProtocol.configuration, base: { URL(string: "http://hub.test") }, token: { "t" }) }
    private func wait(_ what: () -> Bool, line: UInt = #line) async {
        for _ in 0..<100 where !what() { try? await Task.sleep(for: .milliseconds(20)) }
        XCTAssertTrue(what(), line: line)
    }

    // MARK: - Places

    private func places(_ person: String = "h/mia", every: TimeInterval = 30, _ send: @escaping (Places) async throws -> Places) -> DrivePlaces {
        DrivePlaces(person: person, defaults: defaults, every: every, gather: 0.05, send: send)
    }
    private let place = Place(pos: 1, dur: 9, at: 1)

    func testNewsLeavesAloneWhatChangedHereMeanwhile() {
        XCTAssertEqual(Places.news(sent: ["a": "1", "b": "1"], now: ["a": "1", "b": "2", "d": "4"], answer: ["a": "9", "b": "9", "c": "9", "d": "9"]), ["a": "9", "c": "9"])
    }

    func testSyncSendsWhatIsHereAndTakesOverWhatTheHubKnows() async {
        var sent: [Places] = []
        let p = places { sent.append($0); return Places(films: ["a": "5:9:2", "b": "1:9:1"], series: ["Lost": "5:9:2:a"]) }
        p.save(film: "a", place)
        let got = await p.sync()
        XCTAssertEqual(got, Places(films: ["a": "5:9:2", "b": "1:9:1"], series: ["Lost": "5:9:2:a"]))
        XCTAssertEqual(sent.first, Places(films: ["a": "1:9:1"]))
        // Kept for the next launch, and for this person only.
        XCTAssertEqual(places { $0 }.now, got)
        XCTAssertEqual(places("h/dad") { $0 }.now, Places())
    }

    func testWithoutTheHubThePlacesKeptHereAreUsed() async {
        let p = places { _ in throw DriveError.offLan }
        p.save(film: "a", place)
        let got = await p.sync()
        XCTAssertEqual(got.films, ["a": "1:9:1"])
    }

    func testSavingTellsTheHubNowAndThenFilmAndSeriesTogether() async {
        var sent: [Places] = []
        let p = places(every: 0.5) { sent.append($0); return $0 }
        p.save(film: "a", place)
        p.save(series: "Lost", SeriesPlace(path: "a", place: place))
        XCTAssertEqual(p.now, Places(films: ["a": "1:9:1"], series: ["Lost": "1:9:1:a"]))
        await wait { sent.count == 1 }
        XCTAssertEqual(sent, [Places(films: ["a": "1:9:1"], series: ["Lost": "1:9:1:a"])])
        p.save(film: "a", Place(pos: 2, dur: 9, at: 2))
        p.save(film: "a", Place(pos: 3, dur: 9, at: 3))
        try? await Task.sleep(for: .milliseconds(150))
        XCTAssertEqual(sent.count, 1)
        await wait { sent.count == 2 }
        XCTAssertEqual(sent.last, Places(films: ["a": "3:9:3"]))
    }

    // MARK: - The hub's calls

    func testFilesOfAKindComePartByPart() async throws {
        func part(_ names: [String], _ total: Int) -> StubProtocol.Reply {
            .init(status: 200, body: #"{"entries":[\#(names.map { #"{"path":"\#($0)","name":"\#($0)","parent":"","kind":"video","size":1,"mtime":1,"owner":"house"}"# }.joined(separator: ","))],"total":\#(total)}"#)
        }
        // One file was added meanwhile, so b comes twice.
        StubProtocol.queued["/api/drive/search"] = [part(["a", "b"], 4), part(["b", "c"], 4)]
        let got = try await client().videos()
        XCTAssertEqual(got.map(\.path), ["a", "b", "c"])
        XCTAssertEqual(StubProtocol.seen.count, 2)
        XCTAssertTrue(StubProtocol.seen[1].url!.query!.contains("offset=2"))
    }

    func testPartOfAFileAndItsWholeSize() async throws {
        StubProtocol.replies["/api/drive/file"] = .init(status: 206, body: "abc", headers: ["Content-Range": "bytes 5-7/900"])
        let (data, size) = try await client().bytes("a+b.mkv", at: 5, count: 3)
        XCTAssertEqual([String(decoding: data, as: UTF8.self), String(size)], ["abc", "900"])
        XCTAssertEqual(StubProtocol.seen[0].value(forHTTPHeaderField: "Range"), "bytes=5-7")
        // A bare plus would reach the hub as a space.
        XCTAssertEqual(StubProtocol.seen[0].url?.query, "path=a%2Bb.mkv")
    }

    func testAboutComesFromTheHubAndAnOlderOneHasNone() async throws {
        StubProtocol.replies["/api/drive/about"] = .init(status: 404, body: "{}")
        let none = try await client().about("a.mkv")
        XCTAssertNil(none)
        StubProtocol.replies["/api/drive/about"] = .init(status: 200, body: #"{"about":{"title":"A","year":1999,"directors":["Ann Lee","Bo Chen"],"description":"Long.","cast":[{"name":"Cy","character":"Neo","photo":"p.jpg"},{"name":"Di"}],"trivia":["Fact"]}}"#)
        let a = try await client().about("a.mkv")
        XCTAssertEqual(a?.madeLine, "1999  ·  Directed by Ann Lee, Bo Chen")
        XCTAssertEqual(a?.parts.first, .story)
        XCTAssertEqual(a?.cast, [.init(name: "Cy", character: "Neo", photo: "p.jpg"), .init(name: "Di")])
        XCTAssertEqual(a?.isBare, false)
        StubProtocol.replies["/api/drive/about"] = .init(status: 200, body: #"{"about":null}"#)
        let unknown = try await client().about("a.mkv")
        XCTAssertNil(unknown)
    }

    func testAFilmNeverStartsUnaskedWhenTheHubCannotSay() async throws {
        let none = try await client().confirmations("a.mkv")
        XCTAssertEqual(none, [], "a hub from before this asks nothing")
        StubProtocol.replies["/api/drive/confirm"] = .init(status: 200, body: #"{"confirmations":[{"id":"adults","title":"For adults only","accept":"Yes","deny":"No","blocks":[{"type":"text","size":"large","align":"center","runs":[{"text":"18+","bold":true}]}]}]}"#)
        let asks = try await client().confirmations("a.mkv")
        XCTAssertEqual(asks.map(\.title), ["For adults only"])
        XCTAssertEqual(asks[0].blocks[0].runs?[0].text, "18+")
        for bad in [StubProtocol.Reply(status: 500, body: "{}"), .init(status: 200, body: "<html>")] {
            StubProtocol.replies["/api/drive/confirm"] = bad
            do { _ = try await client().confirmations("a.mkv"); XCTFail("asked nothing") } catch {}
        }
    }

    // MARK: - The player

    private func series() -> Series {
        Series(id: "Lost", folder: "Lost", details: DriveDetails(title: "Lost"), episodes: (1...6).map { Episode(season: 1, number: $0, entry: video("Lost/\($0).mkv")) })
    }
    private func player(_ card: DriveCard, startAt: Int? = nil) -> (FilmModel, TheatreStore, () -> FakeEngine) {
        let person = "test/\(UUID().uuidString)"
        addTeardownBlock { UserDefaults.standard.removeObject(forKey: "drive-places/\(person)") }
        let store = TheatreStore(home: HomeStore(live: false), person: person)
        var engine = FakeEngine()
        let model = FilmModel(store: store, card: card, row: [], startAt: startAt, defaults: defaults) { _ in engine = FakeEngine(); return engine }
        return (model, store, { engine })
    }

    func testAsksWhereToStartOnlyWhenThereIsAPlaceToOffer() {
        let card = DriveCard(video("a.mkv"))
        let (fresh, _, engine) = player(card)
        fresh.agreed()
        XCTAssertEqual(fresh.stage, .opening)
        _ = engine
        let (again, store, _) = player(card)
        let left = Place(pos: 40_000, dur: 100_000, at: 1)
        store.save(card, left)
        again.agreed()
        XCTAssertEqual(again.stage, .resume(left))
        let (told, other, _) = player(card, startAt: 5_000)
        other.save(card, left)
        told.agreed()
        XCTAssertEqual(told.stage, .opening)
        [fresh, told].forEach { $0.close() }
    }

    func testClosingKeepsThePlaceOfTheEpisodeAndItsSeries() async {
        let s = series()
        let (model, store, engine) = player(DriveCard(s, s.episodes[1]))
        model.agreed()
        await wait { model.stage == .showing }
        engine().pos = 50_000
        model.close()
        XCTAssertTrue(engine().closed)
        XCTAssertEqual(store.place(of: "Lost/2.mkv")?.pos, 50_000)
        XCTAssertEqual(SeriesPlace(store.places.series["Lost"])?.path, "Lost/2.mkv")
    }

    func testAfterThreeUntouchedEpisodesItAsksWhetherAnyoneIsWatching() async {
        let s = series()
        let (model, store, engine) = player(DriveCard(s, s.episodes[0]))
        for n in 1...3 {
            model.agreed()
            await wait { model.stage == .showing && model.playing }
            engine().ended = true
            await wait { model.ended }
            XCTAssertEqual(store.place(of: "Lost/\(n).mkv")?.finished, true)
            if n < 3 {
                XCTAssertEqual(model.upNext?.episode?.number, n + 1)
                model.turn(to: model.upNext!)
            }
        }
        XCTAssertNil(model.upNext)
        XCTAssertEqual(model.still?.episode?.number, 4)
        model.keepWatching()
        XCTAssertEqual(model.card.episode?.number, 4)
        XCTAssertEqual(model.stage, .gate)
        model.close()
    }

    func testTheNextEpisodeIsOfferedAtTheCreditsAndThisOneCountsAsWatched() async {
        var s = series()
        s.episodes[0].nextAt = 60
        let (model, store, engine) = player(DriveCard(s, s.episodes[0]))
        model.agreed()
        await wait { model.stage == .showing && model.playing }
        engine().pos = 59_000
        try? await Task.sleep(for: .milliseconds(300))
        XCTAssertNil(model.upNext)
        engine().pos = 60_000
        await wait { model.upNext != nil }
        XCTAssertEqual(model.upNext?.episode?.number, 2)
        XCTAssertFalse(model.ended)
        model.stay()
        try? await Task.sleep(for: .milliseconds(300))
        XCTAssertNil(model.upNext, "a no holds until the end")
        engine().ended = true
        await wait { model.upNext != nil }
        model.turn(to: model.upNext!)
        XCTAssertEqual(store.place(of: "Lost/1.mkv")?.finished, true)
        model.close()
    }

    func testWithoutATimeItIsOfferedFiveSecondsBeforeTheEnd() {
        var e = series().episodes[0]
        XCTAssertEqual([e.offerAt(100_000), e.offerAt(3000), e.offerAt(0)], [95_000, 0, .max])
        e.nextAt = 60
        XCTAssertEqual([e.offerAt(100_000), e.offerAt(50_000)], [60_000, 45_000], "a time past the end is no time")
    }

    func testTroubleEndsTheFilmAndSaysWhich() async {
        let (model, _, engine) = player(DriveCard(video("a.mkv")))
        model.agreed()
        await wait { model.stage == .showing }
        engine().trouble = .lost
        await wait { model.stage == .trouble(.lost) }
        XCTAssertTrue(engine().closed)
    }

    // MARK: - Held down

    private func showing(_ card: DriveCard = DriveCard(video("a.mkv"))) async -> (FilmModel, () -> FakeEngine) {
        let (model, _, engine) = player(card)
        model.agreed()
        await wait { model.stage == .showing && model.playing }
        engine().pos = 50_000
        return (model, engine)
    }

    func testHeldOnTheRightItPlaysTwiceAsFastAndThenAsBefore() async {
        let (model, engine) = await showing()
        model.pickSpeed(1.25)
        model.hold(.forward)
        XCTAssertEqual(model.held, .forward)
        XCTAssertEqual(engine().speed, 2)
        XCTAssertEqual(model.speed, 1.25)
        model.letGo()
        XCTAssertNil(model.held)
        XCTAssertEqual(engine().speed, 1.25)
        XCTAssertTrue(engine().running)
        model.pause()
        model.hold(.forward)
        XCTAssertTrue(engine().running)
        model.letGo()
        XCTAssertFalse(engine().running)
        XCTAssertFalse(model.playing)
        model.close()
    }

    func testHeldOnTheLeftItGoesBackOneJumpAtATime() async {
        let (model, engine) = await showing()
        model.hold(.back)
        XCTAssertFalse(engine().running)
        await wait { !engine().seeks.isEmpty }
        engine().seeking = true
        let asked = engine().seeks.count
        try? await Task.sleep(for: .milliseconds(500))
        XCTAssertEqual(engine().seeks.count, asked, "the last jump hasn't ended")
        engine().seeking = false
        await wait { engine().seeks.count > asked }
        // What the wait took is made up for.
        XCTAssertLessThan(engine().seeks.last!, 49_000)
        XCTAssertEqual(engine().seeks, engine().seeks.sorted(by: >))
        model.letGo()
        XCTAssertTrue(engine().running)
        let after = engine().seeks.count
        try? await Task.sleep(for: .milliseconds(400))
        XCTAssertEqual(engine().seeks.count, after)
        engine().pos = 100
        model.hold(.back)
        await wait { engine().seeks.last == 0 }
        model.close()
    }

    func testNothingLeavesItHeld() async {
        let (model, engine) = await showing()
        // Another control, and a call or leaving the app, which pause it.
        for end in [{ model.seek(to: 10_000) }, { model.pickSpeed(1) }, { model.play() }, { model.pause() }] {
            model.play()
            model.hold(.forward)
            end()
            XCTAssertNil(model.held)
            XCTAssertEqual(engine().speed, 1)
            XCTAssertEqual(engine().running, model.playing)
        }
        // The film ends.
        model.play()
        model.hold(.forward)
        engine().ended = true
        await wait { model.ended }
        XCTAssertNil(model.held)
        XCTAssertEqual(engine().speed, 1)
        XCTAssertFalse(engine().running)
        model.hold(.back)
        XCTAssertNil(model.held, "nothing to hold after the end")
        model.close()
    }

    // MARK: - Out of Continue watching

    func testForgettingTakesItOutOfTheRowAndKeepsTheLikes() async {
        let s = series(), card = DriveCard(s, s.episodes[1])
        let (_, store, _) = player(card)
        store.save(card, Place(pos: 40_000, dur: 100_000, at: 1))
        store.showPlaces()
        let taste = store.taste
        XCTAssertTrue(DriveLibrary.isContinuing(card, store.places))
        await store.forget(card)
        XCTAssertFalse(DriveLibrary.isContinuing(card, store.places))
        XCTAssertTrue(store.places.films["Lost/2.mkv"]!.hasPrefix("0:0:"))
        XCTAssertTrue(store.places.series["Lost"]!.hasPrefix("0:0:") && store.places.series["Lost"]!.hasSuffix(":Lost/2.mkv"))
        XCTAssertEqual(store.taste, taste)
        XCTAssertEqual(store.toast, "Removed from Continue watching")
    }

    // MARK: - The start screen

    func testWhetherThereIsADriveStaysUnknownUntilTheHubSays() async {
        let hub = HubClient(base: "http://hub.test", configuration: StubProtocol.configuration)
        let store = HomeStore(live: false)
        store.attach(hub, session: StoredSession(token: "t", username: "mia", role: "user"), onLost: {}, onUnauthorized: {})
        XCTAssertNil(store.driveEnabled)
        StubProtocol.replies["/api/drive/status"] = .init(status: 500, body: "{}")
        await store.checkDrive()
        XCTAssertNil(store.driveEnabled)
        StubProtocol.replies["/api/drive/status"] = nil // 404: a hub from before the drive
        await store.checkDrive()
        XCTAssertEqual(store.driveEnabled, false)
        StubProtocol.replies["/api/drive/status"] = .init(status: 200, body: #"{"enabled":true,"connected":true,"isAdmin":false}"#)
        await store.checkDrive()
        XCTAssertEqual(store.driveEnabled, true)
        store.detach()
        XCTAssertNil(store.driveEnabled)
    }

    func testTheSameTitleHasTheSameColourAsOnTheWeb() {
        // Worked out with the web's tileColor.
        XCTAssertEqual(["Lost", "The Menu", "Death Note"].map(Stage.tileIndex), [4, 6, 6])
    }
}
