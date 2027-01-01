import XCTest
@testable import Chandrabindu

/// The same cases as the TV app's series.test.ts, resume.test.ts and subtitles.test.ts.
final class DriveSeriesTests: XCTestCase {
    private let files = ["TV/Lost/Season 1/Lost.S01E01.mkv", "TV/Lost/Season 1/Lost.S01E02.mkv", "TV/Lost/Season 2/Lost.S02E01.mkv", "TV/Lost/Season 2/Lost.S02E02.mkv"].map { video($0) }
    private var lost: Series { SeriesFinder.detect(files, listed: [])[0] }

    func testEpisodeOf() {
        for (name, want) in ["Lost.S01E02.mkv": [1, 2], "lost s1e2": [1, 2], "Show 1x02.mp4": [1, 2], "Show_S10E113.mkv": [10, 113]] {
            XCTAssertEqual(SeriesFinder.episode(of: name).map { [$0.season, $0.number] }, want, name)
        }
        for name in ["Movie.1080p.mkv", "Mass1x02", "S01E0123", "1920x1080 clip.mp4", "Bless1e2.mkv"] { XCTAssertNil(SeriesFinder.episode(of: name), name) }
    }

    func testDetect() {
        let found = SeriesFinder.detect(files + [video("Films/Film.2001.mkv"), video("Clips/one.S01E01.mkv")], listed: [])
        XCTAssertEqual(found.map(\.id), ["TV/Lost"])
        XCTAssertEqual(found[0].title, "Lost")
        XCTAssertEqual(found[0].episodes.map { [$0.season, $0.number] }, [[1, 1], [1, 2], [2, 1], [2, 2]])
        XCTAssertEqual(found[0].episodes[0].label, "Episode 1")
        let loose = ["TV/Show.A.S01E01.mkv", "TV/Show.A.S01E02.mkv", "TV/Show.B.S01E01.mkv", "TV/Show.B.S01E02.mkv"].map { video($0) }
        XCTAssertEqual(SeriesFinder.detect(loose, listed: []).map(\.id), ["TV|show a", "TV|show b"])
        XCTAssertEqual(SeriesFinder.detect([loose[0]], listed: []), [])
        let named = ["The.Office.US.2005.720p/Season 1/a.S01E01.mkv", "The.Office.US.2005.720p/Season 1/a.S01E02.mkv"].map { video($0) }
        XCTAssertEqual(SeriesFinder.detect(named, listed: [])[0].title, "The Office US (2005)")
    }

    func testListedFoldersAreNeverGroupedByName() {
        let listed = Series(id: "TV/Lost", folder: "TV/Lost", details: DriveDetails(title: "Lost"), episodes: files.prefix(2).enumerated().map { Episode(season: 1, number: $0 + 1, entry: $1) })
        let other = ["Z/Zed.S01E01.mkv", "Z/Zed.S01E02.mkv", "A/Able.S01E01.mkv", "A/Able.S01E02.mkv"].map { video($0) }
        let all = SeriesFinder.detect(files + other, listed: [listed])
        XCTAssertEqual(all.map(\.title), ["Lost", "Able", "Zed"])
        XCTAssertEqual(all[0].episodes.count, 2)
    }

    func testEpisodeListAndNext() {
        func ep(_ s: Int, _ n: Int, _ t: String? = nil) -> Episode { Episode(season: s, number: n, title: t, entry: video("TV/Lost/S\(s)E\(n).mkv")) }
        let show = Series(id: "TV/Lost", folder: "TV/Lost", details: DriveDetails(title: "Lost"), episodes: SeriesFinder.sorted([ep(0, 1), ep(1, 2), ep(2, 1), ep(1, 1, "Pilot")]))
        XCTAssertEqual(show.info, "3 seasons, 4 episodes")
        XCTAssertEqual(show.seasons, [1, 2, 0])
        XCTAssertEqual(show.episodes.map { show.next(after: $0.id)?.code }, ["S1 E2", "S2 E1", "Special 1", nil])
        XCTAssertNil(show.next(after: "nope"))
        XCTAssertEqual([show.episodes[0].long, show.episodes[0].label, show.episodes[3].long, show.episodes[3].label], ["Season 1, episode 1", "Pilot", "Special 1", "Episode 1"])
    }

    // MARK: - Places

    func testPlaces() {
        XCTAssertFalse(Place(pos: 29_999, dur: 100_000, at: 0).offered)
        XCTAssertTrue(Place(pos: 30_000, dur: 100_000, at: 0).offered)
        XCTAssertFalse(Place(pos: 95_000, dur: 100_000, at: 0).offered)
        XCTAssertFalse(Place(pos: 40_000, dur: 0, at: 0).offered)
        XCTAssertEqual(Place("40000:100000"), Place(pos: 40_000, dur: 100_000, at: 0))
        XCTAssertEqual(Place(Place(pos: 1, dur: 2, at: 3).text), Place(pos: 1, dur: 2, at: 3))
        for bad in ["a:b:c", "1", "1:2:3:4", "", "1:2:"] { XCTAssertNil(Place(bad), bad) }
        XCTAssertNil(Place(nil))
        XCTAssertTrue(Place(pos: 95, dur: 100, at: 0).finished)
        XCTAssertFalse(Place(pos: 94, dur: 100, at: 0).finished)
        XCTAssertFalse(Place(pos: 5, dur: 0, at: 0).finished)
    }

    func testPlaceToKeep() {
        XCTAssertNil(Place.toKeep(pos: 40_000, dur: 0, at: 7))
        XCTAssertEqual(Place.toKeep(pos: 40_000, dur: 100_000, at: 7)?.text, "40000:100000:7")
        // Started over: neither offered nor watched.
        XCTAssertEqual(Place.toKeep(pos: 9_000, dur: 100_000, at: 7)?.text, "0:100000:7")
    }

    func testSeriesPlaceKeepsAColonInThePath() {
        let p = SeriesPlace(path: "TV/Lost: Pilot.mkv", place: Place(pos: 1, dur: 2, at: 3))
        XCTAssertEqual(p.text, "1:2:3:TV/Lost: Pilot.mkv")
        XCTAssertEqual(SeriesPlace(p.text), p)
        XCTAssertNil(SeriesPlace("1:2:3:"))
        XCTAssertNil(SeriesPlace("x:2:3:p"))
    }

    func testSeriesResume() {
        let lost = lost
        func at(_ i: Int, _ pos: Int) -> [String]? {
            lost.resume(SeriesPlace(path: files[i].path, place: Place(pos: pos, dur: 100_000, at: 9))).map { [$0.episode.id, String($0.at)] }
        }
        XCTAssertEqual(at(1, 40_000), [files[1].path, "40000"])
        // Finished: the next, across seasons.
        XCTAssertEqual(at(1, 99_000), [files[2].path, "0"])
        XCTAssertNil(at(3, 99_000))
        XCTAssertNil(lost.resume(SeriesPlace(path: "gone.mkv", place: Place(pos: 1, dur: 2, at: 0))))
        XCTAssertNil(lost.resume(nil))
    }

    func testTimes() {
        XCTAssertEqual(DriveTime.clock(2_480_000), "41:20")
        XCTAssertEqual(DriveTime.clock(3_723_000), "1:02:03")
        XCTAssertEqual(DriveTime.left(600_000, 2_280_000), "28 min left")
        XCTAssertEqual(DriveTime.left(0, 62 * 60_000), "1 h 2 min left")
        XCTAssertEqual(DriveTime.left(0, 60 * 60_000), "1 h left")
        XCTAssertEqual(DriveTime.left(59_990, 60_000), "1 min left")
        // Paused with -28:00 on the clock, which hides the part of a second.
        XCTAssertEqual(DriveTime.left(0, 28 * 60_000 + 400), "28 min left")
        XCTAssertEqual(DriveTime.left(0, 28 * 60_000 - 600), "28 min left")
        XCTAssertEqual(DriveTime.seek(5_000, 60_000, by: -10_000), 0)
        XCTAssertEqual(DriveTime.seek(55_000, 60_000, by: 10_000), 60_000)
        XCTAssertEqual(DriveTime.seek(5_000, 0, by: 10_000), 15_000)
    }

    // MARK: - Subtitles

    private func file(_ n: String) -> DriveEntry { video("Films/" + n, kind: n.hasSuffix("mkv") ? .video : .other) }

    func testSubtitleFiles() {
        let alone = Subtitle.files(for: "Movie.mkv", in: ["Movie.mkv", "a.srt", "b.vtt", "c.sub", "d.ass", "notes.txt"].map(file))
        XCTAssertEqual(alone.map(\.path), ["Films/a.srt", "Films/b.vtt"])
        let folder = ["Movie.mkv", "Movie.2001.1080p.mkv", "Other.mkv", "Movie.en.srt", "Movie.2001.REPACK.EngHi.srt", "Movie.forced.en.srt", "Other.srt"].map(file)
        let a = Subtitle.files(for: "Movie.mkv", in: folder)
        XCTAssertEqual(a.map(\.path), ["Films/Movie.en.srt", "Films/Movie.2001.REPACK.EngHi.srt", "Films/Movie.forced.en.srt"])
        XCTAssertEqual(a.map(\.label), ["English", "English (SDH)", "English (forced)"])
        XCTAssertEqual(a.map(\.lang), ["en", "en", "en"])
        XCTAssertEqual(Subtitle.files(for: "Movie.2001.1080p.mkv", in: folder).map(\.path), ["Films/Movie.2001.REPACK.EngHi.srt"])
        XCTAssertEqual(Subtitle.files(for: "Other.mkv", in: folder).map(\.path), ["Films/Other.srt"])
    }

    func testSubtitleNames() {
        XCTAssertEqual(Subtitle.files(for: "Movie.mkv", in: ["Movie.mkv", "Movie.srt"].map(file)), [Subtitle(path: "Films/Movie.srt", lang: nil, label: "Movie")])
        let long = String(repeating: "A", count: 28)
        XCTAssertEqual(Subtitle.files(for: "x.mkv", in: [file(long + ".srt")])[0].label, long)
        XCTAssertEqual(Subtitle.files(for: "x.mkv", in: [file(long + "B.srt")])[0].label, String(repeating: "A", count: 27) + "…")
        XCTAssertEqual(Subtitle.files(for: "M.mkv", in: ["M.mkv", "N.mkv", "M.hin.srt", "M.French.vtt"].map(file)).map(\.label), ["Hindi", "French"])
        XCTAssertEqual(Subtitle.trackLabels([("eng", "DTS"), ("en-GB", ""), ("eng", "Director's Commentary"), (nil, "x"), ("hin", "SDH")]),
                       ["English", "English 2", "English, commentary", "Track 4", "Hindi (SDH)"])
    }

    func testCues() {
        let srt = "\u{FEFF}1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Hello</i>\r\n\r\n2\r\n00:00:03,000 --> 00:00:04,000\r\n{\\an8}Line one\r\nLine two\r\n"
        XCTAssertEqual(Subtitle.cues(srt), [Cue(start: 1, end: 2.5, text: "Hello"), Cue(start: 3, end: 4, text: "Line one\nLine two")])
        let vtt = "WEBVTT\n\nNOTE hi\n\nintro\n00:01.000 --> 00:02.000 align:start\nHi\n\ngarbage block\n\n01:00:00.500 --> 01:00:01.000\nLate\n\n00:05.000 --> 00:04.000\n\n"
        XCTAssertEqual(Subtitle.cues(vtt), [Cue(start: 1, end: 2, text: "Hi"), Cue(start: 3600.5, end: 3601, text: "Late")])
        XCTAssertEqual(Subtitle.cues(""), [])
        let one = [Cue(start: 1, end: 2, text: "Hello")]
        XCTAssertEqual([0.5, 1, 1.2, 2].map { Cue.at(one, $0) }, [nil, "Hello", "Hello", nil])
    }

    func testTheSubtitleChoiceCarriesOver() {
        let en = Subtitle(path: "a.en.srt", lang: "en", label: "English"), none = Subtitle(path: "a.srt", lang: nil, label: "a")
        XCTAssertEqual([nil, en, none].map(Subtitle.choice), ["off", "en", "on"])
        XCTAssertNil(Subtitle.pick(nil, from: [en, none]))
        XCTAssertNil(Subtitle.pick("off", from: [en, none]))
        XCTAssertEqual(Subtitle.pick("en", from: [none, en]), en)
        XCTAssertEqual(Subtitle.pick("on", from: [en, none]), none)
        XCTAssertNil(Subtitle.pick("fr", from: [en, none]))
    }
}
