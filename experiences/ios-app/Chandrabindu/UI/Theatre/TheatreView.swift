import SwiftUI

/// The Theatre: the drive's films and series, as the web shows them on a phone.
struct TheatreView: View {
    enum Page: String { case search, home, films, series }

    let openStart: () -> Void
    let openHouse: () -> Void
    let openFiles: () -> Void
    @State private var store: TheatreStore
    @State private var page: Page = .home
    /// The series whose page is open.
    @State private var path: [String] = []
    @State private var film: FilmModel?
    /// The card opened last, whose words stand at the top.
    @State private var last: (row: String, id: String, series: String?)?
    @State private var q = ""
    @State private var found: [DriveCard] = []
    @State private var waited = false
    @Environment(\.scenePhase) private var scenePhase

    init(home: HomeStore, person: String, openStart: @escaping () -> Void, openHouse: @escaping () -> Void, openFiles: @escaping () -> Void) {
        self.openStart = openStart; self.openHouse = openHouse; self.openFiles = openFiles
        _store = State(initialValue: TheatreStore(home: home, person: person))
    }

    private var home: HomeStore { store.home }

    var body: some View {
        NavigationStack(path: $path) {
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Stage.ink.ignoresSafeArea())
                .safeAreaInset(edge: .bottom, spacing: 0) { bar }
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(for: String.self) { id in
                    if let s = store.library?.series.first(where: { $0.id == id }) {
                        SeriesPage(store: store, series: s) { ep, at in play(DriveCard(s, ep), at: at) }
                    }
                }
        }
        .foregroundStyle(.white)
        .tint(Stage.accent)
        .environment(\.colorScheme, .dark)
        .environment(\.sleek, Sleek(dark: true))
        .overlay(alignment: .bottom) { toast }
        .fullScreenCover(item: $film) { FilmPlayerView(model: $0, store: store) }
        .task { await arrive() }
        .task(id: home.lanBase) {
            guard home.lanBase != nil, store.library == nil else { return }
            await store.load()
        }
        .task(id: store.library != nil) {
            guard store.library != nil else { return }
            async let places: Void = store.syncPlaces()
            async let taste: Void = store.loadTaste()
            _ = await (places, taste)
        }
        .onChange(of: scenePhase) { _, phase in if phase == .active { Task { await store.syncPlaces() } } }
    }

    private func arrive() async {
        waited = false
        if home.lanBase == nil { home.driveOpened() }
        // Give the home address check a few seconds to answer before saying we're away.
        try? await Task.sleep(for: .seconds(4))
        waited = true
    }

    private func retry() {
        store.forgetFolders()
        Task {
            if home.lanBase == nil { await arrive() } else { await store.load() }
        }
    }

    // MARK: - Pages

    @ViewBuilder private var content: some View {
        if store.library == nil {
            if home.lanBase == nil, waited { trouble("wifi.slash", driveLanOnly) }
            else if let e = store.error { trouble(e.lanOnly ? "wifi.slash" : "externaldrive.badge.xmark", UploadTray.message(e)) }
            else { ProgressView().controlSize(.large).accessibilityLabel("Loading") }
        } else {
            switch page {
            case .home: rows(.home)
            case .films: rows(.films)
            case .series: rows(.series)
            case .search: search
            }
        }
    }

    private func trouble(_ symbol: String, _ title: String) -> some View {
        VStack(spacing: 0) {
            EmptyState(symbol: symbol, title: title)
            StageButton(title: "Retry", symbol: "arrow.clockwise", action: retry)
        }
    }

    @ViewBuilder private func rows(_ which: RowsPage) -> some View {
        let rows = store.rows(which)
        if let hero = DriveLibrary.pick(rows, row: last?.row, id: last?.id, series: last?.series) {
            GeometryReader { g in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 22) {
                        TheatreHero(store: store, card: hero, height: g.size.height)
                        ForEach(rows) { r in
                            TheatreRow(store: store, row: r) { c in open(c, among: r.cards, row: r.id) }
                        }
                    }
                    .padding(.bottom, 24)
                }
                .ignoresSafeArea(edges: .top)
            }
            .id(which)
        } else {
            EmptyState(symbol: "film", title: "No films yet", detail: "Films and series added to the drive show here.")
        }
    }

    private var search: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Search").font(.system(size: 28, weight: .bold)).accessibilityAddTraits(.isHeader).padding(.horizontal, 16)
                TextField("", text: $q, prompt: Text("Title, genre or year").foregroundStyle(Stage.faint))
                    .font(.system(size: 20)).autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search)
                    .padding(.vertical, 8)
                    .overlay(alignment: .bottom) { Rectangle().fill(.white.opacity(0.3)).frame(height: 2) }
                    .padding(.horizontal, 16)
                    .accessibilityLabel("Search the drive")
                    .onChange(of: q) { _, v in if v.count > 40 { q = String(v.prefix(40)) } }
                if !q.trimmingCharacters(in: .whitespaces).isEmpty {
                    StageButton(title: store.asking ? "Searching…" : "Search with AI", symbol: "sparkles", tint: Tw.amber300, busy: store.asking) {
                        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
                        Task {
                            await store.searchWithAi(q)
                            found = store.find(q)
                        }
                    }
                    .padding(.horizontal, 16)
                }
                if found.isEmpty {
                    Text("Nothing on the drive matches that").foregroundStyle(Stage.faint).padding(.horizontal, 16)
                } else {
                    TheatreGrid(store: store, cards: found) { open($0, among: found) }
                }
            }
            .padding(.vertical, 16)
        }
        .scrollDismissesKeyboard(.immediately)
        .onAppear { found = store.find(q) }
        .onChange(of: q) { _, v in found = store.find(v) }
    }

    // MARK: - Opening

    private func open(_ card: DriveCard, among row: [DriveCard], row id: String? = nil) {
        if let id { last = (id, card.id, card.series?.id) }
        if card.wanted { store.toast = "Not on the drive yet" }
        else if let s = card.series, card.episode == nil { path.append(s.id) }
        else { play(card, among: row) }
    }

    private func play(_ card: DriveCard, among row: [DriveCard] = [], at ms: Int? = nil) {
        guard film == nil else { return }
        Task {
            // It may have been watched further on another device.
            await store.syncPlaces()
            if film == nil { film = FilmModel(store: store, card: card, row: row.filter { $0.series == nil && !$0.wanted }, startAt: ms) }
        }
    }

    // MARK: - The bar

    private var bar: some View {
        GeometryReader { g in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 0) {
                    item(.search, "Search", "magnifyingglass")
                    item(.home, "Home", "house")
                    if store.library?.plain.isEmpty == false { item(.films, "Films", "film") }
                    if store.library?.series.isEmpty == false { item(.series, "Series", "tv") }
                    barButton("All files", "externaldrive", action: openFiles)
                    barButton("Home Control", "lightbulb", width: 84, action: openHouse)
                }
                .frame(minWidth: g.size.width)
            }
            .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
        }
        .frame(height: 60)
        .background(Stage.ink.ignoresSafeArea())
        .overlay(alignment: .top) { Rectangle().fill(.white.opacity(0.1)).frame(height: 1) }
    }

    private func item(_ p: Page, _ label: String, _ symbol: String) -> some View {
        barButton(label, symbol, on: page == p) {
            if page != p { last = nil; q = "" }
            page = p
        }
    }

    private func barButton(_ label: String, _ symbol: String, width: CGFloat = 62, on: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: symbol).font(.system(size: 19)).frame(height: 22)
                Text(label).font(.system(size: 10, weight: .medium)).lineLimit(1)
            }
            .foregroundStyle(on ? .white : Tw.slate400)
            .frame(minWidth: width, maxWidth: .infinity, minHeight: 60)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    @ViewBuilder private var toast: some View {
        if let t = store.toast {
            Text(t).font(.system(size: 15, weight: .medium)).multilineTextAlignment(.center)
                .padding(.horizontal, 18).padding(.vertical, 12)
                .background(Tw.slate800, in: Capsule())
                .padding(.horizontal, 24).padding(.bottom, 76)
                .transition(.opacity)
                .task(id: t) {
                    AccessibilityNotification.Announcement(t).post()
                    try? await Task.sleep(for: .seconds(2.5))
                    if !Task.isCancelled { withAnimation { store.toast = nil } }
                }
        }
    }
}

/// The words of the card opened last (or the first one), over its wide picture.
struct TheatreHero: View {
    let store: TheatreStore
    let card: DriveCard
    let height: CGFloat

    var body: some View {
        let say = CardWords(card, store.places), rating = store.taste.ratings[card.id]
        VStack(alignment: .leading, spacing: 8) {
            Text(card.title).font(.system(size: 32, weight: .bold)).lineLimit(2).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader)
            if !say.info.isEmpty { Text(say.info).font(.system(size: 15)).foregroundStyle(Stage.soft) }
            if let about = say.about { Text(about).font(.system(size: 15)).foregroundStyle(Tw.slate200).lineLimit(3) }
            HStack(spacing: 6) {
                if let rating, rating != 0 { Image(systemName: rating > 0 ? "hand.thumbsup.fill" : "hand.thumbsdown.fill") }
                Text(card.wanted ? "Hold it if this is not for you" : rating == 1 ? "You like this" : rating == -1 ? "Not for you" : "Hold a card to like or dislike")
            }
            .font(.system(size: 13)).foregroundStyle(Stage.faint)
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: 700, alignment: .leading)
        .frame(maxWidth: .infinity, minHeight: height * 0.5, alignment: .bottomLeading)
        .background(alignment: .top) { TheatreBackdrop(store: store, card: card, height: height * 0.62) }
    }
}

/// A wide picture that fades to black under the words.
struct TheatreBackdrop: View {
    let store: TheatreStore
    let card: DriveCard
    let height: CGFloat

    var body: some View {
        CardPicture(store: store, card: card, shape: .screen, points: 640)
            .id(card.id)
            .frame(height: height)
            .overlay {
                LinearGradient(stops: [.init(color: Stage.ink.opacity(0.3), location: 0), .init(color: Stage.ink.opacity(0.35), location: 0.35),
                                       .init(color: Stage.ink.opacity(0.85), location: 0.7), .init(color: Stage.ink, location: 0.95)], startPoint: .top, endPoint: .bottom)
            }
    }
}
