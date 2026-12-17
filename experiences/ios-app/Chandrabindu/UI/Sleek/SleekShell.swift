import SwiftUI

/// Wraps a Sleek screen: sticky header over a scrolling body.
struct ScreenContainer<Content: View, Trailing: View>: View {
    @Environment(\.sleek) private var s
    let title: String
    var greeting: String?
    var onBack: (() -> Void)?
    var scrolls = true
    var accessory: AnyView?
    @ViewBuilder var trailing: () -> Trailing
    @ViewBuilder var content: () -> Content

    var body: some View {
        Group {
            if scrolls {
                ScrollView {
                    content().padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 120)
                        .frame(maxWidth: 1100).frame(maxWidth: .infinity)
                }
            } else {
                content()
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            VStack(spacing: 0) {
                SleekHeader(title: title, greeting: greeting, onBack: onBack, trailing: trailing)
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
    @State private var nav = NavStack()
    @State private var rules: RulesStore

    init(router: AppRouter, store: HomeStore) {
        self.router = router
        self.store = store
        _rules = State(initialValue: RulesStore(home: store))
        _assistant = State(initialValue: AssistantModel(home: store))
        _screensaver = State(initialValue: ScreensaverController(home: store))
    }
    @State private var confirmSignOut = false
    @State private var syncing = false
    @State private var goodnightOpen = false
    @State private var protectedDismissed = false
    @State private var assistant: AssistantModel
    @State private var assistantOpen = false
    @State private var screensaver: ScreensaverController
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack(path: $nav.path) {
            ScreenContainer(title: store.houseName, greeting: Greeting.text()) {
                if store.canEdit {
                    IconButton(symbol: syncing ? "hourglass" : "icloud.and.arrow.down", label: "Sync from cloud") { sync() }
                        .disabled(syncing)
                }
                ThemeToggleButton()
                IconButton(symbol: "gearshape", label: "Settings") { nav.push(.settings) }
                IconButton(symbol: "rectangle.portrait.and.arrow.right", label: "Log out") { confirmSignOut = true }
            } content: {
                if store.loaded {
                    HomeView(store: store, nav: nav, openGoodnight: { goodnightOpen = true })
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
                }
            }
            .navigationDestination(for: Screen.self) { screen in
                ScreenHost(screen: screen, router: router, store: store, nav: nav, rules: rules, screensaver: screensaver)
            }
        }
        .scrollContentBackground(.hidden)
        .refreshable { await store.refresh() }
        .overlay(alignment: .bottomLeading) { if nav.path.last != .settings { FloatingControls(store: store) } }
        .overlay(alignment: .bottomTrailing) {
            if store.aiAvailable && nav.path.last != .settings { AssistantButton { assistantOpen = true } }
        }
        .sheet(isPresented: $assistantOpen) {
            AssistantView(model: assistant)
        }
        .overlay {
            if screensaver.active { ScreensaverOverlay(controller: screensaver).transition(.opacity) }
        }
        .background { WindowTouchReporter { screensaver.touched() } }
        .onChange(of: scenePhase) { _, phase in screensaver.foreground = phase == .active }
        .task { HomeShortcuts.updateAppShortcutParameters() }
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

    var body: some View {
        if case .settings = screen {
            SettingsView(router: router, store: store)
        } else {
            container
        }
    }

    private var container: some View {
        ScreenContainer(title: title, onBack: { nav.back() }, accessory: accessory) {
            ThemeToggleButton(big: true)
            IconButton(symbol: "house.fill", label: "Home", big: true) { nav.home() }
        } content: {
            content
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
                    .refreshable { await store.refreshStatuses(only: room.devices.map(\.id), fresh: true) }
            }
        case .favourites:
            FavouritesView(store: store)
        case .routines:
            RoutinesView(rules: rules).task { await rules.load() }.refreshable { await rules.load() }
        case .automations:
            AutomationsView(rules: rules).task { await rules.load() }.refreshable { await rules.load() }
        case .shortcuts:
            ShortcutsView(rules: rules).task { await rules.load() }.refreshable { await rules.load() }
        case .switchGroups:
            SwitchGroupsView(rules: rules).task { await rules.load() }.refreshable { await rules.load() }
        case .usage:
            UsageView(store: store)
        case .screensaver:
            ScreensaverSettingsView(controller: screensaver)
        case .voice:
            VoiceView(store: store)
        case .insights:
            InsightsView(store: store) { nav.push(.settings) }
        default:
            Text("\(screen.title) is on its way.").foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.top, 60)
        }
    }
}
