import Foundation

struct Episode: Equatable, Identifiable {
    var season: Int
    var number: Int
    var title: String?
    var description: String?
    /// Seconds in: where its story is over and only credits are left.
    var nextAt: Int?
    var entry: DriveEntry
    var id: String { entry.path }

    /// From here on the next episode is offered and this one counts as watched: `nextAt`, or 5 seconds before the end.
    func offerAt(_ dur: Int) -> Int {
        guard dur > 0 else { return .max }
        if let nextAt, nextAt > 0, nextAt * 1000 < dur { return nextAt * 1000 }
        return max(dur - 5000, 0)
    }

    var label: String { title ?? "Episode \(number)" }
    /// Season 0 holds the specials.
    var code: String { season == 0 ? "Special \(number)" : "S\(season) E\(number)" }
    var long: String { season == 0 ? "Special \(number)" : "Season \(season), episode \(number)" }
}

struct Series: Equatable, Identifiable {
    var id: String
    var folder: String
    var details: DriveDetails
    /// Never empty: in order, specials last.
    var episodes: [Episode]

    var title: String { details.title }
    var seasons: [Int] { episodes.reduce(into: []) { if $0.last != $1.season { $0.append($1.season) } } }

    static func seasonLabel(_ season: Int) -> String { season == 0 ? "Specials" : "Season \(season)" }

    /// "3 seasons, 24 episodes", or just the episodes for one season.
    var info: String {
        let eps = "\(episodes.count) episode\(episodes.count == 1 ? "" : "s")"
        return seasons.count > 1 ? "\(seasons.count) seasons, \(eps)" : eps
    }

    /// The episode after `path` in series order: across seasons, specials last.
    func next(after path: String) -> Episode? {
        guard let i = episodes.firstIndex(where: { $0.entry.path == path }), i + 1 < episodes.count else { return nil }
        return episodes[i + 1]
    }
}

/// Finds TV series among the drive's videos (the TV app's series.ts).
enum SeriesFinder {
    private static let patterns = [#"(?<![a-z0-9])s(\d{1,2})[ ._-]?e(\d{1,3})(?!\d)"#, #"(?<![a-z0-9])(\d{1,2})x(\d{2,3})(?!\d)"#]
        .map { try! NSRegularExpression(pattern: $0, options: .caseInsensitive) }
    private static let seasonFolder = try! NSRegularExpression(pattern: #"^(?:(?:season|series|s)[ ._-]*\d{1,2}|specials)$"#, options: .caseInsensitive)

    private static func match(_ name: String) -> (season: Int, number: Int, at: String.Index)? {
        let all = NSRange(name.startIndex..., in: name)
        for p in patterns {
            guard let m = p.firstMatch(in: name, range: all), let r = Range(m.range, in: name),
                  let s = Range(m.range(at: 1), in: name).flatMap({ Int(name[$0]) }),
                  let n = Range(m.range(at: 2), in: name).flatMap({ Int(name[$0]) }) else { continue }
            return (s, n, r.lowerBound)
        }
        return nil
    }

    static func episode(of name: String) -> (season: Int, number: Int)? { match(name).map { ($0.season, $0.number) } }

    private static func parent(_ path: String) -> String { path.lastIndex(of: "/").map { String(path[..<$0]) } ?? "" }
    private static func last(_ path: String) -> String { path.lastIndex(of: "/").map { String(path[path.index(after: $0)...]) } ?? path }

    // The trailing dot stops `clean` taking ".US" or ".2005" for an extension.
    private static func folderTitle(_ folder: String) -> String { DriveTitles.clean(last(folder) + ".") }

    /// Specials go after the numbered seasons, so Play starts at season 1.
    static func sorted(_ episodes: [Episode]) -> [Episode] {
        func rank(_ e: Episode) -> Int { e.season == 0 ? .max : e.season }
        return episodes.sorted { (rank($0), $0.number, $0.entry.path) < (rank($1), $1.number, $1.entry.path) }
    }

    /// `listed` (the library's) first, then a series per two or more episode-named videos of one show, sorted by title.
    static func detect(_ videos: [DriveEntry], listed: [Series]) -> [Series] {
        struct Group { var folder: String; var name: String; var show: String?; var episodes: [Episode] = [] }
        var groups: [String: Group] = [:]
        for v in videos {
            guard let e = match(v.name), !listed.contains(where: { $0.folder.isEmpty || v.path.hasPrefix($0.folder + "/") }) else { continue }
            let dir = parent(v.path), leaf = last(dir)
            let inSeason = seasonFolder.firstMatch(in: leaf, range: NSRange(leaf.startIndex..., in: leaf)) != nil
            let folder = inSeason ? parent(dir) : dir
            var show = ""
            if !inSeason {
                let before = v.name[..<e.at].reversed().drop { " ._-".contains($0) }.reversed()
                if !before.isEmpty { show = DriveTitles.clean(String(before) + ".") }
            }
            let key = "\(folder)\u{0}\(show.lowercased())"
            var g = groups[key] ?? Group(folder: folder, name: show.lowercased(), show: show.isEmpty ? nil : show)
            g.episodes.append(Episode(season: e.season, number: e.number, entry: v))
            groups[key] = g
        }
        let found = groups.values.filter { $0.episodes.count >= 2 }.map { g in
            Series(id: g.name.isEmpty ? g.folder : "\(g.folder)|\(g.name)", folder: g.folder,
                   details: DriveDetails(title: g.show ?? folderTitle(g.folder)), episodes: sorted(g.episodes))
        }
        return listed + found.sorted { ($0.title.lowercased(), $0.id) < ($1.title.lowercased(), $1.id) }
    }
}
