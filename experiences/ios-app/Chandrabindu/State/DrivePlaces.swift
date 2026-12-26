import Foundation

/// Keeps one person's places the same on every device, through the hub (the TV app's placeSync.ts). This phone keeps its own
/// copy, so a film still resumes when the hub can't be asked.
@MainActor
final class DrivePlaces {
    private let key: String
    private let defaults: UserDefaults
    private let send: (Places) async throws -> Places
    private(set) var now: Places
    private var waiting = Places()
    private var timer: Task<Void, Never>?
    private var last = Date.distantPast
    /// While a film plays the hub hears of it this often.
    private let every: TimeInterval
    /// A film and its series are saved one after the other: they go together.
    private let gather: TimeInterval

    init(person: String, defaults: UserDefaults = .standard, every: TimeInterval = 30, gather: TimeInterval = 1, send: @escaping (Places) async throws -> Places) {
        key = "drive-places/\(person)"
        self.defaults = defaults; self.every = every; self.gather = gather; self.send = send
        now = defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(Places.self, from: $0) } ?? Places()
    }

    /// This person's latest places, or the ones kept here when the hub doesn't answer.
    @discardableResult func sync() async -> Places {
        await exchange(now)
        return now
    }

    func save(film path: String, _ place: Place) { save(\.films, path, place.text) }
    func save(series id: String, _ place: SeriesPlace) { save(\.series, id, place.text) }

    /// Several at once, kept here; the next sync tells the hub.
    func save(_ changed: Places) {
        now.films.merge(changed.films) { $1 }
        now.series.merge(changed.series) { $1 }
        keep()
    }

    private func save(_ kind: WritableKeyPath<Places, [String: String]>, _ id: String, _ text: String) {
        now[keyPath: kind][id] = text
        waiting[keyPath: kind][id] = text
        keep()
        guard timer == nil else { return }
        let wait = max(gather, last.timeIntervalSinceNow + every)
        timer = Task {
            try? await Task.sleep(for: .seconds(wait))
            timer = nil
            last = Date()
            let out = waiting
            waiting = Places()
            // The next sync sends what didn't get through.
            await exchange(out)
        }
    }

    private func exchange(_ sent: Places) async {
        guard let answer = try? await send(sent) else { return }
        let films = Places.news(sent: sent.films, now: now.films, answer: answer.films)
        let series = Places.news(sent: sent.series, now: now.series, answer: answer.series)
        guard !films.isEmpty || !series.isEmpty else { return }
        now.films.merge(films) { $1 }
        now.series.merge(series) { $1 }
        keep()
    }

    private func keep() { defaults.set(try? JSONEncoder().encode(now), forKey: key) }
}
