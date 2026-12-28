import SwiftUI

/// Wraps a Sleek screen: sticky header over a scrolling body.
/// What pulling a page down does. Set from outside the page so it lands on the page's own
/// vertical scroller only: a refresh set above the header reaches the sideways room pills, and
/// one set inside the page never reaches the scroller at all.
private struct PageRefreshKey: EnvironmentKey { static let defaultValue: (() async -> Void)? = nil }
extension EnvironmentValues {
    var pageRefresh: (() async -> Void)? {
        get { self[PageRefreshKey.self] }
        set { self[PageRefreshKey.self] = newValue }
    }
}

private struct PageRefresh: ViewModifier {
    let action: (() async -> Void)?
    func body(content: Content) -> some View {
        if let action { content.refreshable { await action() } } else { content }
    }
}

struct ScreenContainer<Content: View, Trailing: View>: View {
    @Environment(\.sleek) private var s
    @Environment(\.pageRefresh) private var pageRefresh
    let title: String
    var greeting: String?
    var onBack: (() -> Void)?
    var onLogo: (() -> Void)?
    var scrolls = true
    var accessory: AnyView?
    /// Shows the mains banner under the header while the grid is out.
    var store: HomeStore?
    @ViewBuilder var trailing: () -> Trailing
    @ViewBuilder var content: () -> Content

    var body: some View {
        Group {
            if scrolls {
                ScrollView {
                    content().padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 120)
                        .frame(maxWidth: 1100).frame(maxWidth: .infinity)
                }
                .modifier(PageRefresh(action: pageRefresh))
            } else {
                content().modifier(PageRefresh(action: pageRefresh))
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            VStack(spacing: 0) {
                SleekHeader(title: title, greeting: greeting, onBack: onBack, onLogo: onLogo, trailing: trailing)
                if let store { MainsBanner(store: store); PowerQualityBanner(store: store) }
                accessory
            }
            // Frosted up to the screen edge so scrolled content never shows through.
            .background(.regularMaterial, ignoresSafeAreaEdges: .top)
        }
        .toolbar(.hidden, for: .navigationBar)
        .background { SleekBackground() }
    }
}

/// Signed-in app: the nav stack, the floating buttons and the overlays.
struct SleekShell: View {
    @Environment(\.sleek) private var s
    let router: AppRouter
    let store: HomeStore
    @Bindable var nav: NavStack
    @State private var rules: RulesStore

    init(router: AppRouter, store: HomeStore, nav: NavStack) {
        self.router = router
        self.store = store
        self.nav = nav
        _rules = State(initialValue: RulesStore(home: store))
        _assistant = State(initialValue: AssistantModel(home: store))
        _voice = State(initialValue: VoiceSession(home: store, audio: AudioIO()) { RealtimeSocket(model: $0, secret: $1) })
        _screensaver = State(initialValue: ScreensaverController(home: store))
    }
    @State private var confirmSignOut = false
    @State private var syncing = false
    @State private var goodnightOpen = false
    @State private var protectedDismissed = false
    @State private var assistant: AssistantModel
    /// Talking in the assistant: one session per app run, so the thread survives closing the sheet.
    @State private var voice: VoiceSession
    @State private var assistantOpen = false
    @State private var screensaver: ScreensaverController
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack(path: $nav.path) {
            ScreenContainer(title: store.houseName, greeting: Greeting.text(), onLogo: { router.side = .start }, store: store) {
                if store.canEdit {
                    IconButton(symbol: syncing ? "hourglass" : "icloud.and.arrow.down", label: "Sync from cloud") { sync() }
                        .disabled(syncing)
                }
                MainsButton(store: store)
                ThemeToggleButton()
                IconButton(symbol: "gearshape", label: "Settings") { nav.push(.settings) }
                IconButton(symbol: "rectangle.portrait.and.arrow.right", label: "Log out") { confirmSignOut = true }
            } content: {
                if store.loaded {
                    HomeView(store: store, nav: nav, openGoodnight: { goodnightOpen = true }, openAssistant: { assistantOpen = true },
                             openTheatre: { router.side = .theatre })
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
                }
            }
            .environment(\.pageRefresh, { await store.refresh() })
            .navigationDestination(for: Screen.self) { screen in
                ScreenHost(screen: screen, router: router, store: store, nav: nav, rules: rules, screensaver: screensaver)
            }
        }
        .scrollContentBackground(.hidden)
        .overlay(alignment: .bottomLeading) { if nav.path.last != .settings { FloatingControls(store: store) } }
        .overlay(alignment: .bottomTrailing) {
            if store.aiAvailable && nav.path.last != .settings { AssistantButton { assistantOpen = true } }
        }
        .sheet(isPresented: $assistantOpen) {
            AssistantView(model: assistant, voice: voice)
        }
        .task(id: store.mains) { if store.mains != nil { PowerNotifications.askOnce() } }
        .overlay {
            if screensaver.active { ScreensaverOverlay(controller: screensaver).transition(.opacity) }
        }
        .background { WindowTouchReporter { screensaver.touched() } }
        .onChange(of: scenePhase) { _, phase in screensaver.foreground = phase == .active }
        .task { HomeShortcuts.updateAppShortcutParameters() }
        // Keeps the tile badges and the home "N pending" fresh, like the web's shared 15 s poll.
        .task {
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(15))
                if store.foreground { await store.refreshSchedules() }
            }
        }
        .overlay {
            // Same stacking as the web: setup gate over lock over the protected popup (all above the screensaver).
            if store.loaded && store.setupGateOpen {
                SetupGateView(store: store)
            } else if store.appLocked {
                LockedOverlayView(store: store)
            } else if store.loaded && !protectedDismissed && !store.protectedOff.isEmpty {
                ProtectedAlertView(store: store) { protectedDismissed = true }
            }
        }
        .animation(.easeInOut(duration: 0.25), value: store.appLocked)
        .fullScreenCover(isPresented: $goodnightOpen) {
            GoodnightView(store: store) { goodnightOpen = false }
        }
        .confirmationDialog("Log out of \(store.houseName)?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Log out", role: .destructive) { store.detach(); router.signOut() }
        }
        .onChange(of: store.rooms) { _, rooms in
            if store.loaded { nav.prune(knownRooms: Set(rooms.map(\.id))) }
        }
        .alert("Something went wrong", isPresented: Binding(get: { store.lastError != nil }, set: { if !$0 { store.lastError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(store.lastError ?? "") }
    }

    private func sync() {
        syncing = true
        Task {
            await store.perform { try await $0.send("/api/sync", timeout: 120) }
            await store.refresh()
            syncing = false
        }
    }
}

/// Inner screens: Back / title / theme / Home.
struct ScreenHost: View {
    let screen: Screen
    let router: AppRouter
    let store: HomeStore
    let nav: NavStack
    let rules: RulesStore
    let screensaver: ScreensaverController
    /// Bumped by a pull on screens that reload themselves (Insights, Usage, Drive).
    @State private var reloads = 0

    var body: some View {
        if case .settings = screen {
            SettingsView(router: router, store: store)
                .refreshable { await store.refresh() }
        } else {
            container
        }
    }

    private var container: some View {
        ScreenContainer(title: title, onBack: { nav.back() }, accessory: accessory, store: store) {
            MainsButton(store: store, big: true)
            ThemeToggleButton(big: true)
            IconButton(symbol: "house.fill", label: "Home", big: true) { nav.home() }
        } content: {
            content
        }
        .environment(\.pageRefresh, refresh)
    }

    private var refresh: () async -> Void {
        switch screen {
        case .room(let id):
            let ids = store.room(id)?.devices.map(\.id) ?? []
            return { await store.refreshStatuses(only: ids, fresh: true) }
        case .routines, .automations, .shortcuts, .switchGroups:
            return { await rules.load() }
        case .tvs, .usage, .insights, .drive, .driveAt:
            return { reloads += 1 }
        case .schedules:
            return { await store.refreshSchedules() }
        default:
            return { await store.refresh() }
        }
    }

    private var title: String {
        if case .room(let id) = screen { return store.room(id)?.name ?? "Room" }
        return screen.title
    }

    private var accessory: AnyView? {
        guard case .room(let id) = screen else { return nil }
        return AnyView(RoomSwitcher(store: store, activeId: id) { nav.switchRoom($0) })
    }

    @ViewBuilder private var content: some View {
        switch screen {
        case .rooms:
            RoomListView(store: store, nav: nav)
        case .room(let id):
            if let room = store.room(id) {
                RoomDetailView(store: store, room: room)
            }
        case .favourites:
            FavouritesView(store: store)
        case .tvs:
            TvCards(store: store).id(reloads)
        case .routines:
            RoutinesView(rules: rules).task { await rules.load() }
        case .automations:
            AutomationsView(rules: rules).task { await rules.load() }
        case .shortcuts:
            ShortcutsView(rules: rules).task { await rules.load() }
        case .switchGroups:
            SwitchGroupsView(rules: rules).task { await rules.load() }
        case .schedules:
            SchedulesListView(store: store)
        case .usage:
            UsageView(store: store, reloads: reloads)
        case .screensaver:
            ScreensaverSettingsView(controller: screensaver)
        case .drive:
            DriveScreen(store: store, nav: nav, reloads: reloads)
        case .driveAt(let scope, let path):
            DriveScreen(store: store, nav: nav, reloads: reloads, scope: scope, path: path)
                .id("\(scope):\(path)") // From one place to another this level stays, but it is a new screen.
        case .share:
            ShareScreen(store: store)
        case .insights:
            InsightsView(store: store, reloads: reloads) { nav.push(.settings) }
        default:
            Text("\(screen.title) is on its way.").foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.top, 60)
        }
    }
}
