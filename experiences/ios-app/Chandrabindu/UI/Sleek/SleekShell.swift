import SwiftUI

/// Wraps a Sleek screen: sticky header over a scrolling body.
struct ScreenContainer<Content: View, Trailing: View>: View {
    @Environment(\.sleek) private var s
    let title: String
    var greeting: String?
    var onBack: (() -> Void)?
    var scrolls = true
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
            SleekHeader(title: title, greeting: greeting, onBack: onBack, trailing: trailing)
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
    @State private var confirmSignOut = false
    @State private var syncing = false
    @State private var goodnightOpen = false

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
                ScreenHost(screen: screen, router: router, store: store, nav: nav)
            }
        }
        .scrollContentBackground(.hidden)
        .refreshable { await store.refresh() }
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

    var body: some View {
        ScreenContainer(title: title, onBack: { nav.back() }) {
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

    @ViewBuilder private var content: some View {
        switch screen {
        default:
            Text("\(screen.title) is on its way.").foregroundStyle(.secondary).frame(maxWidth: .infinity).padding(.top, 60)
        }
    }
}
