import SwiftUI

enum AppInfo {
    static let bundleID = Bundle.main.bundleIdentifier ?? "com.chandrabindu.home"
}

@main
struct ChandrabinduApp: App {
    @State private var router = AppRouter()
    @AppStorage("ui-theme") private var theme: ThemeChoice = .system
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView(router: router)
                .preferredColorScheme(theme.scheme)
                .task {
                    await router.start()
                    router.startMonitoring()
                }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .active { Task { await router.foregrounded() } }
                }
        }
    }
}

/// Picks the screen for the router's phase over the hub's background photo.
struct RootView: View {
    @Environment(\.colorScheme) private var scheme
    let router: AppRouter

    var body: some View {
        ZStack {
            SleekBackground(address: router.address)
            content
                .transition(.opacity)
        }
        .animation(.easeInOut(duration: 0.3), value: router.phase)
        .environment(\.sleek, Sleek(dark: scheme == .dark))
    }

    @ViewBuilder private var content: some View {
        switch router.phase {
        case .splash:
            SplashView()
        case .server(let reason):
            ServerView(router: router, reason: reason,
                       onCancel: router.session != nil && reason == .firstRun ? { Task { await router.start() } } : nil)
        case .onboarding:
            Text("Hub setup").foregroundStyle(.secondary)
        case .login:
            LoginView(router: router)
        case .home:
            HomePlaceholder(router: router)
        }
    }
}

private struct HomePlaceholder: View {
    let router: AppRouter
    var body: some View {
        VStack(spacing: 16) {
            Text("Signed in as \(router.session?.username ?? "")")
            Button("Sign out") { router.signOut() }
        }
    }
}
