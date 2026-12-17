import SwiftUI

enum AppInfo {
    static let bundleID = Bundle.main.bundleIdentifier ?? "com.chandrabindu.home"
    static var version: String {
        let i = Bundle.main.infoDictionary
        return "\(i?["CFBundleShortVersionString"] as? String ?? "1.0") (\(i?["CFBundleVersion"] as? String ?? "1"))"
    }
}

@main
struct ChandrabinduApp: App {
    @State private var router = AppRouter()
    @State private var store = HomeStore()
    @AppStorage("ui-theme") private var theme: ThemeChoice = .system
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView(router: router, store: store)
                .preferredColorScheme(theme.scheme)
                .task {
                    await router.start()
                    router.startMonitoring()
                }
                .onChange(of: scenePhase) { _, phase in
                    store.foreground = phase == .active
                    if phase == .active { Task { await router.foregrounded() } }
                }
        }
    }
}

/// Picks the screen for the router's phase over the hub's background photo.
struct RootView: View {
    @Environment(\.colorScheme) private var scheme
    let router: AppRouter
    let store: HomeStore

    var body: some View {
        ZStack {
            SleekBackground(address: router.address)
            content
                .transition(.opacity)
        }
        .animation(.easeInOut(duration: 0.3), value: router.phase)
        .task(id: router.phase == .home ? router.homeEntries : -1) { await attachStore() }
        .environment(\.sleek, Sleek(dark: scheme == .dark))
        .environment(\.hubAddress, router.address)
    }

    @ViewBuilder private var content: some View {
        switch router.phase {
        case .splash:
            SplashView()
        case .server(let reason) where router.homeBehind:
            // The hub dropped while in use: ask over the app, which comes back as it was.
            ZStack {
                SleekShell(router: router, store: store).allowsHitTesting(false).blur(radius: 6)
                Rectangle().fill(.ultraThinMaterial).ignoresSafeArea()
                ServerView(router: router, reason: reason)
            }
        case .server(let reason):
            ServerView(router: router, reason: reason,
                       onCancel: router.session != nil && reason == .firstRun ? { Task { await router.start() } } : nil)
        case .onboarding:
            Text("Hub setup").foregroundStyle(.secondary)
        case .login:
            LoginView(router: router)
        case .home:
            SleekShell(router: router, store: store)
        }
    }

    /// Point the house store at the signed-in hub (and away from it on sign-out).
    private func attachStore() async {
        guard router.phase == .home else {
            if !router.homeBehind { store.detach() }
            return
        }
        guard let client = router.client, let session = router.session else { return }
        store.attach(client, session: session,
                     onLost: { [router] in router.hubLost() },
                     onUnauthorized: { [router] in router.unauthorized() })
        await store.refresh()
    }
}
