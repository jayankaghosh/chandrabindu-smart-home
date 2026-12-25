import Foundation

/// File names as titles, and which files are artwork or subtitles (the TV app's titles.ts).
enum DriveTitles {
    private static let junk: Set<String> = ["4k", "uhd", "hdr", "x264", "x265", "h264", "h265", "hevc", "avc", "bluray", "brrip", "bdrip", "webrip", "web", "web-dl",
                                            "webdl", "hdrip", "dvdrip", "hdtv", "aac", "ac3", "dts", "remux", "proper", "repack", "extended", "10bit"]

    static func isYear(_ t: some StringProtocol) -> Bool {
        t.utf8.count == 4 && (t.hasPrefix("19") || t.hasPrefix("20")) && t.utf8.allSatisfy { (48...57).contains($0) }
    }

    private static func isTag(_ t: String) -> Bool {
        let l = t.lowercased()
        if junk.contains(l) { return true }
        let digits = l.dropLast()
        return l.last == "p" && (3...4).contains(digits.utf8.count) && digits.utf8.allSatisfy { (48...57).contains($0) }
    }

    /// The name without its extension; a dotfile has none.
    static func base(_ name: String) -> String {
        guard let dot = name.lastIndex(of: "."), dot != name.startIndex else { return name }
        return String(name[..<dot])
    }

    static func ext(_ name: String) -> String? {
        guard let dot = name.lastIndex(of: "."), dot != name.startIndex else { return nil }
        return name[name.index(after: dot)...].lowercased()
    }

    /// "The.Movie.2019.1080p.mkv" -> "The Movie (2019)". With two years, the release year is the last one followed only by tags.
    static func clean(_ name: String) -> String {
        if name.hasPrefix("."), !name.dropFirst().contains(".") { return name }
        let base = base(name)
        let open = base.replacingOccurrences(of: #"\[[^\]]*]"#, with: " ", options: .regularExpression)
        let tokens = open.split { $0.isWhitespace || "._()".contains($0) }.map(String.init)
        let stop = tokens.indices.first { $0 > 0 && isTag(tokens[$0]) } ?? tokens.count
        let years = (0..<stop).filter { $0 > 0 && isYear(tokens[$0]) }
        if let y = years.last(where: { tokens[($0 + 1)...].allSatisfy(isTag) }) ?? years.first {
            return "\(tokens[..<y].joined(separator: " ")) (\(tokens[y]))"
        }
        let title = tokens[..<stop].joined(separator: " ")
        return title.isEmpty ? base : title
    }

    /// The library's title, else the cleaned file name.
    static func title(_ e: DriveEntry) -> String { e.details?.title ?? clean(e.name) }

    private static let posters: Set<String> = ["poster", "folder", "cover"]
    private static let backdrops: Set<String> = ["backdrop", "fanart", "background"]

    /// Lower-case name without extension, when it is a picture usable as artwork.
    private static func artBase(_ name: String) -> String? {
        guard let x = ext(name), ["png", "jpg", "jpeg", "webp"].contains(x) else { return nil }
        return base(name).lowercased()
    }

    /// A "<video>-poster" or "<video>-fanart" picture wins over the folder's shared one; the poster stands in for a missing backdrop.
    static func artwork(_ videoName: String, folder: [DriveEntry]) -> DriveArt {
        let video = base(videoName).lowercased()
        let pics = folder.compactMap { f in artBase(f.name).map { (path: f.path, base: $0) } }
        func find(_ own: String, _ shared: Set<String>) -> String? {
            (pics.first { $0.base == "\(video)-\(own)" } ?? pics.first { shared.contains($0.base) })?.path
        }
        let poster = find("poster", posters)
        return DriveArt(poster: poster, backdrop: find("fanart", backdrops) ?? poster)
    }

    /// The next entry of the same kind after `path` in `row`.
    static func next(in row: [DriveEntry], after path: String) -> DriveEntry? {
        guard let i = row.firstIndex(where: { $0.path == path }) else { return nil }
        return row[(i + 1)...].first { $0.kind == row[i].kind }
    }
}

/// The paths of a card's own pictures on the drive.
struct DriveArt: Equatable {
    var poster: String?
    var backdrop: String?
}

extension Sequence {
    /// Highest key first; equal ones keep their order.
    func sortedDescending<K: Comparable>(by key: (Element) -> K) -> [Element] {
        let keyed = enumerated().map { i, e in (at: i, key: key(e), element: e) }
        return keyed.sorted { a, b in a.key == b.key ? a.at < b.at : a.key > b.key }.map { $0.element }
    }
}
