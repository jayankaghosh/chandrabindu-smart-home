import SwiftUI
import UIKit

/// The hub's own photo (`/background/sleek.jpg`, else `/background.jpg`), blurred
/// under a frost veil like the web's body::before/::after. Cached on disk per
/// hub address so it shows at once, and while the hub is away.
enum HubImages {
    private static func file(_ base: String, _ name: String) -> URL {
        let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("hub-images")
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let key = Data(base.utf8).base64EncodedString().replacingOccurrences(of: "/", with: "_")
        return dir.appendingPathComponent("\(key)-\(name)")
    }

    static func cached(_ base: String, _ name: String) -> UIImage? {
        UIImage(contentsOfFile: file(base, name).path)
    }

    /// Download the first path that serves an image and cache it.
    static func refresh(_ base: String, _ name: String, paths: [String]) async -> UIImage? {
        for path in paths {
            guard let url = URL(string: base + path),
                  let (data, response) = try? await URLSession.shared.data(for: URLRequest(url: url, timeoutInterval: 8)),
                  let http = response as? HTTPURLResponse, http.statusCode == 200,
                  (http.value(forHTTPHeaderField: "Content-Type") ?? "").hasPrefix("image/"),
                  let image = UIImage(data: data) else { continue }
            try? data.write(to: file(base, name), options: .atomic)
            return image
        }
        return nil
    }
}

private struct HubAddressKey: EnvironmentKey { static let defaultValue: String? = nil }
extension EnvironmentValues {
    /// The current hub address, for screens that load the hub's images.
    var hubAddress: String? {
        get { self[HubAddressKey.self] }
        set { self[HubAddressKey.self] = newValue }
    }
}

struct SleekBackground: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.hubAddress) private var envAddress
    var address: String?
    private var resolved: String? { address ?? envAddress }
    @State private var photo: UIImage?

    var body: some View {
        ZStack {
            LinearGradient(colors: [Tw.brand500.opacity(0.35), Tw.sky400.opacity(0.3)], startPoint: .topLeading, endPoint: .bottomTrailing)
            if let photo {
                // In an overlay so the photo's own size never widens the layout.
                Color.clear.overlay {
                    Image(uiImage: photo).resizable().scaledToFill()
                        .blur(radius: 22).saturation(1.15).scaleEffect(1.12)
                }
                .clipped()
                LinearGradient(colors: [Tw.brand500.opacity(0.25), Tw.sky400.opacity(0.2)], startPoint: .topLeading, endPoint: .bottomTrailing)
            }
            LinearGradient(colors: scheme == .dark
                           ? [Color(hex: 0x080A10, alpha: 0.62), Color(hex: 0x080A10, alpha: 0.74)]
                           : [.white.opacity(0.42), .white.opacity(0.30)],
                           startPoint: .top, endPoint: .bottom)
        }
        .clipped()
        .ignoresSafeArea()
        .task(id: resolved) {
            guard let address = resolved else { return }
            if let cached = HubImages.cached(address, "background") { photo = cached }
            if let fresh = await HubImages.refresh(address, "background", paths: ["/background/sleek.jpg", "/background.jpg"]) {
                photo = fresh
            }
        }
    }
}
