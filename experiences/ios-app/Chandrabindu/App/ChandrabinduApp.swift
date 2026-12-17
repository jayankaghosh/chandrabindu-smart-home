import SwiftUI

enum AppInfo {
    static let bundleID = Bundle.main.bundleIdentifier ?? "com.chandrabindu.home"
}

@main
struct ChandrabinduApp: App {
    var body: some Scene {
        WindowGroup {
            Text("Chandrabindu")
        }
    }
}
