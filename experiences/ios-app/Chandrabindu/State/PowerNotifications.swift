import UIKit
import UserNotifications

/// "Power cut" and "Power is back" as local notifications. There is no push service: they come from
/// the app's own live connection, so they only fire while the app runs or for the short while iOS
/// lets it finish up after you leave it.
@MainActor
enum PowerNotifications {
    private static let banner = ForegroundBanner()
    private static var asked = false

    /// Asked once the house has a mains plug, the first time the home screen loads with one.
    static func askOnce() {
        guard !asked else { return }
        asked = true
        let center = UNUserNotificationCenter.current()
        center.delegate = banner
        center.requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    static func post(_ alert: PowerAlerts.Alert, house: String, since: Date?) {
        let c = UNMutableNotificationContent()
        switch alert {
        case .cut:
            let at = since.map { " since \($0.formatted(date: .omitted, time: .shortened))" } ?? ""
            c.title = "Power cut"
            c.body = "The mains is out at \(house)\(at). The house is running on the inverter."
        case .restored:
            c.title = "Power is back"
            c.body = "The grid supply is back at \(house). The house is off the inverter."
        }
        c.sound = .default
        // One of each at a time: a new cut replaces an old one still on the lock screen.
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "power-\(alert)", content: c, trigger: nil))
    }

    // MARK: - Staying connected after leaving the app

    private static var background = UIBackgroundTaskIdentifier.invalid

    /// Keeps the live stream (and so the power alerts) going for as long as iOS allows after the
    /// app leaves the screen, usually about half a minute. Ends when the app comes back.
    static func keepAlive(_ inBackground: Bool) {
        if inBackground, background == .invalid {
            background = UIApplication.shared.beginBackgroundTask(withName: "Live updates") { endKeepAlive() }
        } else if !inBackground {
            endKeepAlive()
        }
    }

    private static func endKeepAlive() {
        guard background != .invalid else { return }
        UIApplication.shared.endBackgroundTask(background)
        background = .invalid
    }
}

/// Shows the power notifications as a banner while the app is open, too.
private final class ForegroundBanner: NSObject, UNUserNotificationCenterDelegate {
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
}
