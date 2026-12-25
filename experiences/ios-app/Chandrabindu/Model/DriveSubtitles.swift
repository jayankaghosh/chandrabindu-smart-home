import Foundation

struct Cue: Equatable {
    var start: Double
    var end: Double
    var text: String

    /// The text showing at `t` seconds (start inclusive, end exclusive).
    static func at(_ cues: [Cue], _ t: Double) -> String? { cues.first { t >= $0.start && t < $0.end }?.text }
}

/// Subtitle files next to a video, and their lines (the TV app's subtitles.ts).
/// shortcut: .ass and .ssa files are not shown, only the ones inside an MKV; add them here if people keep such files
struct Subtitle: Equatable, Identifiable {
    /// The file, or "#<number>" for one inside the film.
    var path: String
    var lang: String?
    var label: String
    /// Its number inside the film.
    var track: Int?
    var id: String { path }

    /// What is remembered for the next film: its language, or "on" for one without. "off" when none is chosen.
    static func choice(_ s: Subtitle?) -> String { s.map { $0.lang ?? "on" } ?? "off" }

    /// The last choice carried over to this film.
    static func pick(_ choice: String?, from list: [Subtitle]) -> Subtitle? {
        guard let choice, choice != "off" else { return nil }
        return list.first { $0.lang == (choice == "on" ? nil : choice) }
    }

    /// The .srt and .vtt files in `folder` that subtitle `videoName`, in folder order. The only video in a folder gets them all.
    static func files(for videoName: String, in folder: [DriveEntry]) -> [Subtitle] {
        let video = DriveTitles.base(videoName), low = video.lowercased()
        let alone = folder.filter { $0.kind == .video }.count <= 1
        let stem = stem(video)
        return folder.compactMap { f in
            guard ["srt", "vtt"].contains(DriveTitles.ext(f.name) ?? "") else { return nil }
            let b = DriveTitles.base(f.name)
            let tagged = b.lowercased() == low || (b.count > video.count + 1 && b.lowercased().hasPrefix(low + "."))
            if !alone, !tagged, stem == nil || Self.stem(b) != stem { return nil }
            return describe(f.path, b, after: tagged ? video.count : nil)
        }
    }

    private static func tokens(_ s: some StringProtocol) -> [String] {
        String(s).split { c in c == "." || c == "_" || c == "-" || c == " " }.map { String($0) }
    }

    /// "Mulholland.Drive.2001.REPACK" -> [mulholland, drive, 2001]: up to the first year, or nil without one.
    private static func stem(_ base: String) -> [String]? {
        let t = tokens(base.lowercased())
        return t.indices.first { $0 > 0 && DriveTitles.isYear(t[$0]) }.map { Array(t[...$0]) }
    }

    /// Language and flags from the name: the part after the video's name, else after the year, else all of it.
    private static func describe(_ path: String, _ base: String, after: Int?) -> Subtitle {
        let all = tokens(base)
        let year = all.firstIndex { DriveTitles.isYear($0) } ?? 0
        let rest = after.map { tokens(base.dropFirst($0)) } ?? (year > 0 ? Array(all[(year + 1)...]) : all)
        var lang: String?, sdh = false, forced = false
        for t in rest.flatMap(humps).map({ $0.lowercased() }) {
            forced = forced || t == "forced"
            sdh = sdh || t == "sdh"
            if lang == nil { lang = codes[t] } else if ["hi", "cc"].contains(t) { sdh = true }
        }
        let label = lang.map { names[$0]! + (sdh ? " (SDH)" : "") + (forced ? " (forced)" : "") } ?? (base.count > 28 ? base.prefix(27) + "…" : base)
        return Subtitle(path: path, lang: lang, label: label)
    }

    /// "EngHi" -> Eng, Hi
    private static func humps(_ s: String) -> [String] {
        s.reduce(into: [String]()) { out, c in
            if let last = out.last?.last, !(last.isASCII && last.isLowercase && c.isASCII && c.isUppercase) { out[out.count - 1].append(c) } else { out.append(String(c)) }
        }
    }

    // shortcut: a fixed table of common languages, as on the TVs, so that every device remembers a choice alike
    private static let table: [[String]] = [
        ["en", "English", "eng"], ["hi", "Hindi", "hin"], ["bn", "Bengali", "ben"], ["ta", "Tamil", "tam"], ["te", "Telugu", "tel"],
        ["ml", "Malayalam", "mal"], ["kn", "Kannada", "kan"], ["mr", "Marathi", "mar"], ["gu", "Gujarati", "guj"], ["pa", "Punjabi", "pan"],
        ["ur", "Urdu", "urd"], ["es", "Spanish", "spa"], ["fr", "French", "fra", "fre"], ["de", "German", "deu", "ger"], ["it", "Italian", "ita"],
        ["pt", "Portuguese", "por"], ["nl", "Dutch", "nld", "dut"], ["sv", "Swedish", "swe"], ["ru", "Russian", "rus"], ["pl", "Polish", "pol"],
        ["tr", "Turkish", "tur"], ["ar", "Arabic", "ara"], ["ja", "Japanese", "jpn"], ["ko", "Korean", "kor"], ["zh", "Chinese", "zho", "chi"],
    ]
    private static let names = Dictionary(uniqueKeysWithValues: table.map { ($0[0], $0[1]) })
    private static let codes = Dictionary(uniqueKeysWithValues: table.flatMap { row in row.map { ($0.lowercased(), row[0]) } })

    /// "eng" or "en-GB" -> "en"; nil for one not in the table.
    static func language(_ code: String?) -> String? { code.flatMap { $0.split(separator: "-").first }.flatMap { codes[$0.lowercased()] } }

    /// Names for the sounds or subtitles inside a film. Their own titles often say little ("DTS @ 1.5 mbps"), so only a commentary's counts.
    static func trackLabels(_ tracks: [(lang: String?, name: String)]) -> [String] {
        var seen: [String: Int] = [:]
        return tracks.enumerated().map { i, t in
            let lang = language(t.lang).flatMap { names[$0] } ?? "Track \(i + 1)", name = t.name.lowercased()
            let label = name.contains("comment") ? "\(lang), commentary" : name.contains("sdh") ? "\(lang) (SDH)" : name.contains("forced") ? "\(lang) (forced)" : lang
            seen[label, default: 0] += 1
            return seen[label]! > 1 ? "\(label) \(seen[label]!)" : label
        }
    }

    // MARK: - Lines

    private static let time = try! NSRegularExpression(pattern: #"(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})"#)

    private static func seconds(_ s: String) -> Double? {
        guard let m = time.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) else { return nil }
        func part(_ i: Int) -> String { Range(m.range(at: i), in: s).map { String(s[$0]) } ?? "0" }
        return Double(part(1))! * 3600 + Double(part(2))! * 60 + Double("\(part(3)).\(part(4))")!
    }

    static func withoutTags(_ s: String) -> String {
        s.replacingOccurrences(of: #"<[^>]*>|\{\\[^}]*\}"#, with: "", options: .regularExpression).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// SRT and WebVTT. Blocks without a valid timing line, or with no text, are skipped.
    static func cues(_ text: String) -> [Cue] {
        let plain = text.replacingOccurrences(of: "\u{FEFF}", with: "").replacingOccurrences(of: "\r\n", with: "\n").replacingOccurrences(of: "\r", with: "\n")
        let lines = plain.split(separator: "\n", omittingEmptySubsequences: false)
        return lines.split { $0.allSatisfy { $0 == " " || $0 == "\t" } }.compactMap { block in
            guard let i = block.firstIndex(where: { $0.contains("-->") }) else { return nil }
            let ends = block[i].components(separatedBy: "-->")
            let body = withoutTags(block[(i + 1)...].joined(separator: "\n"))
            guard let a = seconds(ends[0]), let b = seconds(ends[1]), b >= a, !body.isEmpty else { return nil }
            return Cue(start: a, end: b, text: body)
        }
    }
}
