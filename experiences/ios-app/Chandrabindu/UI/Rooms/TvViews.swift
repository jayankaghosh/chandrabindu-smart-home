import SwiftUI

/// One of the house's TVs (GET /api/tvs), with a remote at POST /api/tvs/{id}/key.
struct HouseTv: Decodable, Identifiable, Equatable {
    let id: String
    let name: String
    let model: String
    let roomId: String?
}

struct TvsResponse: Decodable { let tvs: [HouseTv] }

/// The house's TVs, each opening its remote (TvCards.tsx). With `roomId`, only that room's, and nothing when it has none.
struct TvCards: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    var roomId: String?
    @State private var tvs: [HouseTv]?
    @State private var failed = false
    @State private var open: HouseTv?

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
        .sheet(item: $open) { TvRemote(store: store, tv: $0) }
    }

    private func load() async {
        do {
            guard let client = store.client else { return }
            let r: TvsResponse = try await client.get("/api/tvs")
            tvs = r.tvs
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

/// One TV's remote (TvRemote.tsx).
struct TvRemote: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    let tv: HouseTv
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                HStack(spacing: 12) {
                    key("power", "Power", "power", tint: Tw.rose500, radius: 24).frame(width: 48)
                    VStack(spacing: 2) {
                        Text(tv.name).font(.headline).foregroundStyle(s.title)
                        if !tv.model.isEmpty, tv.model != tv.name { Text(tv.model).font(.caption).foregroundStyle(s.muted) }
                    }
                    .lineLimit(1).frame(maxWidth: .infinity)
                    IconButton(symbol: "xmark", label: "Close", big: true) { dismiss() }
                }
                .frame(height: 48)
                .padding(.bottom, 12)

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
            }
            .frame(maxWidth: 320)
            .padding(24)
            .frame(maxWidth: .infinity)
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents([.height(640), .large])
        .presentationDragIndicator(.visible)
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
