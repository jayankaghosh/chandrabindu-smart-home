import SwiftUI

/// The Theatre's own colours, the same on the web and the TVs. It is always dark.
enum Stage {
    static let ink = Color(hex: 0x0B0B0F), accent = Color(hex: 0x4C94FF)
    static let soft = Tw.slate300, faint = Tw.slate400

    private static let palette: [UInt32] = [0x4F46E5, 0x0369A1, 0x059669, 0xE11D48, 0xB45309, 0x7C3AED, 0x14B8A6, 0xC026D3]
    /// The colour without a picture: the same title always gets the same one, on every device.
    static func tileIndex(_ title: String) -> Int {
        let h = title.utf16.reduce(Int32(0)) { $0 &* 31 &+ Int32($1) }
        return Int((h % 8 + 8) % 8)
    }
    static func tile(_ title: String) -> Color { Color(hex: palette[tileIndex(title)]) }
}

/// Which of a card's pictures a place wants.
enum PictureShape { case tall, lying, screen }

extension TheatreStore {
    /// A card's pictures, best first. The library names them; a video it doesn't list may have its own beside it.
    func pictures(_ c: DriveCard, _ shape: PictureShape) async -> [URL] {
        guard !c.wanted, let drive = home.drive else { return [] }
        let d = c.series?.details ?? c.entry.details
        var art = DriveArt(poster: d?.poster, backdrop: d?.backdrop ?? d?.poster)
        if art.poster == nil, art.backdrop == nil {
            let dir = c.series?.folder ?? c.entry.parent
            // A flattened listing can hold deeper shared items; only siblings count.
            art = DriveTitles.artwork(c.series == nil ? c.entry.name : "", folder: await folder(dir).filter { $0.parent == dir })
        }
        func small(_ path: String) -> URL? { shape == .screen ? drive.wideURL(path) : drive.thumbURL(path) }
        let own = shape == .tall ? art.poster : art.backdrop ?? art.poster
        let mine = own.map { [small($0), drive.fileURL($0)] } ?? []
        let frame = [small(c.entry.path)]
        return (c.episode == nil ? mine + frame : frame + mine).compactMap { $0 }
    }
}

/// Pictures already fetched and made small enough for where they show.
enum TheatrePictures {
    private static let cache: NSCache<NSString, UIImage> = { let c = NSCache<NSString, UIImage>(); c.totalCostLimit = 120 << 20; return c }()

    /// The first of `urls` that loads.
    static func first(of urls: [URL], maxPixels: CGFloat, from drive: DriveClient?) async -> (UIImage, Int)? {
        for (i, url) in urls.enumerated() {
            let key = "\(url.absoluteString)|\(Int(maxPixels))" as NSString
            if let hit = cache.object(forKey: key) { return (hit, i) }
            guard let data = await drive?.picture(url), !Task.isCancelled else { continue }
            if let image = await Task.detached(operation: { DriveThumbs.decode(data, maxPixels: maxPixels) }).value {
                cache.setObject(image, forKey: key, cost: Int(image.size.width * image.size.height * image.scale * image.scale * 4))
                return (image, i)
            }
        }
        return nil
    }
}

/// A card's picture filling its frame; what is behind it shows until it has loaded.
struct CardPicture: View {
    @Environment(\.displayScale) private var scale
    let store: TheatreStore
    let card: DriveCard
    let shape: PictureShape
    let points: CGFloat
    /// Whether it is the card's own poster or backdrop, and not a frame of the film.
    var onShown: (Bool) -> Void = { _ in }
    @State private var image: UIImage?

    var body: some View {
        Color.clear.overlay {
            if let image { Image(uiImage: image).resizable().scaledToFill().transition(.opacity) }
        }
        .clipped()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .task(id: "\(card.id)|\(store.home.lanBase?.absoluteString ?? "")") {
            let urls = await store.pictures(card, shape)
            guard let found = await TheatrePictures.first(of: urls, maxPixels: points * scale, from: store.home.drive), !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.2)) { image = found.0 }
            let own = shape == .tall ? (card.series?.details ?? card.entry.details)?.poster : nil
            onShown(own != nil && found.1 < 2)
        }
    }
}

struct ProgressLine: View {
    let part: Double
    var body: some View {
        Capsule().fill(.white.opacity(0.35))
            .overlay(alignment: .leading) {
                GeometryReader { g in Capsule().fill(Tw.sky400).frame(width: g.size.width * min(max(part, 0), 1)) }
            }
            .frame(height: 4)
            .accessibilityHidden(true)
    }
}

/// A standing poster, or a lying picture with its words under it.
struct TheatreCard: View {
    enum Look { case poster, lying }
    let store: TheatreStore
    let card: DriveCard
    let look: Look
    let open: () -> Void
    @State private var shown = false
    @State private var ownPoster = false

    private var tall: Bool { look == .poster }

    var body: some View {
        let say = CardWords(card, store.places)
        Button(action: open) {
            VStack(alignment: .leading, spacing: 8) {
                Stage.tile(card.title)
                    .overlay {
                        if !shown { Image(systemName: symbol).font(.system(size: 22)).foregroundStyle(.white.opacity(0.7)).padding(.bottom, 24) }
                    }
                    .overlay { CardPicture(store: store, card: card, shape: tall ? .tall : .lying, points: tall ? 180 : 240) { shown = true; ownPoster = $0 } }
                    .overlay(alignment: .bottom) {
                        // A poster carries its own title.
                        if tall, !ownPoster {
                            Text(card.title).font(.system(size: 14, weight: .bold)).lineLimit(3).multilineTextAlignment(.center)
                                .padding(.horizontal, 8).padding(.top, 6).padding(.bottom, 10).frame(maxWidth: .infinity)
                                .background(shown ? Color(hex: 0x050509, alpha: 0.72) : .clear)
                        }
                    }
                    .overlay(alignment: .bottom) { if let p = say.progress { ProgressLine(part: p).padding(.horizontal, 8).padding(.bottom, 7) } }
                    .aspectRatio(tall ? 2 / 3 : 16 / 9, contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                if !tall {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(card.title).font(.system(size: 15, weight: .semibold))
                        if !say.under.isEmpty { Text(say.under).font(.system(size: 13)).foregroundStyle(Stage.faint) }
                    }
                    .lineLimit(1)
                }
            }
            .foregroundStyle(.white)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle(scale: 0.97))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([card.title, say.under].filter { !$0.isEmpty }.joined(separator: ". "))
        .accessibilityAddTraits(.isButton)
        .modifier(CardMenu(store: store, card: card, open: open))
    }

    private var symbol: String { card.series != nil && card.episode == nil ? "tv" : "film" }
}

/// Held down, a film, series or episode can be played, liked and disliked, or taken out of Continue watching.
struct CardMenu: ViewModifier {
    let store: TheatreStore
    let card: DriveCard
    let open: () -> Void
    /// Among a series' episodes, where one can't be taken out by itself.
    var inSeries = false

    func body(content: Content) -> some View {
        let rating = store.taste.ratings[card.id]
        content.contextMenu {
            if !card.wanted {
                let whole = card.series != nil && card.episode == nil
                Button(whole ? "Seasons and episodes" : "Play", systemImage: whole ? "list.bullet" : "play.fill", action: open)
            }
            Button(rating == 1 ? "You like this. Take it back" : "Like", systemImage: rating == 1 ? "hand.thumbsup.fill" : "hand.thumbsup") { rate(rating == 1 ? 0 : 1) }
            Button(rating == -1 ? "Not for you. Take it back" : card.wanted ? "Not for me" : "Dislike", systemImage: rating == -1 ? "hand.thumbsdown.fill" : "hand.thumbsdown") { rate(rating == -1 ? 0 : -1) }
            if !inSeries, DriveLibrary.isContinuing(card, store.places) {
                Button("Remove from Continue watching", systemImage: "xmark.circle") { Task { await store.forget(card) } }
            }
        }
    }

    private func rate(_ r: Int) { Task { await store.rate(card.id, r) } }
}

/// One row of Home, Films or Series.
struct TheatreRow: View {
    let store: TheatreStore
    let row: DriveRow
    let open: (DriveCard) -> Void

    var body: some View {
        let lying = row.id == "continue"
        VStack(alignment: .leading, spacing: 10) {
            Text(row.label).font(.system(size: 18, weight: .semibold)).padding(.horizontal, 16).accessibilityAddTraits(.isHeader)
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(alignment: .top, spacing: 12) {
                    ForEach(row.cards) { c in
                        TheatreCard(store: store, card: c, look: lying ? .lying : .poster) { open(c) }.frame(width: lying ? 212 : 120)
                    }
                }
                .padding(.horizontal, 16)
            }
            .frame(height: lying ? 170 : 180)
        }
    }
}

struct TheatreGrid: View {
    let store: TheatreStore
    let cards: [DriveCard]
    let open: (DriveCard) -> Void

    var body: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 14, alignment: .top)], alignment: .leading, spacing: 18) {
            ForEach(cards) { c in TheatreCard(store: store, card: c, look: .lying) { open(c) } }
        }
        .padding(.horizontal, 16)
    }
}

/// `solid`: the one to press first.
struct StageButton: View {
    let title: String
    var symbol: String?
    var tint: Color?
    var solid = false
    var busy = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 10) {
                if busy { ProgressView() } else if let symbol { Image(systemName: symbol).foregroundStyle(tint ?? (solid ? Tw.slate900 : .white)) }
                Text(title).fontWeight(.medium)
            }
            .font(.system(size: 16))
            .foregroundStyle(solid ? Tw.slate900 : .white)
            .padding(.horizontal, 18).padding(.vertical, 8).frame(minHeight: 44)
            .background(solid ? Color.white : .white.opacity(0.12), in: Capsule())
        }
        .buttonStyle(PressableStyle())
        .disabled(busy)
    }
}
