import Foundation

/// The saved places of one person: films and episodes by path, series by id.
struct Places: Codable, Equatable {
    var films: [String: String] = [:]
    var series: [String: String] = [:]

    /// What to take over from the hub: all but what changed here since it was sent.
    static func news(sent: [String: String], now: [String: String], answer: [String: String]) -> [String: String] {
        answer.filter { k, v in now[k] == sent[k] && now[k] != v }
    }
}

/// Where a film was left, in milliseconds. Kept as "position:duration:watchedAt", the same text on every device.
struct Place: Equatable {
    var pos: Int
    var dur: Int
    var at: Int

    init(pos: Int, dur: Int, at: Int) { self.pos = pos; self.dur = dur; self.at = at }

    init?(_ s: String?) {
        guard let p = s?.split(separator: ":", omittingEmptySubsequences: false), (2...3).contains(p.count) else { return nil }
        let n = p.compactMap { Int($0) }
        guard n.count == p.count else { return nil }
        self.init(pos: n[0], dur: n[1], at: n.count == 3 ? n[2] : 0)
    }

    var text: String { "\(pos):\(dur):\(at)" }
    /// Worth asking about: 30 seconds in or more, and short of the last 5 %.
    var offered: Bool { dur > 0 && pos >= 30_000 && !finished }
    var finished: Bool { dur > 0 && Double(pos) >= Double(dur) * 0.95 }
    var left: String { DriveTime.left(pos, dur) }
    var part: Double { dur > 0 ? min(max(Double(pos) / Double(dur), 0), 1) : 0 }

    /// The place to keep when playback leaves a film; nil while its length isn't known. Hardly started counts as the
    /// beginning, and is kept: every other device must hear that the film was started over.
    static func toKeep(pos: Int, dur: Int, at: Int) -> Place? { dur > 0 ? Place(pos: pos >= 30_000 ? pos : 0, dur: dur, at: at) : nil }
}

/// Where a series was left: the last episode's path and place. The path goes last, so a colon in it survives.
struct SeriesPlace: Equatable {
    var path: String
    var place: Place

    init(path: String, place: Place) { self.path = path; self.place = place }

    /// A length of 0 is a series that was forgotten: no place at all.
    init?(_ s: String?) {
        guard let p = s?.split(separator: ":", maxSplits: 3, omittingEmptySubsequences: false), p.count == 4, !p[3].isEmpty,
              let place = Place(p[..<3].joined(separator: ":")), place.dur > 0 else { return nil }
        self.init(path: String(p[3]), place: place)
    }

    var text: String { "\(place.text):\(path)" }
}

extension Series {
    /// The episode to play and where: the same one at its place, or the next from the start.
    func resume(_ p: SeriesPlace?) -> (episode: Episode, at: Int)? {
        guard let p, let e = episodes.first(where: { $0.entry.path == p.path }) else { return nil }
        if !p.place.finished { return (e, p.place.pos) }
        return next(after: p.path).map { ($0, 0) }
    }
}

enum DriveTime {
    /// 41:20, or 1:02:03 past the hour.
    static func clock(_ ms: Int) -> String {
        let t = max(ms, 0) / 1000
        return t >= 3600 ? String(format: "%d:%02d:%02d", t / 3600, t % 3600 / 60, t % 60) : String(format: "%d:%02d", t / 60, t % 60)
    }

    /// "28 min left", or "1 h 2 min left" from an hour up. To the nearest minute: the clock hides the part of a second, so rounding up said 29 at -28:00.
    static func left(_ pos: Int, _ dur: Int) -> String {
        let m = max(1, Int((Double(dur - pos) / 60_000).rounded()))
        return m < 60 ? "\(m) min left" : m % 60 == 0 ? "\(m / 60) h left" : "\(m / 60) h \(m % 60) min left"
    }

    /// Never before the start or past the end (when the end is known).
    static func seek(_ pos: Int, _ dur: Int, by delta: Int) -> Int {
        let t = max(pos + delta, 0)
        return dur > 0 ? min(t, dur) : t
    }

    /// Where going back at twice the speed has got to, `held` ms after it began.
    static func rewind(_ from: Int, after held: Int) -> Int { max(from - 2 * held, 0) }
}
