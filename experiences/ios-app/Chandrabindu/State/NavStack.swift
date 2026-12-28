import Foundation
import Observation

/// The Sleek screens, as the web's nav stack names them (components/sleek/nav.ts).
enum Screen: Codable, Hashable {
    case favourites, rooms, tvs, routines, automations, shortcuts, switchGroups, schedules, usage, screensaver, insights, settings, drive, share
    case room(String)
    /// A Drive folder, pushed as its own level so back and the edge swipe go up one folder.
    case driveAt(scope: String, path: String)

    var title: String {
        switch self {
        case .favourites: return "Favourites"
        case .rooms: return "Rooms"
        case .tvs: return "TVs"
        case .routines: return "Routines"
        case .automations: return "Automations"
        case .shortcuts: return "Shortcuts"
        case .switchGroups: return "Switch Groups"
        case .schedules: return "Schedules"
        case .usage: return "Usage"
        case .screensaver: return "Screensaver"
        case .insights: return "Insights"
        case .settings: return "Settings"
        case .drive, .driveAt: return "Drive"
        case .share: return "Nearby Share"
        case .room: return "Room"
        }
    }
}

/// The screen stack, remembered so a relaunch lands on the same screen
/// (the web keeps it in localStorage["sleek-nav"]).
@MainActor
@Observable
final class NavStack {
    var path: [Screen] { didSet { save() } }
    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        path = defaults.data(forKey: "sleek-nav").flatMap { try? JSONDecoder().decode([Screen].self, from: $0) } ?? []
    }

    func push(_ s: Screen) { path.append(s) }
    /// A screen can claim the next Back (close search first); the edge swipe still pops a level.
    @ObservationIgnored var interceptBack: (() -> Bool)?

    func back() {
        if interceptBack?() == true { return }
        if !path.isEmpty { path.removeLast() }
    }

    /// Replace the whole Drive chain (scope switch). `.drive` is My Drive's root.
    func driveRestart(scope: String) {
        let start = path.firstIndex { $0.isDrive } ?? path.count
        path = Array(path[..<start]) + [scope == "mine" ? .drive : .driveAt(scope: scope, path: "")]
    }

    /// Breadcrumb tap: go back to the open level for `target`, or start a chain there.
    func driveJump(scope: String, to target: String) {
        if let i = path.lastIndex(where: { $0.drivePath == target && $0.isDrive }) {
            path = Array(path[...i])
        } else if target.isEmpty {
            driveRestart(scope: scope)
        } else {
            driveRestart(scope: scope)
            path.append(.driveAt(scope: scope, path: target))
        }
    }
    func home() { path = [] }

    /// Swap the room on top (the room switcher) without growing the stack.
    func switchRoom(_ id: String) {
        if case .room = path.last { path[path.count - 1] = .room(id) } else { path.append(.room(id)) }
    }

    /// Drop rooms that no longer exist (after a restore or a re-sync).
    func prune(knownRooms: Set<String>) {
        let kept = path.filter { if case .room(let id) = $0 { return knownRooms.contains(id) }; return true }
        if kept != path { path = kept }
    }

    private func save() {
        defaults.set(try? JSONEncoder().encode(path), forKey: "sleek-nav")
    }
}

extension Screen {
    var isDrive: Bool { if case .drive = self { return true }; if case .driveAt = self { return true }; return false }
    /// The folder a Drive level shows ("" for a root).
    var drivePath: String { if case .driveAt(_, let p) = self { return p }; return "" }
}

enum Greeting {
    static func text(_ date: Date = Date()) -> String {
        let h = Calendar.current.component(.hour, from: date)
        return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"
    }
}
