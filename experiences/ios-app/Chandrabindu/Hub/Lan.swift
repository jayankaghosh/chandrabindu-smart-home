import Foundation

/// Home Drive only answers on the home Wi-Fi, so the app talks to the hub's LAN address for it.
enum Lan {
    /// The LAN address to use: the one the hub advertised, and only if it answered as our hub.
    /// Normalized once here, so everything downstream just uses the URL.
    static func pick(lanUrl: String?, probeOk: Bool) -> URL? {
        guard probeOk, let raw = lanUrl, !raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }
        return URL(string: HubClient.normalize(raw))
    }

    /// Does `lanUrl` answer /api/metadata with our hub's id? Sends no token and no cookies
    /// (give it the probe configuration), so a stranger at that address learns nothing.
    /// An unknown `hubId` never matches.
    static func probe(lanUrl: String?, hubId: String?, configuration: URLSessionConfiguration = .ephemeral) async -> Bool {
        guard let hubId, let lanUrl, let base = pick(lanUrl: lanUrl, probeOk: true),
              let url = URL(string: base.absoluteString + "/api/metadata") else { return false }
        let c = configuration.copy() as! URLSessionConfiguration
        c.httpCookieStorage = nil
        c.httpShouldSetCookies = false
        c.timeoutIntervalForRequest = 2
        c.timeoutIntervalForResource = 2
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        let session = URLSession(configuration: c)
        defer { session.finishTasksAndInvalidate() }
        var req = URLRequest(url: url, timeoutInterval: 2)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        guard let (data, response) = try? await session.data(for: req),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let meta = try? JSONDecoder().decode(Metadata.self, from: data) else { return false }
        return meta.name == HubClient.expectedName && meta.hubId == hubId
    }
}
