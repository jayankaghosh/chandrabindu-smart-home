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

    init() { DriveClient.sweepSlices() }

    /// The Theatre is always dark.
    private var signedInTheatre: Bool { router.side == .theatre && (router.phase == .home || router.homeBehind) }

    var body: some Scene {
        WindowGroup {
            RootView(router: router, store: store)
                .preferredColorScheme(signedInTheatre ? .dark : theme.scheme)
                .task {
                    store.onPowerAlert = { [store] alert, since in PowerNotifications.post(alert, house: store.houseName, since: since) }
                    await router.start()
                    router.startMonitoring()
                }
                // "Open in the app" on the pages that a TV's sign-in QR and a game's QR open.
                .onOpenURL { url in
                    if let id = LinkQr.id(in: url.absoluteString) { store.linkRequest = id }
                    else if let page = GameLink.page(for: url, savedHub: router.address) { GameWindow.open(page) }
                }
                .onChange(of: scenePhase) { _, phase in
                    store.foreground = phase == .active
                    PowerNotifications.keepAlive(phase == .background)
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
    @State private var nav = NavStack()

    var body: some View {
        ZStack {
            SleekBackground(address: router.address)
            content
                .transition(.opacity)
        }
        .animation(.easeInOut(duration: 0.3), value: router.phase)
        .animation(.easeInOut(duration: 0.3), value: router.side)
        .task(id: router.phase == .home ? router.homeEntries : -1) { await attachStore() }
        .environment(\.sleek, Sleek(dark: scheme == .dark))
        .environment(\.hubAddress, router.address)
        .modifier(ApproveTv(store: store, ready: router.phase == .home && store.client != nil))
    }

    @ViewBuilder private var content: some View {
        if router.phase == .home || router.homeBehind {
            // One shell for both, so a hub drop keeps open sheets, builders and chats: the
            // address screen goes over the app, which comes back exactly as it was.
            ZStack {
                side
                    .allowsHitTesting(router.phase == .home)
                    .blur(radius: router.phase == .home ? 0 : 6)
                if case .server(let reason) = router.phase {
                    Rectangle().fill(.ultraThinMaterial).ignoresSafeArea()
                    ServerView(router: router, reason: reason)
                }
            }
        } else {
            screens
        }
    }

    @ViewBuilder private var side: some View {
        switch router.side {
        case .start:
            StartView(router: router, store: store)
        case .house:
            SleekShell(router: router, store: store, nav: nav)
        case .theatre:
            TheatreView(home: store, person: "\(router.hubId ?? "")/\(router.session?.username ?? "")",
                        openStart: { router.side = .start }, openHouse: { router.side = .house }) {
                nav.path = [.drive]
                router.side = .house
            }
        }
    }

    @ViewBuilder private var screens: some View {
        switch router.phase {
        case .splash:
            SplashView()
        case .server(let reason):
            ServerView(router: router, reason: reason,
                       onCancel: router.session != nil && reason == .firstRun ? { Task { await router.start() } } : nil)
        case .onboarding:
            OnboardingView(router: router)
        case .login:
            LoginView(router: router)
        case .home:
            EmptyView() // drawn above, with the address screen over it when the hub drops
        }
    }

    /// Point the house store at the signed-in hub (and away from it on sign-out).
    private func attachStore() async {
        guard router.phase == .home else {
            if router.homeBehind { store.pause() } else { store.detach() }
            return
        }
        guard let client = router.client, let session = router.session else { return }
        store.attach(client, session: session, hubId: router.hubId,
                     onLost: { [router] in Task { await router.hubLost() } },
                     onUnauthorized: { [router] in router.unauthorized() })
        await store.refresh()
    }
}
