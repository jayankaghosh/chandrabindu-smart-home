import Foundation
import Observation

/// What the Theatre shows: the drive's films and series, this person's likes, and where they left things.
@MainActor
@Observable
final class TheatreStore {
    let home: HomeStore
    @ObservationIgnored private let kept: DrivePlaces
    private(set) var library: DriveLibrary? { didSet { changed(finder: true) } }
    private(set) var error: DriveError?
    private(set) var places: Places { didSet { changed() } }
    private(set) var taste = Taste() { didSet { changed() } }
    private(set) var asking = false
    /// A short line at the bottom, for a moment.
    var toast: String?

    /// Goes up when what the rows are made of changes, so they are worked out once and not for every frame.
    private var version = 0
    @ObservationIgnored private var made: [RowsPage: (version: Int, rows: [DriveRow])] = [:]
    @ObservationIgnored private var finder: DriveFinder?
    @ObservationIgnored private var folders: [String: Task<[DriveEntry], Error>] = [:]

    init(home: HomeStore, person: String) {
        self.home = home
        kept = DrivePlaces(person: person) { [weak home] sent in
            guard let drive = home?.drive else { throw DriveError.offLan }
            return try await drive.places(sent)
        }
        places = kept.now
    }

    private func changed(finder stale: Bool = false) {
        version += 1
        if stale { finder = nil }
    }

    func rows(_ page: RowsPage) -> [DriveRow] {
        let version = version
        if let m = made[page], m.version == version { return m.rows }
        let rows = library?.rows(page, places: places, taste: taste) ?? []
        made[page] = (version, rows)
        return rows
    }

    func find(_ q: String) -> [DriveCard] {
        guard let library else { return [] }
        if finder == nil { finder = DriveFinder(library) }
        return finder!.find(q)
    }

    // MARK: - Loading

    func load() async {
        guard let drive = home.drive else { return }
        error = nil
        do {
            // Without the library the films still show, by their file names.
            async let json = try? drive.bytes(DriveLibrary.file, at: 0, count: DriveLibrary.maxBytes).0
            async let videos = drive.videos()
            let (j, v) = try await (json, videos)
            library = await Task.detached { DriveLibrary(json: j, videos: v) }.value
        } catch is CancellationError {
        } catch {
            self.error = error as? DriveError ?? .badReply
        }
    }

    /// Likes and what the hub suggests from them. The titles worth adding can take it minutes to think up, so they come after.
    func loadTaste() async {
        guard let drive = home.drive, let first = try? await drive.taste() else { return }
        taste = first
        // A rating given meanwhile stays.
        if first.due == true, let more = try? await drive.taste(wait: true) { taste.wanted = more.wanted }
    }

    /// A folder's files, listed once a visit.
    func folder(_ path: String) async -> [DriveEntry] {
        if folders[path] == nil {
            guard let drive = home.drive else { return [] }
            folders[path] = Task { try await drive.list(scope: "shared", path: path).entries }
        }
        do { return try await folders[path]!.value } catch { folders[path] = nil; return [] }
    }

    func forgetFolders() { folders = [:] }

    // MARK: - Places

    /// What was watched on this person's other devices.
    func syncPlaces() async {
        let now = await kept.sync()
        if now != places { places = now }
    }

    func save(_ card: DriveCard, _ place: Place) {
        kept.save(film: card.entry.path, place)
        if let s = card.series { kept.save(series: s.id, SeriesPlace(path: card.entry.path, place: place)) }
    }

    /// As if the card's film or series was never played. Its rating stays.
    func forget(_ card: DriveCard) async {
        kept.save(DriveLibrary.forget(card, kept.now, now: Int(Date().timeIntervalSince1970 * 1000)))
        showPlaces()
        toast = "Removed from Continue watching"
        await syncPlaces()
    }

    /// Shows what the player saved; not while it plays, as every row would be made again each time.
    func showPlaces() { if kept.now != places { places = kept.now } }

    /// The latest here, for the player.
    func place(of path: String) -> Place? { Place(kept.now.films[path]) }

    // MARK: - Likes and the AI search

    /// 1 likes it, -1 dislikes it, 0 takes that back.
    func rate(_ id: String, _ rating: Int) async {
        do {
            guard let drive = home.drive else { throw DriveError.offLan }
            var new = try await drive.rate(id, rating)
            (new.rows, new.best) = (taste.rows, taste.best) // The rows stay put until the Theatre is opened again.
            taste = new
            toast = rating > 0 ? "Liked" : rating < 0 ? "You will see less like this" : "Taken back"
        } catch { toast = "That couldn't be saved. Try again." }
    }

    /// Asks the hub's AI what fits; the search then finds it too.
    func searchWithAi(_ q: String) async {
        guard !asking else { return }
        asking = true
        defer { asking = false }
        do {
            guard let drive = home.drive else { throw DriveError.offLan }
            let found = try await drive.searchWithAi(q)
            library = library?.with(found)
            toast = found.text
        } catch { toast = (error as? DriveError)?.message ?? "The hub isn't answering" }
    }
}
