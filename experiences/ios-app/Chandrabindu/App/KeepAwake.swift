import UIKit

/// Keeps the screen on while anything needs it, so one part of the app finishing doesn't turn it off for another.
@MainActor
enum KeepAwake {
    enum Need { case film, screensaver, game }
    private static var needs: Set<Need> = []

    static func set(_ need: Need, _ on: Bool) {
        if on { needs.insert(need) } else { needs.remove(need) }
        UIApplication.shared.isIdleTimerDisabled = !needs.isEmpty
    }
}
