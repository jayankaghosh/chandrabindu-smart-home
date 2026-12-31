import SwiftUI
import WebKit

/// A game night's page over the whole app. A window of its own, so it also comes up over open sheets, and with nobody signed in.
@MainActor
enum GameWindow {
    private static var window: UIWindow?

    static func open(_ page: URL) {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        guard let scene = scenes.first(where: { $0.activationState != .background }) ?? scenes.first else { return }
        // A keyboard left open underneath would stay on top.
        scene.keyWindow?.endEditing(true)
        close()
        let w = UIWindow(windowScene: scene)
        w.windowLevel = .normal + 1
        w.rootViewController = UIHostingController(rootView: GameView(page: page, onClose: close))
        w.makeKeyAndVisible()
        window = w
        KeepAwake.set(.game, true)
    }

    static func close() {
        window?.isHidden = true
        window = nil
        KeepAwake.set(.game, false)
    }
}

private struct GameView: View {
    let page: URL
    let onClose: () -> Void
    @State private var failed = false
    @State private var turn = 0

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button(action: onClose) {
                    Label("Close", systemImage: "xmark").font(.subheadline.weight(.semibold)).padding(.horizontal, 16).frame(minHeight: 44)
                }
                Spacer()
            }
            if failed {
                ContentUnavailableView {
                    Label("Can't reach the game", systemImage: "wifi.exclamationmark")
                } description: {
                    Text("Is this device on the home Wi-Fi? If iOS asked about devices on your network, choose Allow.")
                } actions: {
                    Button("Try again") { failed = false; turn += 1 }.buttonStyle(.borderedProminent)
                }
            } else {
                GamePage(page: page, onFail: { failed = true }).id(turn).ignoresSafeArea(.container, edges: [.horizontal, .bottom])
            }
        }
        .foregroundStyle(.white)
        .background(Color(red: 0.024, green: 0.184, blue: 0.196).ignoresSafeArea())
        .preferredColorScheme(.dark)
    }
}

private struct GamePage: UIViewRepresentable {
    let page: URL
    let onFail: () -> Void

    /// Storage of its own: it remembers the guest between games, and nothing of the app's sign-in is in it.
    private static let store = WKWebsiteDataStore(forIdentifier: UUID(uuidString: "6C1D0F0E-52B7-4E0B-9C3A-7A5E0C1B9D24")!)

    func makeCoordinator() -> Coordinator { Coordinator(page: page, onFail: onFail) }

    func makeUIView(context: Context) -> WKWebView {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = Self.store
        c.applicationNameForUserAgent = "ChandrabinduApp"
        c.allowsInlineMediaPlayback = true
        let v = WKWebView(frame: .zero, configuration: c)
        v.navigationDelegate = context.coordinator
        v.isOpaque = false // no white flash before the page is there
        v.load(URLRequest(url: page, timeoutInterval: 15))
        return v
    }

    func updateUIView(_ view: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate {
        let page: URL
        let onFail: () -> Void
        init(page: URL, onFail: @escaping () -> Void) { self.page = page; self.onFail = onFail }

        func webView(_ view: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url, !GameLink.stays(url, on: page) else { return decisionHandler(.allow) }
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated, ["http", "https"].contains(url.scheme?.lowercased()) { UIApplication.shared.open(url) }
        }

        func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            // A page that was refused or replaced by a newer load is no failure.
            if (error as NSError).domain == NSURLErrorDomain, (error as NSError).code != NSURLErrorCancelled { onFail() }
        }

        // iOS drops a page left in the background when it runs short of memory.
        func webViewWebContentProcessDidTerminate(_ view: WKWebView) { view.load(URLRequest(url: page)) }
    }
}
