import Foundation

/// About, in the player: who made a film or episode, who is in it, its story and some trivia. The hub puts it together (lib/driveAbout.ts).
struct About: Decodable, Equatable {
    struct Person: Decodable, Equatable {
        var name: String
        var character: String?
        /// On the drive.
        var photo: String?
    }

    var year: Int?
    var directors: [String]
    var description: String
    var cast: [Person]
    var trivia: [String]

    /// "1999  ·  Directed by Ann Lee, Bo Chen".
    var madeLine: String {
        [year.map(String.init), directors.isEmpty ? nil : "Directed by \(directors.joined(separator: ", "))"].compactMap { $0 }.joined(separator: "  ·  ")
    }
    /// What there is to open, in order. About starts with the first one open.
    enum Part: String { case story = "Story", cast = "Cast", trivia = "Trivia" }
    var parts: [Part] {
        [madeLine.isEmpty && description.isEmpty ? nil : .story, cast.isEmpty ? nil : .cast, trivia.isEmpty ? nil : .trivia].compactMap { $0 }
    }
    var isBare: Bool { madeLine.isEmpty && description.isEmpty && cast.isEmpty && trivia.isEmpty }
}
