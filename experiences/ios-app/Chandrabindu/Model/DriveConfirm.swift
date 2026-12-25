import Foundation

/// Something to agree to before a film or series starts (the hub's data/confirmations.json). It arrives as blocks, never as HTML.
struct Confirmation: Decodable, Equatable, Identifiable {
    struct Run: Decodable, Equatable {
        var text: String
        var bold: Bool?
        var italic: Bool?
        var underline: Bool?
        var color: String?
    }

    struct Block: Decodable, Equatable {
        /// "text" or "image".
        var type: String
        var size: String?
        var align: String?
        var bullet: String?
        var runs: [Run]?
        var src: String?
        var width: Double?
        var alt: String?
    }

    var id: String
    var title: String
    var blocks: [Block]
    var accept: String
    var deny: String
}
