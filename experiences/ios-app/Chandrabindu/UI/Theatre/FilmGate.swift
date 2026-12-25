import SwiftUI

/// What must be agreed to before a film starts, one question after another. The hub says what to ask.
struct FilmGate: View {
    let store: TheatreStore
    let path: String
    let agreed: () -> Void
    let leave: () -> Void
    @State private var asks: [Confirmation]?
    @State private var failed = false
    @State private var unsaved = false
    @State private var busy = false
    @State private var attempt = 0

    var body: some View {
        ZStack {
            Stage.ink.ignoresSafeArea()
            if let ask = asks?.first {
                page(ask.title) {
                    VStack(alignment: .leading, spacing: 12) {
                        ForEach(Array(ask.blocks.enumerated()), id: \.offset) { ConfirmBlock(store: store, block: $1) }
                    }
                    if unsaved { Text("That couldn't be saved. Try again.").foregroundStyle(Tw.rose400) }
                } buttons: {
                    StageButton(title: ask.accept, solid: true, busy: busy) { accept(ask) }
                    StageButton(title: ask.deny, action: leave)
                }
                .id(ask.id)
            } else if failed {
                page("This couldn't be opened") {
                    Text("The hub didn't say whether there is something to agree to first.").foregroundStyle(Stage.soft)
                } buttons: {
                    StageButton(title: "Try again", solid: true) { attempt += 1 }
                    StageButton(title: "Close", action: leave)
                }
            } else {
                ProgressView().controlSize(.large).accessibilityLabel("Loading")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .overlay(alignment: .topLeading) { StageButton(title: "Back", symbol: "chevron.left", action: leave).padding(16) }
            }
        }
        .foregroundStyle(.white)
        .task(id: attempt) {
            failed = false
            do {
                guard let drive = store.home.drive else { throw DriveError.offLan }
                let all = try await drive.confirmations(path)
                if all.isEmpty { agreed() } else { asks = all }
            } catch { failed = !Task.isCancelled }
        }
    }

    private func page(_ title: String, @ViewBuilder text: () -> some View, @ViewBuilder buttons: () -> some View) -> some View {
        ScrollView {
            VStack(spacing: 20) {
                Text(title).font(.system(size: 28, weight: .bold)).multilineTextAlignment(.center).accessibilityAddTraits(.isHeader)
                text()
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 12) { buttons() }
                    VStack(spacing: 12) { buttons() }
                }
            }
            .frame(maxWidth: 620)
            .padding(24)
            .frame(maxWidth: .infinity)
            .containerRelativeFrame(.vertical, alignment: .center) { h, _ in h }
        }
        .defaultScrollAnchor(.top)
    }

    private func accept(_ ask: Confirmation) {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                guard let drive = store.home.drive else { throw DriveError.offLan }
                try await drive.confirm(path, id: ask.id)
                unsaved = false
                asks?.removeFirst()
                if asks?.isEmpty == true { agreed() }
            } catch { unsaved = true }
        }
    }
}

/// One paragraph or picture of a question.
private struct ConfirmBlock: View {
    let store: TheatreStore
    let block: Confirmation.Block
    @State private var image: UIImage?

    var body: some View {
        let centred = block.align == "center"
        Group {
            if block.type == "image" {
                Group {
                    if let image { Image(uiImage: image).resizable().scaledToFit() } else { Color.clear.frame(height: 1) }
                }
                .frame(maxWidth: block.width.map { CGFloat($0) } ?? 200)
                .accessibilityLabel(block.alt ?? "").accessibilityHidden(block.alt?.isEmpty != false)
                .task {
                    guard let url = block.src.flatMap({ store.home.drive?.hubURL($0) }) else { return }
                    image = await TheatrePictures.first(of: [url], maxPixels: 1200, from: store.home.drive)?.0
                }
            } else {
                words.multilineTextAlignment(centred ? .center : .leading)
            }
        }
        .frame(maxWidth: .infinity, alignment: centred ? .center : .leading)
    }

    private var words: Text {
        let runs = (block.runs ?? []).reduce(Text(block.bullet.map { $0 + " " } ?? "")) { all, r in
            var t = Text(r.text)
            if r.bold == true { t = t.bold() }
            if r.italic == true { t = t.italic() }
            if r.underline == true { t = t.underline() }
            if let c = r.color.flatMap(Self.color) { t = t.foregroundStyle(c) }
            return all + t
        }
        return runs.font(.system(size: block.size == "large" ? 22 : block.size == "small" ? 13 : 16))
    }

    static func color(_ s: String) -> Color? {
        guard s.hasPrefix("#") else { return nil }
        let hex = s.dropFirst(), full = hex.count == 3 ? hex.map { "\($0)\($0)" }.joined() : String(hex)
        return full.count == 6 ? UInt32(full, radix: 16).map { Color(hex: $0) } : nil
    }
}
