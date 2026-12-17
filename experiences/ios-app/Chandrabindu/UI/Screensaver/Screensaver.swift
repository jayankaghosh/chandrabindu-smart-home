import SwiftUI
import UIKit

struct ScreensaverConfig: Decodable, Equatable {
    var idleSec: Int
    var imageSec: Int?
    var images: [String]
}

/// Idle tracking for the screensaver (SleekScreensaver.tsx). Enabled per device; the delay
/// and photos are the hub's. Any touch anywhere resets the timer.
@MainActor
@Observable
final class ScreensaverController {
    static let key = "sleek-screensaver-on"
    let home: HomeStore
    var enabled: Bool {
        didSet { UserDefaults.standard.set(enabled, forKey: Self.key); apply() }
    }
    private(set) var config = ScreensaverConfig(idleSec: 120, imageSec: 12, images: [])
    private(set) var active = false
    private var lastTouch = Date()
    private var ticker: Task<Void, Never>?
    var foreground = true { didSet { apply() } }

    init(home: HomeStore) {
        self.home = home
        enabled = UserDefaults.standard.bool(forKey: Self.key)
        apply()
    }

    func load() async {
        if let c: ScreensaverConfig = await home.load("/api/screensaver") { config = c }
    }

    func touched() {
        lastTouch = Date()
        if active { withAnimation(.easeOut(duration: 0.5)) { active = false } }
    }

    private func apply() {
        UIApplication.shared.isIdleTimerDisabled = enabled && foreground
        ticker?.cancel(); ticker = nil
        guard enabled, foreground else { active = false; return }
        lastTouch = Date()
        ticker = Task { [weak self] in
            await self?.load()
            var sinceLoad = 0
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1))
                guard let self else { return }
                sinceLoad += 1
                if sinceLoad >= 300 { sinceLoad = 0; await self.load() }   // pick up new photos
                if !self.active, Date().timeIntervalSince(self.lastTouch) >= Double(max(10, self.config.idleSec)) {
                    withAnimation(.easeIn(duration: 0.8)) { self.active = true }
                }
            }
        }
    }
}

/// Sees every touch in the window without taking it from the views underneath.
private final class TouchSpy: UIGestureRecognizer {
    var onTouch: () -> Void = {}
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        onTouch()
        state = .failed
    }
}

/// Installs the touch spy on the window this view lands in.
struct WindowTouchReporter: UIViewRepresentable {
    let onTouch: () -> Void
    func makeUIView(context: Context) -> UIView {
        let v = Probe(); v.onTouch = onTouch; v.isUserInteractionEnabled = false; return v
    }
    func updateUIView(_ uiView: UIView, context: Context) { (uiView as? Probe)?.onTouch = onTouch }

    final class Probe: UIView {
        var onTouch: () -> Void = {}
        private var spy: TouchSpy?
        override func didMoveToWindow() {
            super.didMoveToWindow()
            spy.map { $0.view?.removeGestureRecognizer($0) }
            guard let window else { return }
            let s = TouchSpy(target: nil, action: nil)
            s.cancelsTouchesInView = false; s.delaysTouchesBegan = false; s.delaysTouchesEnded = false
            s.onTouch = { [weak self] in self?.onTouch() }
            window.addGestureRecognizer(s)
            spy = s
        }
    }
}

/// Full-screen clock over cross-fading photos; any touch dismisses it.
struct ScreensaverOverlay: View {
    let controller: ScreensaverController
    @State private var index = 0
    @State private var cache: [String: UIImage] = [:]

    private var images: [String] { controller.config.images }

    var body: some View {
        ZStack {
            Color.black
            // Clear base + overlay keeps a fill-scaled photo from widening the layout.
            Color.clear.overlay {
                if let id = images.isEmpty ? nil : images[index % images.count], let img = cache[id] {
                    Image(uiImage: img).resizable().scaledToFill().id(id).transition(.opacity)
                }
            }
            .clipped()
            LinearGradient(colors: [.black.opacity(0.7), .clear], startPoint: .bottomTrailing, endPoint: .center)
            TimelineView(.periodic(from: .now, by: 1)) { ctx in
                VStack(alignment: .trailing, spacing: 6) {
                    Text(ctx.date.formatted(date: .omitted, time: .shortened))
                        .font(.system(size: 72, weight: .bold)).monospacedDigit()
                    Text(ctx.date.formatted(.dateTime.weekday(.wide).month(.wide).day()))
                        .font(.title3.weight(.medium)).foregroundStyle(.white.opacity(0.8))
                    let home = controller.home
                    Text("\(Self.count(home.rooms.count, "room")) · \(Self.count(home.rooms.reduce(0) { $0 + $1.devices.count }, "device")) · \(home.onCount()) on")
                        .font(.subheadline.weight(.medium)).padding(.horizontal, 14).padding(.vertical, 8)
                        .background(.black.opacity(0.35), in: Capsule()).padding(.top, 10)
                }
                .foregroundStyle(.white).shadow(radius: 8)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                .padding(32)
            }
        }
        .ignoresSafeArea()
        .statusBarHidden()
        .contentShape(Rectangle())
        .onTapGesture { controller.touched() }
        .task(id: images) { await cycle() }
    }

    static func count(_ n: Int, _ noun: String) -> String { "\(n) \(noun)\(n == 1 ? "" : "s")" }

    private func cycle() async {
        guard !images.isEmpty else { return }
        while !Task.isCancelled {
            let id = images[index % images.count]
            if cache[id] == nil, let client = controller.home.client,
               let (data, _) = try? await client.download("/api/screensaver/images/\(id)"), let img = UIImage(data: data) {
                cache[id] = img
            }
            try? await Task.sleep(for: .seconds(max(2, controller.config.imageSec ?? 12)))
            guard images.count > 1 else { continue }
            withAnimation(.easeInOut(duration: 1.2)) { index = (index + 1) % images.count }
        }
    }
}
