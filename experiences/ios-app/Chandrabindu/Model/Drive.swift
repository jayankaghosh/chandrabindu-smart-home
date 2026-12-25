import Foundation

enum DriveKind: String, Decodable {
    case folder, image, video, audio, pdf, text, other
}

/// What Theatre/Library/library.json says about a film or a series.
struct DriveDetails: Equatable {
    var title: String
    var year: Int?
    var description: String?
    var genres: [String] = []
    var keywords: [String] = []
    /// What a search with AI found it by. Never shown.
    var found: [String] = []
    /// Paths on the drive.
    var poster: String?
    var backdrop: String?
}

struct DriveEntry: Decodable, Equatable, Identifiable {
    let path: String
    let name: String
    var parent: String = ""
    var owner: String = ""
    var kind: DriveKind = .other
    var size: Int64 = 0
    var mtime: Double = 0
    var shared = false
    /// Set when a folder above shares this item; the item itself can't be unshared.
    var sharedVia: String?
    /// What the library says about this film (DriveLibrary); the hub's listings don't carry it.
    var details: DriveDetails?
    var id: String { path }

    private enum Keys: String, CodingKey { case path, name, parent, owner, kind, size, mtime, shared, sharedVia }

    init(path: String, name: String, parent: String = "", owner: String = "", kind: DriveKind = .other, size: Int64 = 0, mtime: Double = 0, shared: Bool = false, sharedVia: String? = nil) {
        self.shared = shared; self.sharedVia = sharedVia
        self.path = path; self.name = name; self.parent = parent; self.owner = owner
        self.kind = kind; self.size = size; self.mtime = mtime
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        path = try c.decode(String.self, forKey: .path)
        name = try c.decode(String.self, forKey: .name)
        parent = (try? c.decode(String.self, forKey: .parent)) ?? ""
        owner = (try? c.decode(String.self, forKey: .owner)) ?? ""
        // A kind this app doesn't know yet is just "other".
        kind = (try? c.decode(DriveKind.self, forKey: .kind)) ?? .other
        size = (try? c.decode(Int64.self, forKey: .size)) ?? 0
        mtime = (try? c.decode(Double.self, forKey: .mtime)) ?? 0
        shared = (try? c.decode(Bool.self, forKey: .shared)) ?? false
        sharedVia = try? c.decode(String.self, forKey: .sharedVia)
    }
}

struct DriveList: Decodable, Equatable {
    var entries: [DriveEntry] = []
    var path: String = ""
    var canWrite: Bool = false

    private enum Keys: String, CodingKey { case entries, path, canWrite }

    init(entries: [DriveEntry] = [], path: String = "", canWrite: Bool = false) {
        self.entries = entries; self.path = path; self.canWrite = canWrite
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Keys.self)
        entries = (try? c.decode([DriveEntry].self, forKey: .entries)) ?? []
        path = (try? c.decode(String.self, forKey: .path)) ?? ""
        canWrite = (try? c.decode(Bool.self, forKey: .canWrite)) ?? false
    }
}

struct DriveStatus: Decodable, Equatable {
    var enabled = false
    var connected = false
    var lanUrl: String?
}

private let kindExtensions: [(DriveKind, Set<String>)] = [
    (.image, ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp"]),
    (.video, ["mp4", "m4v", "mov", "webm", "mkv"]),
    (.audio, ["mp3", "m4a", "aac", "wav", "flac", "ogg", "opus"]),
    (.pdf, ["pdf"]),
    (.text, ["txt", "md", "csv", "json", "log"]),
]

/// Same table as the hub's lib/drivePaths.ts. Like it, a name whose only dot is the
/// first character (".pdf") has no extension, and neither does "name.".
func kindOf(_ name: String, isDir: Bool) -> DriveKind {
    if isDir { return .folder }
    guard let dot = name.lastIndex(of: "."), dot != name.startIndex else { return .other }
    let ext = name[name.index(after: dot)...].lowercased()
    return kindExtensions.first { $0.1.contains(ext) }?.0 ?? .other
}
