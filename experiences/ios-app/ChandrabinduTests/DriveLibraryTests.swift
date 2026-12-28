import XCTest
@testable import Chandrabindu

func video(_ path: String, _ mtime: Double = 0, kind: DriveKind = .video) -> DriveEntry {
    let cut = path.lastIndex(of: "/")
    return DriveEntry(path: path, name: cut.map { String(path[path.index(after: $0)...]) } ?? path, parent: cut.map { String(path[..<$0]) } ?? "", kind: kind, size: 1, mtime: mtime)
}

/// The same cases as the TV app's library.test.ts, recent.test.ts and titles.test.ts.
final class DriveLibraryTests: XCTestCase {
    private let files = ["Swan (2010)/s.mp4", "Menu/m.mkv", "Loose.2001.mkv", "Lost/S1/1.mkv", "Lost/S1/2.mkv", "Lost/S0/1.mkv", "Home/VID_1.mp4"].map { video($0) }
    private let json = #"""
    {"films": [
      {"file": "Swan (2010)/s.mp4", "title": "Black Swan", "year": 2010, "description": " A dancer. ", "genres": ["Thriller", "Horror"], "keywords": ["ballet"], "poster": "Library/pictures/swan.jpg", "backdrop": "Library/pictures/swan-wide.jpg"},
      {"file": "Menu/m.mkv", "title": "The Menu", "year": 2022, "genres": ["Thriller"], "keywords": ["chef", "island"]},
      {"file": "gone.mkv", "title": "Gone", "genres": ["Drama"]},
      {"file": "Loose.2001.mkv", "title": "Loose"},
      {"file": "Home/VID_1.mp4"},
      null],
     "series": [
      {"folder": "Lost", "title": "Lost", "year": 2004, "description": "On an island.", "genres": ["Mystery", "Thriller"], "keywords": ["plane crash"], "poster": "Library/pictures/lost.jpg", "seasons": [
        {"season": 0, "episodes": [{"episode": 1, "file": "Lost/S0/1.mkv", "title": "Recap"}]},
        {"season": 1, "episodes": [{"episode": 2, "file": "Lost/S1/2.mkv", "title": "Walkabout", "description": "Locke hunts.", "nextAt": 2465}, {"episode": 1, "file": "Lost/S1/1.mkv", "title": "Pilot"}, {"episode": 3, "file": "Lost/S1/3.mkv"}]}]},
      {"folder": "Empty", "title": "Empty", "seasons": []}]}
    """#
    private var lib: DriveLibrary { DriveLibrary(json: Data(json.utf8), videos: files) }
    private func ids(_ cards: [DriveCard]) -> [String] { cards.map(\.id) }

    func testAnEpisodeSaysWhenTheNextOneIsOffered() {
        XCTAssertEqual(lib.series[0].episodes.map(\.nextAt), [nil, 2465, nil])
    }

    func testFilmsGetTheirDetailsByPath() {
        let swan = lib.plain[0]
        XCTAssertEqual(swan.details, DriveDetails(title: "Black Swan", year: 2010, description: "A dancer.", genres: ["Thriller", "Horror"], keywords: ["ballet"], poster: "Library/pictures/swan.jpg", backdrop: "Library/pictures/swan-wide.jpg"))
        XCTAssertEqual(DriveTitles.title(swan), "Black Swan")
        XCTAssertEqual(DriveTitles.title(DriveLibrary(json: nil, videos: [video("Loose.2001.mkv")]).plain[0]), "Loose (2001)")
        XCTAssertEqual(lib.plain.map(\.path), ["Swan (2010)/s.mp4", "Menu/m.mkv", "Loose.2001.mkv"])
    }

    func testAVideoNobodyListedIsNowhere() {
        XCTAssertFalse(lib.plain.map(\.path).contains("Home/VID_1.mp4"))
        let rows = lib.rows(.home, places: Places(films: ["Home/VID_1.mp4": "60000:100000:5"]), taste: Taste(suggested: ["Home/VID_1.mp4"]))
        XCTAssertFalse(rows.flatMap { ids($0.cards) }.contains("Home/VID_1.mp4"))
    }

    func testASeriesListsTheEpisodesThatExistSpecialsLast() {
        XCTAssertEqual(lib.series.count, 1)
        let lost = lib.series[0]
        XCTAssertEqual([lost.id, lost.title, lost.details.description], ["Lost", "Lost", "On an island."])
        XCTAssertEqual(lost.episodes.map { [String($0.season), String($0.number), $0.title, $0.description] },
                       [["1", "1", "Pilot", nil], ["1", "2", "Walkabout", "Locke hunts."], ["0", "1", "Recap", nil]])
    }

    func testWithoutAReadableLibraryEverythingIsStillThere() {
        let files = ["A.mkv", "Show/Show.S01E01.mkv", "Show/Show.S01E02.mkv"].map { video($0) }
        for bad in [nil, "", "{oops", "null", "[]", #"{"films":3,"series":{}}"#] {
            let l = DriveLibrary(json: bad.map { Data($0.utf8) }, videos: files)
            XCTAssertEqual(l.plain.map(\.path), ["A.mkv"])
            XCTAssertEqual(l.series.map(\.title), ["Show"])
        }
        XCTAssertEqual(DriveLibrary(json: Data(("\u{FEFF}" + json).utf8), videos: self.files).series.count, 1)
    }

    func testOneRowPerGenreTheWidestLast() {
        let rows = DriveLibrary.genreRows(lib.plain.map { DriveCard($0) } + lib.series.map { DriveCard($0) })
        XCTAssertEqual(rows.map(\.label), ["Horror", "Mystery", "Thriller", "More films"])
        XCTAssertEqual(rows.map { ids($0.cards) }, [["Swan (2010)/s.mp4"], ["Lost"], ["Swan (2010)/s.mp4", "Menu/m.mkv", "Lost"], ["Loose.2001.mkv"]])
        // The narrow groups come first, in the library's order; a name nothing has is no row.
        var first = lib
        first.narrow = ["mystery", "Eerie", "Thriller"]
        XCTAssertEqual(first.rows(.home, places: Places(), taste: Taste()).map(\.label).suffix(4), ["Mystery", "Thriller", "Horror", "More films"])
        XCTAssertEqual(first.rows(.films, places: Places(), taste: Taste()).map(\.label).suffix(2), ["Thriller", "Horror"])
        XCTAssertEqual(DriveLibrary(json: Data(#"{"films": [], "rows": ["Eerie", 3, " "]}"#.utf8), videos: []).narrow, ["Eerie"])
        // This person's own choice and order of them; the ones that don't suit them are gone, the rest stay.
        let own = { (rows: [String]) in Array(first.rows(.home, places: Places(), taste: Taste(rows: rows)).map(\.label).dropFirst(2)) }
        XCTAssertEqual(own(["Thriller", "Mystery"]), ["Thriller", "Mystery", "Horror", "More films"])
        XCTAssertEqual(own(["thriller"]), ["Thriller", "Horror", "More films"])
        XCTAssertEqual(own([]), ["Horror", "More films"])
        // The best matches start each row; the others keep the library's order.
        let thrillers = lib.rows(.home, places: Places(), taste: Taste(best: ["Lost", "gone.mkv", "Menu/m.mkv"])).first { $0.label == "Thriller" }!
        XCTAssertEqual(ids(thrillers.cards), ["Lost", "Menu/m.mkv", "Swan (2010)/s.mp4"])
    }

    func testHomeRows() {
        let places = Places(films: ["Menu/m.mkv": "60000:100000:5", "Lost/S1/1.mkv": "400:1000:9"], series: ["Lost": "400:1000:9:Lost/S1/1.mkv"])
        let rows = lib.rows(.home, places: places, taste: Taste(suggested: ["Lost", "gone.mkv", "Lost"], wanted: [Wanted(title: "Heat", year: 1995, why: "Tense.")]))
        XCTAssertEqual(rows.map(\.label), ["Continue watching", "Recently added", "You might like", "Worth adding to the drive", "Series", "Horror", "Mystery", "Thriller", "More films"])
        // Carries on with the episode itself.
        XCTAssertEqual(ids(rows[0].cards), ["Lost/S1/1.mkv", "Menu/m.mkv"])
        XCTAssertEqual(rows[0].cards[0].episode?.number, 1)
        XCTAssertEqual(ids(rows[2].cards), ["Lost"])
        let heat = rows[3].cards[0]
        XCTAssertTrue(heat.wanted)
        XCTAssertEqual([heat.id, heat.title, heat.entry.details?.description], ["wanted:Heat (1995)", "Heat", "Tense."])
        XCTAssertEqual(Set(rows.map(\.id)).count, rows.count)
    }

    func testFilmsAndSeriesHaveRowsOfTheirOwnKind() {
        let taste = Taste(suggested: ["Lost", "Menu/m.mkv"], wanted: [Wanted(title: "Heat", year: 1995, why: "Tense.")])
        let places = Places(films: ["Menu/m.mkv": "60000:100000:5"], series: ["Lost": "400:1000:9:Lost/S1/1.mkv"])
        let films = lib.rows(.films, places: places, taste: taste)
        XCTAssertEqual(films.map(\.label), ["Continue watching", "Recently added", "You might like", "All films", "Horror", "Thriller"])
        XCTAssertEqual(ids(films[3].cards), ["Swan (2010)/s.mp4", "Loose.2001.mkv", "Menu/m.mkv"])
        // One series is not listed again under each of its genres.
        let series = lib.rows(.series, places: places, taste: taste)
        XCTAssertEqual(series.map(\.label), ["Continue watching", "All series"])
        XCTAssertEqual(series.map { ids($0.cards) }, [["Lost/S1/1.mkv"], ["Lost"]])
    }

    func testWhatWasSeenIsOnlyInWatchItAgain() {
        let swan = "Swan (2010)/s.mp4", menu = "Menu/m.mkv", loose = "Loose.2001.mkv", taste = Taste(suggested: [swan, "Lost"])
        // Swan was seen, Loose was seen and barely started again, and The Menu is being watched a second time.
        let places = Places(films: [swan: "99000:100000:5", loose: "0:100000:8", "seen:\(loose)": "99000:100000:7", menu: "60000:100000:9", "seen:\(menu)": "99000:100000:3"])
        let home = lib.rows(.home, places: places, taste: taste)
        XCTAssertEqual(home.map(\.label), ["Continue watching", "Recently added", "You might like", "Watch it again", "Series", "Mystery", "Thriller"])
        XCTAssertEqual(home.map { ids($0.cards) }, [[menu], ["Lost"], ["Lost"], [loose, swan], ["Lost"], ["Lost"], ["Lost"]])
        let films = lib.rows(.films, places: places, taste: taste)
        XCTAssertEqual(films.map(\.label), ["Continue watching", "Watch it again"])
        XCTAssertEqual(films.map { ids($0.cards) }, [[menu], [loose, swan]])
        XCTAssertEqual(ids(DriveFinder(lib).find("swan")), [swan])
    }

    func testASeriesIsSeenAfterItsLastEpisodeOrOnceEveryEpisodeWas() {
        func shown(_ films: [String: String], _ series: [String: String] = [:]) -> [String] {
            lib.rows(.series, places: Places(films: films, series: series), taste: Taste()).map(\.label)
        }
        XCTAssertEqual(shown([:], ["Lost": "990:1000:5:Lost/S0/1.mkv"]), ["Watch it again"])
        XCTAssertEqual(shown([:], ["Lost": "990:1000:5:Lost/S1/2.mkv"]), ["Continue watching", "All series"])
        let every = ["Lost/S1/1.mkv": "400:1000:9", "seen:Lost/S1/1.mkv": "990:1000:1", "seen:Lost/S1/2.mkv": "990:1000:2", "Lost/S0/1.mkv": "990:1000:3"]
        XCTAssertEqual(shown(every, ["Lost": "400:1000:9:Lost/S1/1.mkv"]), ["Continue watching"])
        XCTAssertEqual(shown(every), ["Watch it again"])
    }

    func testForgetting() {
        let l = lib, lost = l.series[0], menu = DriveCard(l.plain[1])
        let places = Places(films: ["Menu/m.mkv": "60000:100000:5", "Swan (2010)/s.mp4": "99000:100000:5", "Lost/S1/1.mkv": "990:1000:8", "Lost/S1/2.mkv": "400:1000:9"],
                            series: ["Lost": "400:1000:9:Lost/S1/2.mkv"])
        // A series wherever its card stands: in the row, in its own row, or an episode the search found.
        let shows = [DriveCard(lost, lost.episodes[1]), DriveCard(lost), DriveCard(lost, lost.episodes[2])]
        for c in [menu] + shows { XCTAssertTrue(DriveLibrary.isContinuing(c, places)) }
        XCTAssertFalse(DriveLibrary.isContinuing(DriveCard(l.plain[0]), places))
        XCTAssertFalse(DriveLibrary.isContinuing(DriveCard(l.plain[2]), places))

        XCTAssertEqual(DriveLibrary.forget(menu, places, now: 77), Places(films: ["Menu/m.mkv": "0:0:77"]))
        let gone = Places(films: ["Lost/S1/1.mkv": "0:0:77", "Lost/S1/2.mkv": "0:0:77"], series: ["Lost": "0:0:77:Lost/S1/2.mkv"])
        for c in shows { XCTAssertEqual(DriveLibrary.forget(c, places, now: 77), gone) }

        for c in [menu] + shows {
            XCTAssertFalse(DriveLibrary.isContinuing(c, gone))
            XCTAssertNil(CardWords(c, gone).progress)
        }
        XCTAssertFalse(l.rows(.home, places: gone, taste: Taste()).contains { $0.id == "continue" })
        XCTAssertNil(lost.resume(SeriesPlace(gone.series["Lost"])))
    }

    func testAPlaceWithoutALengthIsNone() {
        XCTAssertNil(SeriesPlace("0:0:77:Lost/S1/2.mkv"))
        XCTAssertNil(SeriesPlace("5:-1:77:Lost/S1/2.mkv"))
        XCTAssertEqual(SeriesPlace("0:1:77:a:b.mkv")?.path, "a:b.mkv")
        let film = Place("0:0:77")
        XCTAssertEqual([film?.offered, film?.finished], [false, false])
    }

    func testGoingBackTwiceAsFast() {
        XCTAssertEqual(DriveTime.rewind(60_000, after: 0), 60_000)
        XCTAssertEqual(DriveTime.rewind(60_000, after: 1_500), 57_000)
        XCTAssertEqual(DriveTime.rewind(2_000, after: 1_500), 0)
    }

    func testRecentlyAdded() {
        func show(_ t: String, _ times: Double...) -> Series {
            Series(id: "tv/\(t)", folder: "tv/\(t)", details: DriveDetails(title: t), episodes: times.enumerated().map { Episode(season: 1, number: $0 + 1, entry: video("tv/\(t)/S01E0\($0 + 1).mkv", $1)) })
        }
        func recent(_ f: [DriveEntry], _ s: [Series]) -> [String] { ids(DriveLibrary.recentlyAdded(f, s, limit: 30)) }
        XCTAssertEqual(recent([video("a.mkv", 50), video("b.mkv", 20)], [show("Old", 10), show("Lost", 30)]), ["a.mkv", "tv/Lost", "b.mkv", "tv/Old"])
        // Dated by its newest episode wherever that sits.
        XCTAssertEqual(recent([video("a.mkv", 50)], [show("Lost", 1, 90, 2)]), ["tv/Lost", "a.mkv"])
        let many = recent((1...30).map { video("f\($0).mkv", Double($0) * 10) }, [show("New", 295), show("Older", 5)])
        XCTAssertEqual(many.count, 30)
        XCTAssertEqual(Array(many.prefix(3)) + [many[29]], ["f30.mkv", "tv/New", "f29.mkv", "f2.mkv"])
        // Ties keep the given order.
        XCTAssertEqual(recent([video("b.mkv", 5), video("a.mkv", 5)], [show("Z", 5), show("A", 5)]), ["b.mkv", "a.mkv", "tv/Z", "tv/A"])
    }

    func testPickFollowsTheCardInItsRowElseTheFirst() {
        let rows = lib.rows(.home, places: Places(), taste: Taste())
        XCTAssertEqual(DriveLibrary.pick(rows, row: "genre/thriller", id: "Lost", series: nil)?.id, "Lost")
        XCTAssertEqual(DriveLibrary.pick(rows, row: "series", id: "Lost/S1/2.mkv", series: "Lost")?.id, "Lost")
        XCTAssertEqual(DriveLibrary.pick(rows, row: "continue", id: "gone", series: nil), rows[0].cards[0])
        XCTAssertNil(DriveLibrary.pick([], row: nil, id: nil, series: nil))
    }

    func testSearch() {
        let finder = DriveFinder(lib)
        let find = { (q: String) in self.ids(finder.find(q)) }
        XCTAssertEqual(find("sw"), ["Swan (2010)/s.mp4"])
        XCTAssertEqual(find("menu"), ["Menu/m.mkv"])
        XCTAssertEqual(find("the m"), ["Menu/m.mkv"])
        XCTAssertEqual(find("thriller"), ["Swan (2010)/s.mp4", "Menu/m.mkv", "Lost"])
        XCTAssertEqual(find("ballet"), ["Swan (2010)/s.mp4"])
        XCTAssertEqual(find("island"), ["Menu/m.mkv"])
        XCTAssertEqual(find("2022"), ["Menu/m.mkv"])
        XCTAssertEqual(find("horror 2010"), ["Swan (2010)/s.mp4"])
        // A series once by its name, an episode by its own.
        XCTAssertEqual(find("lost"), ["Lost"])
        XCTAssertEqual(find("walk"), ["Lost/S1/2.mkv"])
        XCTAssertEqual(find("lost pilot"), ["Lost/S1/1.mkv"])
        XCTAssertEqual(find("vid"), [])
        XCTAssertEqual(find("zzz"), [])
        XCTAssertEqual(find(" "), ["Swan (2010)/s.mp4", "Menu/m.mkv", "Loose.2001.mkv", "Lost"])
    }

    func testWhatTheAiFoundIsFoundByItselfAfterwardsAndNeverShown() {
        func find(_ l: DriveLibrary, _ q: String) -> [String] { ids(DriveFinder(l).find(q)) }
        XCTAssertEqual(find(lib, "aronofsky"), [])
        let words = ["aronofski", "darren aronofsky"]
        let once = lib.with(Found(ids: ["Swan (2010)/s.mp4", "Lost"], words: words))
        for q in words { XCTAssertEqual(find(once, q), ["Swan (2010)/s.mp4", "Lost"]) }
        // The next answer to the same words takes the wrong one back.
        let again = once.with(Found(ids: ["Swan (2010)/s.mp4"], words: words))
        XCTAssertEqual(find(again, "aronofski"), ["Swan (2010)/s.mp4"])
        XCTAssertEqual(again.with(Found(ids: [], words: words)), again)
        let shown = CardWords(DriveCard(again.plain[0]), Places())
        XCTAssertFalse("\(shown)".contains("aronofski"))
        XCTAssertEqual(Found(ids: [], words: []).text, "The AI found nothing that fits")
        XCTAssertEqual(Found(ids: ["a"], words: []).text, "Found 1")
    }

    func testWhatACardSays() {
        let l = lib, lost = l.series[0]
        let places = Places(films: ["Menu/m.mkv": "1200000:7800000:5", "Lost/S1/2.mkv": "600000:2280000:9"])
        let swan = CardWords(DriveCard(l.plain[0]), places)
        XCTAssertEqual([swan.info, swan.under, swan.about], ["2010  ·  Thriller, Horror", "2010", "A dancer."])
        XCTAssertNil(swan.progress)
        let menu = CardWords(DriveCard(l.plain[1]), places)
        XCTAssertEqual([menu.info, menu.under], ["2022  ·  Thriller  ·  1 h 50 min left", "1 h 50 min left"])
        XCTAssertEqual(menu.progress!, 1200000 / 7800000, accuracy: 0.0001)
        XCTAssertEqual(CardWords(DriveCard(lost), places).info, "2004  ·  2 seasons, 3 episodes  ·  Mystery, Thriller")
        let episode = CardWords(DriveCard(lost, lost.episodes[1]), places)
        XCTAssertEqual([episode.info, episode.under, episode.about], ["S1 E2, Walkabout  ·  28 min left", "S1 E2, Walkabout", "Locke hunts."])
    }

    // MARK: - File names

    func testCleanTitle() {
        for (name, title) in [
            "The.Movie.2019.1080p.mkv": "The Movie (2019)", "Some_Film_(2004)_[x264].mp4": "Some Film (2004)", "Holiday.720p.WEBRip.mkv": "Holiday",
            "Birthday party.mov": "Birthday party", "Song - Artist.mp3": "Song - Artist",
            "Mulholland.Drive.2001.Criterion.1080p.BluRay.x264-Console.mkv": "Mulholland Drive (2001)",
            "Blade.Runner.2049.2017.2160p.mkv": "Blade Runner 2049 (2017)", "Blade.Runner.2049.2017.mkv": "Blade Runner 2049 (2017)",
            "2001.A.Space.Odyssey.1968.mkv": "2001 A Space Odyssey (1968)", "[YTS] Black Swan (2010) [1080p].mp4": "Black Swan (2010)",
            "Lost.S01E01.x265.mkv": "Lost S01E01", "1080p.mkv": "1080p", "2019.mp4": "2019", ".hidden": ".hidden",
        ] { XCTAssertEqual(DriveTitles.clean(name), title, name) }
    }

    func testArtwork() {
        XCTAssertEqual(DriveTitles.artwork("Movie.mkv", folder: ["poster.png", "Movie-poster.jpg", "fanart.jpg"].map { video($0) }), DriveArt(poster: "Movie-poster.jpg", backdrop: "fanart.jpg"))
        XCTAssertEqual(DriveTitles.artwork("Movie.mkv", folder: [video("poster.png")]).backdrop, "poster.png")
        XCTAssertNil(DriveTitles.artwork("a.mkv", folder: [video("a.mkv"), video("photo.jpg")]).poster)
    }

    func testNextInTheRowIsOfTheSameKind() {
        let row = [video("a.mkv"), video("b.mp3", kind: .audio), video("c.mkv")]
        XCTAssertEqual(DriveTitles.next(in: row, after: "a.mkv")?.path, "c.mkv")
        XCTAssertNil(DriveTitles.next(in: row, after: "c.mkv"))
        XCTAssertNil(DriveTitles.next(in: row, after: "gone.mkv"))
    }
}
