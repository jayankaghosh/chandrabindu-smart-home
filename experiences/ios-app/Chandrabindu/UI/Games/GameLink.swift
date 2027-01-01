import Foundation

/// "Open in the app" on the page a game's QR code opens: chandrabindu://play?hub=<address>&c=<code>.
enum GameLink {
    /// The game's page, or nil for a link to ignore. Any web page can open such a link, so only a hub at home will do.
    static func page(for link: URL, savedHub: String?) -> URL? {
        guard link.scheme?.lowercased() == "chandrabindu", link.host == "play", ["", "/"].contains(link.path),
              let items = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems,
              let code = items.first(where: { $0.name == "c" })?.value, code.wholeMatch(of: /[0-9]{4}/) != nil,
              let hub = items.first(where: { $0.name == "hub" })?.value.flatMap({ URLComponents(string: $0) }),
              let scheme = hub.scheme?.lowercased(), ["http", "https"].contains(scheme),
              hub.user == nil, hub.password == nil,
              let host = hub.host?.lowercased(), atHome(host) || host == savedHub.flatMap({ URL(string: $0)?.host?.lowercased() })
        else { return nil }
        // Built afresh, so nothing else in the address comes along.
        var page = URLComponents()
        page.scheme = scheme
        page.host = host
        page.port = hub.port
        page.path = "/play"
        page.queryItems = [URLQueryItem(name: "c", value: code)]
        return page.url
    }

    /// Whether the game's web view may go there: the same hub's game page and nothing else.
    static func stays(_ url: URL, on page: URL) -> Bool {
        url.scheme?.lowercased() == page.scheme && url.host?.lowercased() == page.host && url.port == page.port && url.path == "/play"
    }

    private static func atHome(_ host: String) -> Bool {
        #if DEBUG
        if host == "localhost" || host == "127.0.0.1" { return true }
        #endif
        if host.wholeMatch(of: /[a-z0-9-]+(\.[a-z0-9-]+)*\.local/) != nil { return true }
        let parts = host.split(separator: ".", omittingEmptySubsequences: false)
        // Written the plain way only: "010" means 8 to a browser.
        let ip = parts.compactMap { p in UInt8(p).flatMap { String($0) == p ? $0 : nil } }
        guard parts.count == 4, ip.count == 4 else { return false }
        return ip[0] == 10 || (ip[0] == 172 && (16...31).contains(ip[1])) || (ip[0] == 192 && ip[1] == 168)
    }
}
