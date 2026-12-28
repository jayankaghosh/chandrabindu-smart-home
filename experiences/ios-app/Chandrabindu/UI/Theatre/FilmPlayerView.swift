import SwiftUI

extension FilmModel: Identifiable {}

/// The film player with touch controls: tap to show them, double tap a side for ten seconds, hold a side to move at twice the speed, drag the line to jump.
struct FilmPlayerView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Bindable var model: FilmModel
    let store: TheatreStore
    @State private var awake = true
    @State private var poke = 0
    /// Where the line is being dragged to.
    @State private var drag: Int?
    @State private var puff: Puff?
    @State private var episodes = false
    @State private var about = false

    private struct Puff: Equatable { var ms: Int; var at: Date }

    private var asking: Bool { model.upNext != nil || model.still != nil }
    private var controls: Bool { !asking && model.held == nil && (awake || !model.playing || drag != nil || voiceOver) }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            switch model.stage {
            case .gate:
                FilmGate(store: store, path: model.card.entry.path, agreed: model.agreed, leave: leave).id(model.card.id)
            case .resume(let place):
                ResumeAsk(store: store, card: model.card, place: place, open: model.open, leave: leave)
            case .opening:
                if let layer = model.layer { FilmLayer(layer: layer).ignoresSafeArea() }
                opening
            case .showing:
                film
            case .trouble(let t):
                trouble(t)
            }
        }
        .foregroundStyle(.white)
        .tint(Stage.accent)
        .environment(\.colorScheme, .dark)
        .environment(\.sleek, Sleek(dark: true))
        .statusBarHidden()
        .persistentSystemOverlays(controls ? .automatic : .hidden)
        .task(id: phase) {
            guard phase == .active else { return }
            // Asked for while the player is still sliding in, the turn is ignored.
            try? await Task.sleep(for: .seconds(0.6))
            if !Task.isCancelled { Screens.turn(.landscape) }
        }
        .onDisappear { Screens.turn(.portrait) }
        .sheet(isPresented: $episodes) { episodeList }
        .sheet(isPresented: $about) { AboutSheet(store: store, card: model.card) }
        .onChange(of: episodes || about || drag != nil) { _, busy in model.busy = busy }
        .onChange(of: episodes || about) { _, open in if open { model.letGo() } }
    }

    private func leave() {
        model.close()
        dismiss()
    }

    private func touch() {
        model.touched()
        awake = true
        poke += 1
    }

    // MARK: - Before and after

    private var opening: some View {
        VStack(spacing: 10) {
            Text(model.title).font(.system(size: 28, weight: .bold)).multilineTextAlignment(.center)
            if let e = model.card.episode { Text("\(e.long): \(e.label)").foregroundStyle(Stage.soft) }
            ProgressView().controlSize(.large).padding(.top, 8)
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background { TheatreBackdrop(store: store, card: model.card, height: 420).ignoresSafeArea().opacity(0.6) }
        .overlay(alignment: .topLeading) { StageButton(title: "Back", symbol: "chevron.left", action: leave).padding(16) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Opening \(model.title)")
    }

    private func trouble(_ t: FilmTrouble) -> some View {
        ask(t == .lost ? "The hub stopped answering" : "This \(model.word) can't play on this device",
            t == .lost ? "Your place is kept. Try again in a moment."
                : "Its picture or sound may be in a format this device doesn't have. A copy in H.264 with AAC sound plays everywhere.") {
            StageButton(title: "Close", solid: true, action: leave)
        }
        .background(Stage.ink.ignoresSafeArea())
    }

    private func ask(_ title: String, _ message: String, @ViewBuilder buttons: () -> some View) -> some View {
        VStack(spacing: 16) {
            Text(title).font(.system(size: 26, weight: .bold)).accessibilityAddTraits(.isHeader)
            Text(message).foregroundStyle(Stage.soft)
            HStack(spacing: 12) { buttons() }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: 520).padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    // MARK: - The film

    private var film: some View {
        ZStack {
            if let layer = model.layer { FilmLayer(layer: layer).ignoresSafeArea() }
            FilmTouch(tap: {
                guard !asking else { return }
                let hide = controls && model.playing
                touch()
                if hide { awake = false }
            }, doubleTap: { side in
                guard !asking else { return }
                if side < 0.4 { step(-1) } else if side > 0.6 { step(1) } else { toggle() }
            }, hold: { side in
                if let side { model.hold(side < 0.5 ? .back : .forward) } else { model.letGo() }
            })
            .ignoresSafeArea()
            .accessibilityHidden(true)
            if model.waiting, !model.ended, model.held != .back { ProgressView().controlSize(.large).allowsHitTesting(false).accessibilityLabel("Loading") }
            if let way = model.held { hint("2x", back: way == .back) }
            else if let puff { hint("\(puff.ms < 0 ? "−" : "+")\(abs(puff.ms) / 1000) s", back: puff.ms < 0) }
            overlay
                // Kept while hidden, so that an open menu isn't torn down.
                .opacity(controls ? 1 : 0).allowsHitTesting(controls).accessibilityHidden(!controls)
                .animation(.easeOut(duration: 0.2), value: controls)
            if let cue = model.cue, model.still == nil, model.upNext == nil || !model.ended {
                Text(cue).font(.system(size: model.size.points, weight: .semibold)).multilineTextAlignment(.center)
                    .padding(.horizontal, 10).padding(.vertical, 4)
                    .background(.black.opacity(0.55), in: RoundedRectangle(cornerRadius: 6))
                    .frame(maxWidth: 640)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
                    .padding(.horizontal, 24).padding(.bottom, controls ? 118 : model.upNext != nil ? 136 : 20)
                    .allowsHitTesting(false)
            }
            if let n = model.upNext { upNext(n) }
            if model.still != nil {
                ask("Still watching \(model.card.series?.title ?? "films")?", "\(FilmModel.unwatchedMost) \(model.word)s have played with nobody touching anything.") {
                    StageButton(title: "Keep watching", solid: true, action: model.keepWatching)
                    StageButton(title: "Stop here", action: leave)
                }
                .background(.black.opacity(0.85))
            }
        }
        .task(id: "\(poke) \(model.playing)") {
            try? await Task.sleep(for: .seconds(4))
            if !Task.isCancelled, model.playing { awake = false }
        }
        .task(id: puff) {
            try? await Task.sleep(for: .seconds(0.8))
            if !Task.isCancelled { puff = nil }
        }
    }

    private func toggle() {
        model.playing ? model.pause() : model.play()
        touch()
    }

    private func step(_ dir: Int) {
        model.touched()
        if awake { poke += 1 }
        model.step(dir * 10_000)
        // Taps in a row add up.
        let run = puff.map { $0.ms.signum() == dir && -$0.at.timeIntervalSinceNow < 0.9 ? $0.ms : 0 } ?? 0
        puff = Puff(ms: run + dir * 10_000, at: Date())
    }

    private func hint(_ text: String, back: Bool) -> some View {
        Label(text, systemImage: back ? "backward.fill" : "forward.fill")
            .font(.system(size: 20, weight: .bold)).padding(.horizontal, 20).padding(.vertical, 14)
            .background(.black.opacity(0.6), in: Capsule())
            .frame(maxWidth: .infinity, alignment: back ? .leading : .trailing).padding(.horizontal, 60)
            .allowsHitTesting(false)
    }

    private var overlay: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                round("chevron.left", "Close the player", action: leave)
                VStack(alignment: .leading, spacing: 2) {
                    Text(model.title).font(.system(size: 17, weight: .bold))
                    if let e = model.card.episode { Text("\(e.code)  ·  \(e.label)").font(.system(size: 13)).foregroundStyle(Stage.soft) }
                    if let note = model.note { Text(note).font(.system(size: 13)).foregroundStyle(Tw.amber300) }
                }
                .lineLimit(1).frame(minHeight: 44)
                Spacer()
                if model.dur > 0 {
                    Text("Ends at \(Date(timeIntervalSinceNow: Double(model.dur - model.pos) / 1000 / Double(model.speed)).formatted(date: .omitted, time: .shortened))")
                        .font(.system(size: 13)).foregroundStyle(Stage.soft).frame(height: 44)
                }
            }
            Spacer()
            HStack(spacing: 44) {
                round("gobackward.10", "Back 10 seconds", big: true) { step(-1) }
                round(model.playing ? "pause.fill" : "play.fill", model.playing ? "Pause" : "Play", big: true, action: toggle)
                round("goforward.10", "Forward 10 seconds", big: true) { step(1) }
            }
            Spacer()
            foot
        }
        .padding(.horizontal, 20).padding(.vertical, 14)
        .background {
            LinearGradient(colors: [.black.opacity(0.7), .black.opacity(0.25), .black.opacity(0.8)], startPoint: .top, endPoint: .bottom).ignoresSafeArea().allowsHitTesting(false)
        }
    }

    private func round(_ symbol: String, _ label: String, big: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.system(size: big ? 30 : 18, weight: .semibold)).frame(width: big ? 64 : 44, height: big ? 64 : 44).contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle(scale: 0.9))
        .accessibilityLabel(label)
    }

    private var foot: some View {
        let at = drag ?? model.pos
        return VStack(spacing: 6) {
            HStack {
                Text(DriveTime.clock(at)).fontWeight(.bold)
                if model.speed != 1 { Text("·  \(model.speed.formatted())x speed") }
                Spacer()
                if model.dur > 0 { Text("-\(DriveTime.clock(model.dur - at))") }
            }
            .font(.system(size: 13).monospacedDigit()).accessibilityHidden(true)
            FilmLine(pos: at, dur: model.dur, drag: $drag, shot: { FilmShot(store: store, path: model.card.entry.path, ms: $0) }) {
                model.seek(to: $0)
                touch()
            }
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 10) { buttons }
                ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 10) { buttons } }
            }
            .padding(.top, 2)
        }
    }

    @ViewBuilder private var buttons: some View {
        Menu {
            Picker("Subtitles", selection: Binding(get: { model.chosen?.id }, set: { id in model.pickSubtitle(model.subs.first { $0.id == id }); touch() })) {
                Text(model.subs.isEmpty ? "This film has no subtitles. Put a .srt file in its folder." : "Off").tag(String?.none)
                ForEach(model.subs) { Text($0.label).tag(String?.some($0.id)) }
            }
            .pickerStyle(.inline)
            if !model.subs.isEmpty {
                Picker("Subtitle size", selection: $model.size) { ForEach(FilmModel.CueSize.allCases, id: \.self) { Text($0.rawValue.capitalized).tag($0) } }.pickerStyle(.menu)
            }
        } label: { pill("Subtitles", "captions.bubble") }
        if model.sounds.count > 1 {
            Menu {
                Picker("Sound", selection: Binding(get: { model.sound ?? 0 }, set: { model.pickSound($0); touch() })) {
                    ForEach(Array(model.sounds.enumerated()), id: \.offset) { Text($1).tag($0) }
                }
            } label: { pill("Sound", "waveform") }
        }
        Button { about = true } label: { pill("About", "info.circle") }
        Menu {
            Picker("Speed", selection: Binding(get: { model.speed }, set: { model.pickSpeed($0); touch() })) {
                ForEach(FilmModel.speeds, id: \.self) { Text($0 == 1 ? "Normal" : "\($0.formatted())x").tag($0) }
            }
        } label: { pill("Speed", "gauge.with.needle") }
        if model.card.series != nil { Button { episodes = true } label: { pill("Episodes", "list.bullet") } }
        if model.card.series != nil, let n = model.next { Button { model.touched(); model.turn(to: n) } label: { pill("Next episode", "forward.end.fill") } }
    }

    private func pill(_ title: String, _ symbol: String) -> some View {
        Label(title, systemImage: symbol).font(.system(size: 14, weight: .medium)).lineLimit(1).fixedSize()
            .padding(.horizontal, 14).frame(minHeight: 44).background(.white.opacity(0.14), in: Capsule())
    }

    // MARK: - What comes next

    private func upNext(_ n: DriveCard) -> some View {
        HStack(spacing: 14) {
            Button { model.touched(); model.turn(to: n) } label: {
                HStack(spacing: 14) {
                    Stage.tile(n.title).overlay { CardPicture(store: store, card: n, shape: .lying, points: 160) }
                        .frame(width: 128, height: 72).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    VStack(alignment: .leading, spacing: 3) {
                        Text("\(n.episode == nil ? "Up next" : "Next episode") in \(model.countdown)").font(.system(size: 13)).foregroundStyle(Stage.soft)
                        Text(n.episode?.label ?? n.title).font(.system(size: 17, weight: .bold)).lineLimit(1)
                        Text("Press to play now").font(.system(size: 13)).foregroundStyle(Stage.soft)
                    }
                }
            }
            StageButton(title: "Stay") { model.touched(); model.stay(); awake = true }
        }
        .padding(14)
        .background(Color(hex: 0x12121A, alpha: 0.95), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
        .padding(20)
    }

    private var episodeList: some View {
        NavigationStack {
            ScrollViewReader { scroll in
                List {
                    ForEach(model.card.series?.seasons ?? [], id: \.self) { n in
                        Section(Series.seasonLabel(n)) {
                            ForEach(model.card.series!.episodes.filter { $0.season == n }) { ep in
                                Button {
                                    episodes = false
                                    model.touched()
                                    if ep.id != model.card.entry.path { model.turn(to: DriveCard(model.card.series!, ep)) }
                                } label: {
                                    HStack {
                                        Text("\(ep.number). \(ep.label)")
                                        Spacer()
                                        if ep.id == model.card.entry.path { Image(systemName: "speaker.wave.2.fill").foregroundStyle(Stage.accent).accessibilityLabel("Playing now") }
                                    }
                                }
                                .id(ep.id)
                            }
                        }
                    }
                }
                .onAppear { scroll.scrollTo(model.card.entry.path, anchor: .center) }
            }
            .navigationTitle(model.title).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { episodes = false } } }
        }
        .foregroundStyle(.white)
        .preferredColorScheme(.dark)
    }
}

/// Turns an iPhone's screen; an iPad stays as it is held.
@MainActor
enum Screens {
    static func turn(_ way: UIInterfaceOrientationMask) {
        guard UIDevice.current.userInterfaceIdiom == .phone, let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return }
        scene.requestGeometryUpdate(.iOS(interfaceOrientations: way)) { _ in }
    }
}

/// Taps and holds on the picture; `side` is how far across it, 0 to 1. UIKit's own, because a hold there says where it began,
/// when it is cut short, and never counts as a tap.
private struct FilmTouch: UIViewRepresentable {
    let tap: () -> Void
    let doubleTap: (_ side: Double) -> Void
    /// nil when it ends.
    let hold: (_ side: Double?) -> Void

    @MainActor final class Coordinator: NSObject {
        var now: FilmTouch
        init(_ t: FilmTouch) { now = t }

        private func side(_ g: UIGestureRecognizer) -> Double { g.view.map { $0.bounds.width > 0 ? g.location(in: $0).x / $0.bounds.width : 0.5 } ?? 0.5 }
        @objc func tapped() { now.tap() }
        @objc func tappedTwice(_ g: UIGestureRecognizer) { now.doubleTap(side(g)) }
        @objc func pressed(_ g: UIGestureRecognizer) {
            switch g.state {
            case .began: now.hold(side(g))
            case .ended, .cancelled, .failed: now.hold(nil)
            default: break
            }
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> UIView {
        let v = UIView(), c = context.coordinator
        let one = UITapGestureRecognizer(target: c, action: #selector(Coordinator.tapped))
        let two = UITapGestureRecognizer(target: c, action: #selector(Coordinator.tappedTwice))
        two.numberOfTapsRequired = 2
        one.require(toFail: two)
        let long = UILongPressGestureRecognizer(target: c, action: #selector(Coordinator.pressed))
        long.minimumPressDuration = 0.4
        [one, two, long].forEach(v.addGestureRecognizer)
        return v
    }

    func updateUIView(_ v: UIView, context: Context) { context.coordinator.now = self }
}

/// The engine's own picture.
private struct FilmLayer: UIViewRepresentable {
    let layer: CALayer

    final class Holder: UIView {
        var film: CALayer? {
            didSet {
                guard film !== oldValue else { return }
                oldValue?.removeFromSuperlayer()
                if let film { layer.addSublayer(film) }
            }
        }
        override func layoutSubviews() {
            super.layoutSubviews()
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            film?.frame = bounds
            CATransaction.commit()
        }
    }

    func makeUIView(context: Context) -> Holder { let v = Holder(); v.film = layer; return v }
    func updateUIView(_ v: Holder, context: Context) { v.film = layer; v.setNeedsLayout() }
}

/// The line along the bottom. Dragging shows the picture there; letting go jumps.
private struct FilmLine<Shot: View>: View {
    let pos: Int
    let dur: Int
    @Binding var drag: Int?
    let shot: (Int) -> Shot
    let jump: (Int) -> Void

    var body: some View {
        GeometryReader { g in
            let w = g.size.width, x = dur > 0 ? w * min(Double(pos) / Double(dur), 1) : 0
            ZStack(alignment: .leading) {
                Capsule().fill(.white.opacity(0.3)).frame(height: 5)
                Capsule().fill(Stage.accent).frame(width: x, height: 5)
                Circle().fill(.white).frame(width: drag == nil ? 14 : 20).offset(x: x - (drag == nil ? 7 : 10))
            }
            .frame(maxHeight: .infinity)
            .overlay(alignment: .topLeading) {
                if let drag {
                    VStack(spacing: 4) {
                        shot(drag)
                        Text(DriveTime.clock(drag)).font(.system(size: 13, weight: .bold).monospacedDigit())
                    }
                    .frame(width: 160).offset(x: min(max(x - 80, 0), w - 160), y: -118).allowsHitTesting(false)
                }
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { v in if dur > 0, w > 0 { drag = Int(min(max(v.location.x / w, 0), 1) * Double(dur)) } }
                .onEnded { _ in if let d = drag { jump(d) }; drag = nil })
        }
        .frame(height: 32)
        .accessibilityElement()
        .accessibilityLabel("Place in the film")
        .accessibilityValue(DriveTime.clock(pos))
        .accessibilityAdjustableAction { way in jump(DriveTime.seek(pos, dur, by: way == .increment ? 30_000 : -30_000)) }
    }
}

/// The film's picture near where the line is dragged to, in steps of five seconds. One is asked for at a time, so the hub
/// makes only as many as can be seen.
private struct FilmShot: View {
    let store: TheatreStore
    let path: String
    let ms: Int
    @State private var image: UIImage?
    @State private var loading = false
    @State private var shown: Int?

    private var want: Int { ms / 5000 * 5 }

    var body: some View {
        Color.black.overlay { if let image { Image(uiImage: image).resizable().scaledToFill() } }
            .frame(width: 160, height: 90).clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .onAppear(perform: load)
            .onChange(of: want) { load() }
    }

    private func load() {
        guard !loading, shown != want else { return }
        loading = true
        let sec = want
        Task {
            let url = store.home.drive?.frameURL(path, second: sec)
            if let found = await TheatrePictures.first(of: [url].compactMap { $0 }, maxPixels: 480, from: store.home.drive)?.0 { image = found }
            shown = sec
            loading = false
            load()
        }
    }
}

/// The film's own picture where it was left, with where that is and the way on.
private struct ResumeAsk: View {
    let store: TheatreStore
    let card: DriveCard
    let place: Place
    let open: (Int) -> Void
    let leave: () -> Void
    @State private var frame: UIImage?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text("You stopped here").font(.system(size: 13)).foregroundStyle(Stage.soft)
                Text(card.title).font(.system(size: 24, weight: .bold)).accessibilityAddTraits(.isHeader)
                if let e = card.episode { Text("\(e.long): \(e.label)").font(.system(size: 15)).foregroundStyle(Stage.soft) }
                ProgressLine(part: place.part)
                HStack { Text(DriveTime.clock(place.pos)).fontWeight(.bold); Spacer(); Text(place.left).foregroundStyle(Stage.soft) }.font(.system(size: 14))
                StageButton(title: "Resume from \(DriveTime.clock(place.pos))", symbol: "play.fill", solid: true) { open(place.pos) }
                StageButton(title: "Start over", symbol: "arrow.counterclockwise") { open(0) }
            }
            .padding(20).frame(maxWidth: 360)
            .background(Color(hex: 0x0B0B0F, alpha: 0.85), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity)
            .containerRelativeFrame(.vertical, alignment: .center) { h, _ in h }
        }
        .background {
            // Behind the page, so that a tall picture never pushes Back off a screen on its side.
            TheatreBackdrop(store: store, card: card, height: 500).frame(maxHeight: .infinity, alignment: .top).ignoresSafeArea()
            Color.clear.overlay { if let frame { Image(uiImage: frame).resizable().scaledToFill() } }.clipped().ignoresSafeArea()
            Color.black.opacity(0.45).ignoresSafeArea()
        }
        .overlay(alignment: .topLeading) { StageButton(title: "Back", symbol: "chevron.left", action: leave).padding(16) }
        .task {
            let url = store.home.drive?.frameURL(card.entry.path, second: place.pos / 1000, whole: true)
            let found = await TheatrePictures.first(of: [url].compactMap { $0 }, maxPixels: 1600, from: store.home.drive)?.0
            withAnimation { frame = found }
        }
    }
}
