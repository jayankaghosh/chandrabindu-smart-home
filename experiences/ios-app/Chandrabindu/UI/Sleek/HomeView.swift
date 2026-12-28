import SwiftUI

/// A home section tile (components/sleek/SleekHome.tsx SECTIONS).
struct HomeSection: Identifiable {
    let id: String
    let title: String
    let subtitle: String
    let symbol: String
    let accent: [Color]
    let screen: Screen?

    static let all: [HomeSection] = [
        HomeSection(id: "favourites", title: "Favourites", subtitle: "Your starred switches", symbol: "star.fill", accent: [Tw.amber400, Tw.orange500], screen: .favourites),
        HomeSection(id: "rooms", title: "Rooms", subtitle: "Browse by room", symbol: "square.grid.2x2.fill", accent: [Tw.brand500, Tw.brand400], screen: .rooms),
        HomeSection(id: "tvs", title: "TVs", subtitle: "A remote for every TV", symbol: "tv.fill", accent: [Tw.violet500, Tw.indigo600], screen: .tvs),
        HomeSection(id: "goodnight", title: "Goodnight", subtitle: "A calm walk round the house", symbol: "moon.stars.fill", accent: [Tw.indigo600, Tw.slate700], screen: nil),
        HomeSection(id: "routines", title: "Routines", subtitle: "Run a scene", symbol: "play.fill", accent: [Tw.fuchsia500, Tw.pink500], screen: .routines),
        HomeSection(id: "automations", title: "Automations", subtitle: "If this, then that", symbol: "bolt.fill", accent: [Tw.emerald400, Tw.teal500], screen: .automations),
        HomeSection(id: "shortcuts", title: "Shortcuts", subtitle: "Run on demand or by URL", symbol: "command", accent: [Tw.sky500, Tw.indigo500], screen: .shortcuts),
        HomeSection(id: "switchGroups", title: "Switch Groups", subtitle: "Keep switches in sync", symbol: "link", accent: [Tw.indigo500, Tw.blue500], screen: .switchGroups),
        HomeSection(id: "schedules", title: "Schedules", subtitle: "Turn things on or off later", symbol: "alarm.fill", accent: [Tw.sky400, Tw.blue500], screen: .schedules),
        HomeSection(id: "usage", title: "Usage", subtitle: "Power, cost and switch time", symbol: "chart.bar.fill", accent: [Tw.rose400, Tw.red500], screen: .usage),
        HomeSection(id: "screensaver", title: "Screensaver", subtitle: "Clock & photos when idle", symbol: "display", accent: [Tw.slate500, Tw.slate400], screen: .screensaver),
        // These two show only when the hub has a drive (driveOnly in SleekHome.tsx).
        HomeSection(id: "theatre", title: "Theatre", subtitle: "Films & series", symbol: "movieclapper.fill", accent: [Tw.rose500, Tw.indigo600], screen: nil),
        HomeSection(id: "drive", title: "Drive", subtitle: "Files on the hub", symbol: "externaldrive.fill", accent: [Tw.cyan500, Tw.blue600], screen: .drive),
        HomeSection(id: "share", title: "Nearby Share", subtitle: "Send files to a device", symbol: "dot.radiowaves.left.and.right", accent: [Tw.teal500, Tw.emerald500], screen: .share),
        HomeSection(id: "insights", title: "Insights", subtitle: "Your home at a glance", symbol: "sparkles", accent: [Tw.sky400, Tw.cyan500], screen: .insights),
        // Opens the assistant, where you can type or talk (screen nil: it's a sheet, like Goodnight's overlay).
        HomeSection(id: "assistant", title: "Assistant", subtitle: "Type or talk to your home", symbol: "mic.fill", accent: [Tw.violet500, Tw.purple600], screen: nil),
    ]
}

/// The big icon tile used for home sections and room cards (NavTile.tsx).
struct NavTile: View {
    @Environment(\.sleek) private var s
    let symbol: String
    let title: String
    var subtitle: String?
    var badge: String?
    var accent: [Color] = [Tw.brand500, Tw.brand400]
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) {
                    Image(systemName: symbol)
                        .font(.system(size: 24, weight: .semibold))
                        .foregroundStyle(s.dark ? Tw.slate900 : .white)
                        .frame(width: 56, height: 56)
                        .background(LinearGradient(colors: s.dark ? [.white, .white] : accent, startPoint: .topLeading, endPoint: .bottomTrailing),
                                    in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .shadow(color: (s.dark ? Color.clear : accent[0]).opacity(0.45), radius: 10, y: 5)
                    Spacer()
                    if let badge {
                        Text(badge).font(.caption.weight(.semibold))
                            .foregroundStyle(s.dark ? .white : Tw.brand600)
                            .padding(.horizontal, 10).padding(.vertical, 4)
                            .background(s.dark ? Color.white.opacity(0.1) : Tw.brand500.opacity(0.15), in: Capsule())
                    } else {
                        Image(systemName: "chevron.right").font(.system(size: 18, weight: .semibold)).foregroundStyle(s.dark ? Tw.slate600 : Tw.slate300)
                    }
                }
                Spacer(minLength: 14)
                Text(title).font(.system(size: 18, weight: .semibold)).foregroundStyle(s.title).lineLimit(1).minimumScaleFactor(0.8)
                if let subtitle { Text(subtitle).font(.subheadline).foregroundStyle(s.muted).lineLimit(2) }
            }
            .padding(18)
            .frame(maxWidth: .infinity, minHeight: 140, alignment: .leading)
            .glass(s)
        }
        .buttonStyle(PressableStyle(scale: 0.97))
    }
}

/// Status pill: "N on" and "N offline".
struct StatusStrip: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    @State private var whatsOn = false
    @State private var offlineOpen = false

    var body: some View {
        let onCount = store.onCount(), offline = store.offlineCount
        HStack(spacing: 8) {
            Button { whatsOn = true } label: {
                Label("\(onCount) on", systemImage: "lightbulb.fill")
                    .labelStyle(TintedIconLabel(tint: onCount > 0 ? Tw.amber500 : Tw.slate400))
                    .font(.subheadline.weight(.medium)).foregroundStyle(s.dark ? Tw.slate200 : Tw.slate700)
                    .padding(.horizontal, 14).padding(.vertical, 7).background(s.chipBg, in: Capsule())
            }
            .buttonStyle(PressableStyle(scale: 0.95))
            .accessibilityLabel("\(onCount) on, show what's on")
            if offline > 0 {
                Button { offlineOpen = true } label: {
                    Label("\(offline) offline", systemImage: "wifi.slash")
                        .font(.subheadline.weight(.medium)).foregroundStyle(s.dark ? Tw.amber300 : Color(hex: 0xB45309))
                        .padding(.horizontal, 14).padding(.vertical, 7).background(Tw.amber500.opacity(0.15), in: Capsule())
                }
                .buttonStyle(PressableStyle(scale: 0.95))
                .accessibilityLabel("\(offline) offline, show which")
            }
            Spacer()
        }
        .sheet(isPresented: $whatsOn) { WhatsOnSheet(store: store) }
        .sheet(isPresented: $offlineOpen) { OfflineSheet(store: store) }
    }
}

struct TintedIconLabel: LabelStyle {
    let tint: Color
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 6) { configuration.icon.foregroundStyle(tint); configuration.title }
    }
}

struct HomeView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let nav: NavStack
    let openGoodnight: () -> Void
    let openAssistant: () -> Void
    let openTheatre: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            StatusStrip(store: store)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 160), spacing: 14)], spacing: 14) {
                ForEach(HomeSection.all.filter { !["drive", "theatre"].contains($0.id) || store.driveEnabled == true }) { section in
                    let pending = store.schedules.count
                    NavTile(symbol: section.symbol, title: section.title,
                            subtitle: section.id == "schedules" && pending > 0 ? "\(pending) pending" : section.subtitle, accent: section.accent) {
                        if let screen = section.screen { nav.push(screen) } else {
                            switch section.id {
                            case "assistant": openAssistant()
                            case "theatre": openTheatre()
                            default: openGoodnight()
                            }
                        }
                    }
                }
            }
        }
    }
}
