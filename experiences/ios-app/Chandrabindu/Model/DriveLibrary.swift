import Foundation

/// One card: a file, a whole series (with its first episode as `entry`), one episode of it, or something `wanted` that isn't on the drive.
struct DriveCard: Equatable, Identifiable {
    var entry: DriveEntry
    var series: Series?
    var episode: Episode?
    var wanted = false

    /// What it is known by, for its place in a row and its rating: a path, or a series' id.
    var id: String { series != nil && episode == nil ? series!.id : entry.path }
    var title: String { series?.title ?? DriveTitles.title(entry) }

    init(_ entry: DriveEntry) { self.entry = entry }
    init(_ series: Series) { entry = series.episodes[0].entry; self.series = series }
    init(_ series: Series, _ episode: Episode) { entry = episode.entry; self.series = series; self.episode = episode }

    /// The hub knows it by this name too (lib/driveTaste.ts).
    init(_ w: Wanted) {
        entry = DriveEntry(path: "wanted:\(w.title)\(w.year.map { " (\($0))" } ?? "")", name: w.title, kind: .video)
        entry.details = DriveDetails(title: w.title, year: w.year, description: w.why)
        wanted = true
    }
}

/// `id` is unique on the page; the cards are in order.
struct DriveRow: Equatable, Identifiable {
    var id: String
    var label: String
    var cards: [DriveCard]
}

/// A title the hub suggests adding.
struct Wanted: Decodable, Equatable {
    var title: String
    var year: Int?
    var why: String?
}

/// From the hub: this person's likes (1) and dislikes (-1) by card id, and what they suggest. `due`: ask again and wait for new titles.
struct Taste: Decodable, Equatable {
    var ratings: [String: Int] = [:]
    var suggested: [String] = []
    var wanted: [Wanted] = []
    var due: Bool?
    /// The narrow groups that suit them, best first. An older hub doesn't say.
    var rows: [String]?
    /// Ids that go first in each row, best match first.
    var best: [String]?
}

/// The hub's answer to an AI search: the films (by path) and series (by folder) that fit, and the words it keeps on them.
struct Found: Decodable, Equatable {
    var ids: [String]
    var words: [String]
    var text: String { ids.isEmpty ? "The AI found nothing that fits" : "Found \(ids.count)" }
}

/// The Theatre's pages with rows.
enum RowsPage: Hashable { case home, films, series }

/// Theatre/Library/library.json, the one file that says what the films and series on the drive are, and what the Theatre makes of
/// it: the rows, the genres and the search (the TV app's library.ts). A video that is neither a listed film nor an episode is in none of them. Its paths start from the top of the drive.
struct DriveLibrary: Equatable {
    /// Films.
    var plain: [DriveEntry] = []
    var series: [Series] = []
    /// The narrow groups. Each person sees the ones that suit them.
    var narrow: [String] = []

    static let file = "Theatre/Library/library.json"
    static let maxBytes = 16 << 20

    // MARK: - Reading it

    private static func str(_ x: Any?) -> String? {
        let s = (x as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        return s?.isEmpty == false ? s : nil
    }

    private static func nat(_ x: Any?) -> Int? {
        guard let n = x as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(), let i = Int(exactly: n.doubleValue), i >= 0 else { return nil }
        return i
    }

    private static func objects(_ x: Any?) -> [[String: Any]] { (x as? [Any])?.compactMap { $0 as? [String: Any] } ?? [] }
    private static func words(_ x: Any?) -> [String] { (x as? [Any])?.compactMap(str) ?? [] }

    private static func details(_ x: [String: Any]) -> DriveDetails? {
        str(x["title"]).map {
            DriveDetails(title: $0, year: nat(x["year"]), description: str(x["description"]), genres: words(x["genres"]), keywords: words(x["keywords"]),
                         found: words(x["found"]), poster: str(x["poster"]), backdrop: str(x["backdrop"]))
        }
    }

    init(plain: [DriveEntry] = [], series: [Series] = []) {
        self.plain = plain; self.series = series
    }

    /// What is listed but not among `videos` is left out; without a readable file, series are still found by their file names.
    init(json: Data?, videos: [DriveEntry]) {
        let o = json.flatMap { try? JSONSerialization.jsonObject(with: $0.starts(with: [0xEF, 0xBB, 0xBF]) ? $0.dropFirst(3) : $0) } as? [String: Any]
        var films: [String: DriveDetails] = [:]
        for f in Self.objects(o?["films"]) { if let path = f["file"] as? String, let d = Self.details(f) { films[path] = d } }
        let all = videos.map { v in
            guard let d = films[v.path] else { return v }
            var v = v
            v.details = d
            return v
        }
        let byPath = Dictionary(all.map { ($0.path, $0) }, uniquingKeysWith: { $1 })
        var folders = Set<String>()
        let listed = Self.objects(o?["series"]).compactMap { s -> Series? in
            guard let folder = Self.str(s["folder"]), let d = Self.details(s) else { return nil }
            var paths = Set<String>()
            let episodes = Self.objects(s["seasons"]).flatMap { n in
                Self.objects(n["episodes"]).compactMap { e -> Episode? in
                    // Listed twice, a file or a folder would be two cards with one id.
                    guard let season = Self.nat(n["season"]), let number = Self.nat(e["episode"]), let entry = (e["file"] as? String).flatMap({ byPath[$0] }),
                          paths.insert(entry.path).inserted else { return nil }
                    return Episode(season: season, number: number, title: Self.str(e["title"]), description: Self.str(e["description"]), nextAt: Self.nat(e["nextAt"]), entry: entry)
                }
            }
            guard !episodes.isEmpty, folders.insert(folder).inserted else { return nil }
            return Series(id: folder, folder: folder, details: d, episodes: SeriesFinder.sorted(episodes))
        }
        series = SeriesFinder.detect(all, listed: listed)
        let taken = Set(series.flatMap { $0.episodes.map(\.entry.path) })
        // Without a readable library nothing says which are films, so all of them stay with the films.
        let told = o?["films"] is [Any] || o?["series"] is [Any]
        narrow = Self.words(o?["rows"])
        plain = all.filter { !taken.contains($0.path) && (!told || $0.details != nil) }
    }

    // MARK: - Rows

    private static let recent = 30

    func rows(_ page: RowsPage, places: Places, taste: Taste) -> [DriveRow] {
        guard page != .home else { return withAgain(newRows(places, taste), places) }
        // Films and Series are laid out like Home, with all of them in one row, in order of title, before the genres.
        let films = page == .films
        var own = self
        if films { own.series = [] } else { own.plain = [] }
        let new = own.unseen(places)
        let all = films
            ? DriveRow(id: "all", label: "All films", cards: new.plain.map { ($0, DriveTitles.title($0).lowercased()) }.sorted { $0.1 < $1.1 }.map { DriveCard($0.0) })
            : DriveRow(id: "all", label: "All series", cards: new.series.map { DriveCard($0) })
        var taste = taste
        taste.wanted = []
        // A row that only holds all of them again is left out.
        let rows = own.newRows(places, taste).filter {
            $0.id == "continue" || ($0.id == "recent" ? all.cards.count > 1 : $0.cards.count < all.cards.count && $0.id != "more")
        }
        let shown = rows.filter { !$0.id.hasPrefix("genre/") } + [all] + rows.filter { $0.id.hasPrefix("genre/") }
        return own.withAgain(shown.filter { !$0.cards.isEmpty }, places)
    }

    /// Without what this person has seen: that is only in Continue watching, Watch it again and Search.
    private func unseen(_ places: Places) -> DriveLibrary {
        var out = self
        out.plain = plain.filter { Self.seenAt(DriveCard($0), places) == 0 }
        out.series = series.filter { Self.seenAt(DriveCard($0), places) == 0 }
        return out
    }

    /// The rows with Watch it again in the middle, the one seen last first.
    private func withAgain(_ rows: [DriveRow], _ places: Places) -> [DriveRow] {
        let cards = (plain.map { DriveCard($0) } + series.map { DriveCard($0) }).map { (card: $0, at: Self.seenAt($0, places)) }
            .filter { $0.at > 0 && !Self.isContinuing($0.card, places) }.sortedDescending { $0.at }.map(\.card)
        guard !cards.isEmpty else { return rows }
        let middle = (rows.count + 1) / 2
        return rows.prefix(middle) + [DriveRow(id: "again", label: "Watch it again", cards: cards)] + rows.dropFirst(middle)
    }

    /// When this film, or the whole series, was last watched to the end; 0 when it wasn't. The hub keeps "seen:" places, so one being
    /// watched again still counts (lib/drivePlaces.ts). A series is over after its last episode, or once each one was seen.
    private static func seenAt(_ c: DriveCard, _ places: Places) -> Int {
        func end(_ path: String) -> Int {
            [path, "seen:\(path)"].compactMap { Place(places.films[$0]) }.filter(\.finished).map { max($0.at, 1) }.max() ?? 0
        }
        guard let s = c.series else { return end(c.entry.path) }
        let ends = s.episodes.map { end($0.entry.path) }
        if !ends.contains(0) { return ends.max() ?? 0 }
        guard let p = SeriesPlace(places.series[s.id]), p.place.finished, p.path == s.episodes.last?.entry.path else { return 0 }
        return max(p.place.at, 1)
    }

    /// All but Watch it again.
    private func newRows(_ places: Places, _ taste: Taste) -> [DriveRow] {
        let new = unseen(places), plain = new.plain, series = new.series
        let cards = plain.map { DriveCard($0) } + series.map { DriveCard($0) }
        let byId = Dictionary(cards.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        return ([
            DriveRow(id: "continue", label: "Continue watching", cards: continueCards(places)),
            DriveRow(id: "recent", label: "Recently added", cards: Self.recentlyAdded(plain, series, limit: Self.recent)),
            DriveRow(id: "suggested", label: "You might like", cards: Self.once(taste.suggested.compactMap { byId[$0] })),
            DriveRow(id: "wanted", label: "Worth adding to the drive", cards: Self.once(taste.wanted.map { DriveCard($0) })),
            DriveRow(id: "series", label: "Series", cards: series.map { DriveCard($0) }),
        ] + Self.genreRows(cards, narrow: narrow, first: taste.rows ?? narrow, best: taste.best ?? [])).filter { !$0.cards.isEmpty }
    }

    private static func once(_ cards: [DriveCard]) -> [DriveCard] {
        var seen = Set<String>()
        return cards.filter { seen.insert($0.id).inserted }
    }

    /// Films with a place to offer, and the episode to carry on with of each series in progress, the one watched last first.
    private func continueCards(_ places: Places) -> [DriveCard] {
        (plain.map { DriveCard($0) } + series.map { DriveCard($0) }).compactMap { Self.carryOn($0, places) }.sortedDescending { $0.at }.map(\.card)
    }

    /// What Continue watching shows for a card's film or series, and when that was watched; nil when it isn't there.
    private static func carryOn(_ c: DriveCard, _ places: Places) -> (card: DriveCard, at: Int)? {
        guard let s = c.series else { return Place(places.films[c.entry.path]).flatMap { $0.offered ? (c, $0.at) : nil } }
        let p = SeriesPlace(places.series[s.id])
        return s.resume(p).map { (DriveCard(s, $0.episode), p!.place.at) }
    }

    /// Whether the card's film or series is in Continue watching.
    static func isContinuing(_ c: DriveCard, _ places: Places) -> Bool { carryOn(c, places) != nil }

    /// What to save so that a card's film, or its whole series, was never played. Nothing is deleted: the latest save wins
    /// between devices, so the others must hear of it, and a length of 0 says it.
    static func forget(_ c: DriveCard, _ places: Places, now: Int) -> Places {
        let none = Place(pos: 0, dur: 0, at: now)
        let paths = c.series?.episodes.map(\.entry.path) ?? [c.entry.path]
        var out = Places()
        for path in paths where places.films[path] != nil { out.films[path] = none.text }
        if let s = c.series, let p = SeriesPlace(places.series[s.id]) { out.series[s.id] = SeriesPlace(path: p.path, place: none).text }
        return out
    }

    /// Films and series mixed, newest first, `limit` in all. A series is one card, as new as its newest episode.
    static func recentlyAdded(_ films: [DriveEntry], _ series: [Series], limit: Int) -> [DriveCard] {
        let cards = films.map { DriveCard($0) } + series.map { DriveCard($0) }
        return Array(cards.sortedDescending { c in c.series?.episodes.map(\.entry.mtime).max() ?? c.entry.mtime }.prefix(limit))
    }

    /// All the thrillers together, all the horrors together: the groups in `first` in that order, then the rest, the widest last.
    /// A narrow group that isn't in `first` is left out: it doesn't suit this person.
    /// In each row the ones in `best` come first, in that order.
    /// Films without a genre end up in "More films".
    static func genreRows(_ cards: [DriveCard], narrow: [String] = [], first: [String] = [], best: [String] = []) -> [DriveRow] {
        let place = Dictionary(first.enumerated().map { ("genre/\($1.lowercased())", $0) }, uniquingKeysWith: { a, _ in a })
        let hidden = Set(narrow.map { "genre/\($0.lowercased())" }).subtracting(place.keys)
        func at(_ r: DriveRow) -> Int { place[r.id] ?? first.count }
        let rank = Dictionary(best.enumerated().map { ($1, $0) }, uniquingKeysWith: { a, _ in a })
        // The place in the library breaks a tie: Swift's sort may not keep it.
        let cards = cards.enumerated().sorted { (rank[$0.element.id] ?? best.count, $0.offset) < (rank[$1.element.id] ?? best.count, $1.offset) }.map(\.element)
        var rows: [String: DriveRow] = [:]
        var more: [DriveCard] = []
        for c in cards {
            let genres = (c.series?.details ?? c.entry.details)?.genres ?? []
            if genres.isEmpty, c.series == nil { more.append(c) }
            var mine = Set<String>()
            for label in genres where mine.insert(label.lowercased()).inserted {
                let id = "genre/\(label.lowercased())"
                rows[id, default: DriveRow(id: id, label: label, cards: [])].cards.append(c)
                rows[id]!.label = label
            }
        }
        return rows.values.filter { !hidden.contains($0.id) }.sorted { (at($0), $0.cards.count, $0.label) < (at($1), $1.cards.count, $1.label) }
            + (more.isEmpty ? [] : [DriveRow(id: "more", label: "More films", cards: more)])
    }

    /// The card `id` in the row `row`, or the first card if it has gone. `series`: for a card that has moved on to another episode.
    static func pick(_ rows: [DriveRow], row: String?, id: String?, series: String?) -> DriveCard? {
        let cards = rows.first { $0.id == row }?.cards ?? []
        return cards.first { $0.id == id } ?? cards.first { series != nil && $0.series?.id == series } ?? rows.first?.cards.first
    }

    /// The library as the hub keeps it after an AI search, so the search finds the same without loading it again.
    func with(_ f: Found) -> DriveLibrary {
        guard !f.ids.isEmpty else { return self }
        let ids = Set(f.ids)
        func mark(_ d: inout DriveDetails, _ id: String) { d.found = d.found.filter { !f.words.contains($0) } + (ids.contains(id) ? f.words : []) }
        var out = self
        for i in out.plain.indices {
            var d = out.plain[i].details ?? DriveDetails(title: DriveTitles.title(out.plain[i]))
            mark(&d, out.plain[i].path)
            out.plain[i].details = d
        }
        for i in out.series.indices { mark(&out.series[i].details, out.series[i].id) }
        return out
    }
}

/// The search. The words each film, series or episode is found by are split once: thousands of them are looked through at every key.
final class DriveFinder {
    private struct Entry { var card: DriveCard; var title: [String]; var more: [String]; var own: [String] }
    private let entries: [Entry]
    private let everything: [DriveCard]
    private static let most = 60

    init(_ lib: DriveLibrary) {
        func entry(_ c: DriveCard, _ title: String, _ d: DriveDetails? = nil, own: String? = nil) -> Entry {
            let more = (d?.genres ?? []) + (d?.keywords ?? []) + (d?.found ?? []) + (d?.year.map { [String($0)] } ?? [])
            let title = Self.split(title)
            return Entry(card: c, title: title, more: more.flatMap(Self.split), own: own.map(Self.split) ?? title)
        }
        let films = lib.plain.map { DriveCard($0) }, shows = lib.series.map { DriveCard($0) }
        everything = films + shows
        entries = films.map { entry($0, $0.title, $0.entry.details) }
            + shows.map { entry($0, $0.title, $0.series!.details) }
            + lib.series.flatMap { s in s.episodes.compactMap { e in e.title.map { entry(DriveCard(s, e), "\(s.title) \($0)", own: $0) } } }
    }

    private static func split(_ s: String) -> [String] {
        s.lowercased().filter { $0 != "'" && $0 != "’" }.split { $0.isWhitespace || "._,;:!?()[]{}&/\"-".contains($0) }.map(String.init)
    }

    /// Films, series and episodes for what was typed so far. Every word has to start one of a
    /// card's words. Titles come first, then genres, keywords, the year and what the AI search found it by; an episode counts only by its own title.
    func find(_ q: String) -> [DriveCard] {
        let asked = Self.split(q)
        if asked.isEmpty { return everything }
        func starts(_ list: [String], _ w: String) -> Bool { list.contains { $0.hasPrefix(w) } }
        func score(_ e: Entry) -> Int {
            // Only an episode's own title differs from its whole one, and it has no `more`.
            guard asked.allSatisfy({ starts(e.title, $0) || starts(e.more, $0) }), asked.contains(where: { starts(e.own, $0) || starts(e.more, $0) }) else { return 0 }
            guard asked.allSatisfy({ starts(e.title, $0) }) else { return 1 }
            return e.own.joined(separator: " ").hasPrefix(asked.joined(separator: " ")) ? 3 : 2
        }
        return Array(entries.compactMap { e in
            let n = score(e)
            return n > 0 ? (card: e.card, n: n) : nil
        }.sortedDescending { $0.n }.prefix(Self.most).map(\.card))
    }
}

/// What a card says about itself: one line about it, a line for under the card, the description, and how far in it was left (0 to 1).
struct CardWords: Equatable {
    var info: String
    var under: String
    var about: String?
    var progress: Double?

    init(_ c: DriveCard, _ places: Places) {
        let place = c.wanted || (c.series != nil && c.episode == nil) ? nil : Place(places.films[c.entry.path]).flatMap { $0.offered ? $0 : nil }
        func parts(_ p: String?...) -> String { p.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "  ·  ") }
        func genres(_ d: DriveDetails?) -> String? { d?.genres.prefix(2).joined(separator: ", ") }
        progress = place?.part
        if let s = c.series, let e = c.episode {
            under = "\(e.code), \(e.label)"
            info = parts(under, place?.left)
            about = e.description ?? s.details.description
        } else if let s = c.series {
            under = s.info
            info = parts(s.details.year.map(String.init), s.info, genres(s.details))
            about = s.details.description
        } else {
            let d = c.entry.details, year = d?.year.map(String.init)
            under = place?.left ?? year ?? ""
            info = c.wanted ? parts(year, "Not on the drive yet") : parts(year, genres(d), place?.left)
            about = d?.description
        }
    }
}
