import SwiftUI

/// One of the house's TVs (GET /api/tvs), with a remote at POST /api/tvs/{id}/key once the TV set it is plugged into
/// passed the hub's check.
struct HouseTv: Decodable, Identifiable, Equatable {
    let id: String
    let name: String
    let model: String
    let roomId: String?
    /// Missing from a hub that has no check yet: its remotes work as they did.
    var set: Check?

    struct Check: Decodable, Equatable { let state: String; let name: String?; let note: String? }
    var checked: String { self.set?.state ?? "ok" }
}

struct TvsResponse: Decodable { let tvs: [HouseTv]; var canSetUp: Bool? }

/// A TV set a stick could be plugged into (GET /api/tvs/{id}/set), already checked.
struct SetChoice: Decodable, Identifiable { let id, name, detail: String; let works: Bool }
struct SetChoices: Decodable { let choices: [SetChoice] }
struct ChosenSet: Decodable { let tv: HouseTv }

/// The house's TVs, each opening its remote (TvCards.tsx). With `roomId`, only that room's, and nothing when it has none.
struct TvCards: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    var roomId: String?
    @State private var tvs: [HouseTv]?
    @State private var failed = false
    @State private var open: HouseTv?
    @State private var canSetUp = false

    var body: some View {
        let shown = (tvs ?? []).filter { roomId == nil || $0.roomId == roomId }
        VStack(alignment: .leading, spacing: 12) {
            if !shown.isEmpty {
                if roomId != nil { Text("TV").font(.system(size: 13, weight: .semibold)).tracking(0.6).foregroundStyle(s.faint).padding(.horizontal, 4) }
                ForEach(shown) { tv in card(tv) }
            } else if roomId == nil {
                Group {
                    if failed { Text("The TVs couldn’t be loaded. Try again in a moment.") }
                    else if tvs == nil { ProgressView() }
                    else { Text("No TVs yet. Sign in to the Chandrabindu app on a TV and it shows up here.") }
                }
                .foregroundStyle(s.muted).multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.vertical, 40)
            }
        }
        .task { await load() }
        .sheet(item: $open) { TvRemote(store: store, tv: $0, canSetUp: canSetUp) { tv in tvs = tvs?.map { $0.id == tv.id ? tv : $0 } } }
    }

    private func load() async {
        do {
            guard let client = store.client else { return }
            let r: TvsResponse = try await client.get("/api/tvs")
            tvs = r.tvs
            canSetUp = r.canSetUp ?? false
        } catch { failed = !(error is CancellationError) }
    }

    private func card(_ tv: HouseTv) -> some View {
        Button { open = tv } label: {
            HStack(spacing: 16) {
                Image(systemName: "tv.fill").font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(s.dark ? Tw.slate900 : .white)
                    .frame(width: 48, height: 48)
                    .background(LinearGradient(colors: s.dark ? [.white, .white] : [Tw.violet500, Tw.indigo600], startPoint: .topLeading, endPoint: .bottomTrailing),
                                in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(tv.name).font(.body.weight(.semibold)).foregroundStyle(s.title)
                    Text(tv.roomId == nil ? "No room picked in its settings" : tv.model.isEmpty ? "Open the remote" : tv.model)
                        .font(.subheadline).foregroundStyle(s.muted)
                }
                .lineLimit(1)
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.system(size: 16, weight: .semibold)).foregroundStyle(s.faint)
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading).glass(s, radius: 26)
        }
        .buttonStyle(PressableStyle(scale: 0.98))
    }
}

/// Which TV set a stick is plugged into: what the hub finds on the network, each already checked (TvSetPicker.tsx).
private struct TvSetPicker: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let tv: HouseTv
    let done: (HouseTv?) -> Void
    @State private var choices: [SetChoice]?
    @State private var saving: String?
    @State private var error: String?
    @State private var round = 0
    private var path: String { "/api/tvs/\(tv.id)/set" }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("First, which TV is it plugged into?").font(.headline).foregroundStyle(s.title)
            Text("Each TV is checked to see if it can be controlled from here. It has to be on, and on the same Wi-Fi as the hub.")
                .font(.subheadline).foregroundStyle(s.muted).padding(.bottom, 8)
            if choices == nil, error == nil {
                HStack(spacing: 8) { ProgressView(); Text("Checking the TVs on your Wi-Fi…").font(.subheadline).foregroundStyle(s.muted) }
                    .frame(maxWidth: .infinity).padding(.vertical, 28)
            }
            ForEach(choices ?? []) { c in
                Button { choose(c.id) } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(c.name).fontWeight(.medium).foregroundStyle(s.title).lineLimit(1)
                            Text(c.detail).font(.caption).foregroundStyle(!c.works ? s.muted : s.dark ? Tw.emerald400 : Color(red: 4 / 255, green: 120 / 255, blue: 87 / 255))
                        }
                        Spacer(minLength: 0)
                        if saving == c.id { ProgressView() }
                    }
                    .multilineTextAlignment(.leading).padding(14).glass(s, radius: 16).contentShape(Rectangle())
                }
                .buttonStyle(PressableStyle(scale: 0.98))
            }
            if let error { Text(error).font(.subheadline).foregroundStyle(s.danger) }
            HStack {
                GhostButton(title: "Back") { done(nil) }
                Spacer()
                GhostButton(title: "Check again") { round += 1 }.disabled(choices == nil && error == nil)
            }
            .padding(.top, 8)
        }
        .disabled(saving != nil)
        .task(id: round) { await look() }
    }

    private func look() async {
        choices = nil
        error = nil
        do {
            guard let client = store.client else { return }
            let r: SetChoices = try await client.get(path)
            choices = r.choices
        } catch { if !Task.isCancelled { self.error = "The TVs couldn’t be checked. Try again." } }
    }

    private func choose(_ id: String) {
        saving = id
        error = nil
        Task {
            defer { saving = nil }
            do {
                guard let client = store.client else { return }
                let r: ChosenSet = try await client.call(path, method: "PUT", body: ["choice": id])
                done(r.tv)
            } catch { self.error = error.localizedDescription }
        }
    }
}

/// One TV's remote, once its set passed the check (TvRemote.tsx).
struct TvRemote: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    @State var tv: HouseTv
    let canSetUp: Bool
    let changed: (HouseTv) -> Void
    @State private var choosing: Bool
    @State private var error: String?

    init(store: HomeStore, tv: HouseTv, canSetUp: Bool, changed: @escaping (HouseTv) -> Void) {
        self.store = store
        self.canSetUp = canSetUp
        self.changed = changed
        _tv = State(initialValue: tv)
        _choosing = State(initialValue: canSetUp && tv.checked == "unchecked")
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                HStack(spacing: 12) {
                    Group {
                        if tv.checked == "ok", !choosing { key("power", "Power", "power", tint: Tw.rose500, radius: 24) } else { Color.clear }
                    }
                    .frame(width: 48)
                    VStack(spacing: 2) {
                        Text(tv.name).font(.headline).foregroundStyle(s.title)
                        if !tv.model.isEmpty, tv.model != tv.name { Text(tv.model).font(.caption).foregroundStyle(s.muted) }
                    }
                    .lineLimit(1).frame(maxWidth: .infinity)
                    IconButton(symbol: "xmark", label: "Close", big: true) { dismiss() }
                }
                .frame(height: 48)
                .padding(.bottom, 12)

                if choosing {
                    TvSetPicker(store: store, tv: tv) { new in
                        choosing = false
                        error = nil
                        if let new { tv = new; changed(new) }
                    }
                } else if tv.checked == "ok" {
                    keys
                } else {
                    Text((tv.set?.note ?? "") + (tv.checked == "unchecked" && !canSetUp ? " Ask an admin to open it once." : ""))
                        .foregroundStyle(s.muted).multilineTextAlignment(.center).padding(.vertical, 16)
                    if canSetUp { PrimaryButton(title: "Check another TV") { choosing = true } }
                }
            }
            .frame(maxWidth: 320)
            .padding(24)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents([.height(690), .large])
        .presentationDragIndicator(.visible)
    }

    @ViewBuilder private var keys: some View {
        ZStack {
            side("up", "Up", "chevron.up", .top)
            side("right", "Right", "chevron.right", .trailing)
            side("down", "Down", "chevron.down", .bottom)
            side("left", "Left", "chevron.left", .leading)
            Button { press("ok") } label: {
                Text("OK").font(.title3.weight(.semibold)).foregroundStyle(s.primaryFg)
                    .frame(width: 118, height: 118).background(s.primaryBg, in: Circle()).contentShape(Circle())
            }
            .buttonStyle(PressableStyle(scale: 0.95))
        }
        .frame(width: 236, height: 236)
        .clipShape(Circle())
        .glass(s, radius: 118)
        .padding(.bottom, 8)

        row {
            key("back", "Back", "arrow.uturn.backward")
            key("home", "Home", "house")
        }
        row {
            key("rewind", "Rewind", "backward.fill")
            key("playPause", "Play or pause", "playpause.fill")
            key("forward", "Fast forward", "forward.fill")
        }
        row {
            key("volumeDown", "Volume down", "minus")
            key("mute", "Mute or unmute", "speaker.slash.fill")
            key("volumeUp", "Volume up", "plus")
        }
        if let error { Text(error).font(.subheadline).foregroundStyle(s.danger).multilineTextAlignment(.center).padding(.top, 4) }
        if canSetUp {
            Button(tv.set?.name.map { "Plugged into \($0). Change" } ?? "Change the TV it is plugged into") { choosing = true }
                .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center).frame(minHeight: 44)
        }
    }

    private func row(@ViewBuilder _ keys: () -> some View) -> some View { HStack(spacing: 8, content: keys).frame(height: 56) }

    /// A quarter of the ring round OK.
    private func side(_ k: String, _ label: String, _ symbol: String, _ edge: Alignment) -> some View {
        Button { press(k) } label: {
            Image(systemName: symbol).font(.system(size: 22, weight: .semibold)).foregroundStyle(s.title)
                .padding(18).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: edge)
        }
        .buttonStyle(QuarterStyle(shape: Quarter(edge: edge), lit: s.title.opacity(0.18)))
        .accessibilityLabel(label)
    }

    private func key(_ k: String, _ label: String, _ symbol: String, tint: Color? = nil, radius: CGFloat = 16) -> some View {
        Button { press(k) } label: {
            Image(systemName: symbol).font(.system(size: 20, weight: .semibold)).foregroundStyle(tint ?? s.title)
                .frame(maxWidth: .infinity, maxHeight: .infinity).glass(s, radius: radius).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle(scale: 0.9))
        .accessibilityLabel(label)
    }

    private func press(_ k: String) {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        Task { error = await store.pressTvKey(tv.id, k) }
    }
}

/// The triangle from the middle to one side; taps outside it go to the quarter they are in.
private struct Quarter: Shape {
    let edge: Alignment
    func path(in r: CGRect) -> Path {
        let (a, b): (CGPoint, CGPoint) = switch edge {
        case .top: (CGPoint(x: r.minX, y: r.minY), CGPoint(x: r.maxX, y: r.minY))
        case .trailing: (CGPoint(x: r.maxX, y: r.minY), CGPoint(x: r.maxX, y: r.maxY))
        case .bottom: (CGPoint(x: r.maxX, y: r.maxY), CGPoint(x: r.minX, y: r.maxY))
        default: (CGPoint(x: r.minX, y: r.maxY), CGPoint(x: r.minX, y: r.minY))
        }
        return Path { $0.addLines([CGPoint(x: r.midX, y: r.midY), a, b]); $0.closeSubpath() }
    }
}

private struct QuarterStyle: ButtonStyle {
    let shape: Quarter
    let lit: Color
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.background(shape.fill(configuration.isPressed ? lit : .clear)).contentShape([.interaction, .accessibility], shape)
    }
}
