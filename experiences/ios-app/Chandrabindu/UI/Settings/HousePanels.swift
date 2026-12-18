import SwiftUI
import CoreLocation

/// GatewayControl.tsx.
struct GatewayView: View {
    let store: HomeStore
    private struct Health: Decodable { var configured: Bool; var reachable: Bool; var total: Int?; var connected: Int? }
    private struct Reinit: Decodable { var total: Int? }
    @State private var health: Health?
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                Label(status, systemImage: health.map { $0.reachable && $0.connected == $0.total ? "checkmark.circle.fill" : "exclamationmark.triangle.fill" } ?? "hourglass")
                    .foregroundStyle(health.map { $0.reachable && $0.connected == $0.total ? Color.green : .orange } ?? .secondary)
                BusyButton(title: "Re-initialize connections", busy: busy, action: reinit).disabled(health?.configured != true)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            } footer: {
                Text("The gateway holds one live connection per device. Re-initialize after a cloud sync, a LAN scan, or an IP or key change. Automations reload on their own.")
            }
        }
        .task { await check() }
        .refreshable { await check() }
    }

    private var status: String {
        guard let h = health else { return "Checking…" }
        if !h.configured { return "Not configured (GATEWAY_URL is not set), running in direct mode." }
        if !h.reachable { return "Gateway not reachable. Is the device-gateway process running?" }
        return "\(h.connected ?? 0)/\(h.total ?? 0) device connections active."
    }

    private func check() async { health = await store.load("/api/gateway") }

    private func reinit() {
        guard let client = store.client else { return }
        busy = true
        Task {
            do {
                let r: Reinit = try await client.call("/api/gateway/reinit", timeout: 30)
                result = ("Rebuilding connections for \(r.total ?? 0) device(s), reconnecting…", true)
                try? await Task.sleep(for: .seconds(5))
                await check()
            } catch { result = (error.localizedDescription, false); store.handleTransport(error) }
            busy = false
        }
    }
}

/// Settings.tsx "Protected controls": the gateway turns protected controls back on.
struct ProtectedView: View {
    let store: HomeStore
    private struct Auto: Decodable { var enabled: Bool }
    @State private var enabled: Bool?

    var body: some View {
        Form {
            Section {
                Toggle(isOn: Binding(get: { enabled ?? false }, set: { set($0) })) {
                    VStack(alignment: .leading) {
                        Text("Auto turn back on")
                        Text(enabled == nil ? "…" : enabled! ? "On · protected controls are kept on automatically" : "Off · you'll only be warned when one is off")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
                .disabled(enabled == nil)
            } footer: {
                Text("Protected controls (a modem, say) should stay on. When this is on, the gateway turns one back on the moment it's switched off, and logs it. Needs the gateway running. Mark controls as protected from a device's edit sheet.")
            }
            let names = store.rooms.flatMap { r in r.devices.flatMap { d in d.functions.filter { $0.protected == true }.map { "\(r.name) · \(d.name) · \($0.name)" } } }
            if !names.isEmpty {
                Section("Protected now") { ForEach(names, id: \.self) { Text($0) } }
            }
        }
        .task { enabled = (await store.load("/api/protected/auto-restore") as Auto?)?.enabled }
    }

    private func set(_ on: Bool) {
        let before = enabled
        enabled = on
        Task { if await store.write("/api/protected/auto-restore", method: "PUT", body: ["enabled": on]) != nil { enabled = before } }
    }
}

/// Settings.tsx "Home name".
struct HouseNameView: View {
    let store: HomeStore
    @State private var name = ""
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                TextField("e.g. Sharma Residence", text: $name)
            } footer: { Text("Shown in the header beside the logo.") }
            Section {
                BusyButton(title: "Save", busy: busy) {
                    busy = true
                    Task { result = await store.write("/api/house", method: "PUT", body: ["name": name]).outcome("Saved."); busy = false }
                }
                .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
        .onAppear { if name.isEmpty { name = store.houseName } }
    }
}

/// Settings.tsx "Location", plus "Use my location" (CoreLocation, asked once).
struct LocationView: View {
    let store: HomeStore
    private struct Loc: Decodable { struct P: Decodable { var lat: Double; var lng: Double }; var location: P? }
    @State private var lat = ""
    @State private var lng = ""
    @State private var busy = false
    @State private var locating = false
    @State private var result: Outcome?
    @State private var finder = LocationFinder()

    var body: some View {
        Form {
            Section {
                TextField("Latitude", text: $lat).keyboardType(.numbersAndPunctuation)
                TextField("Longitude", text: $lng).keyboardType(.numbersAndPunctuation)
                Button(locating ? "Finding you…" : "Use my location", systemImage: "location.fill") { locate() }.disabled(locating)
            } footer: { Text("Used for sunrise and sunset triggers. Leave both blank to clear.") }
            Section {
                BusyButton(title: "Save", busy: busy, action: save)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
        .task {
            if let p = (await store.load("/api/location") as Loc?)?.location { lat = String(p.lat); lng = String(p.lng) }
        }
    }

    private func locate() {
        locating = true
        Task {
            if let c = await finder.find() {
                lat = String(format: "%.5f", c.latitude); lng = String(format: "%.5f", c.longitude)
            } else { result = ("Couldn't get your location. Check Location Services for this app.", false) }
            locating = false
        }
    }

    private func save() {
        guard let body = SettingsLogic.locationBody(lat: lat, lng: lng) else {
            result = ("Valid lat (-90..90) and lng (-180..180) required", false); return
        }
        busy = true
        Task {
            result = await store.write("/api/location", method: "PUT", body: body).outcome(body["clear"] != nil ? "Cleared." : "Saved.")
            busy = false
        }
    }
}

/// One-shot "where am I" with the permission prompt.
@MainActor final class LocationFinder: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var waiter: CheckedContinuation<CLLocationCoordinate2D?, Never>?

    func find() async -> CLLocationCoordinate2D? {
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyKilometer
        return await withCheckedContinuation { c in
            waiter = c
            if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() } else { manager.requestLocation() }
        }
    }

    private func finish(_ c: CLLocationCoordinate2D?) { waiter?.resume(returning: c); waiter = nil }

    nonisolated func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        Task { @MainActor in
            guard waiter != nil else { return }
            switch m.authorizationStatus {
            case .authorizedWhenInUse, .authorizedAlways: m.requestLocation()
            case .denied, .restricted: finish(nil)
            default: break
            }
        }
    }
    nonisolated func locationManager(_ m: CLLocationManager, didUpdateLocations l: [CLLocation]) {
        let c = l.last?.coordinate
        Task { @MainActor in finish(c) }
    }
    nonisolated func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor in finish(nil) }
    }
}

/// GoodnightSettings.tsx: the round's room order (drag) and which rooms it skips.
struct GoodnightSettingsView: View {
    let store: HomeStore
    private struct Cfg: Decodable { var order: [String]?; var skip: [String]? }
    @State private var rows: [Room] = []
    @State private var skip: Set<String> = []
    @State private var dirty = false
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                ForEach(rows) { r in
                    Toggle(isOn: Binding(get: { !skip.contains(r.id) }, set: { on in
                        if on { skip.remove(r.id) } else { skip.insert(r.id) }; dirty = true
                    })) {
                        Text(r.name).strikethrough(skip.contains(r.id)).foregroundStyle(skip.contains(r.id) ? .secondary : .primary)
                    }
                }
                .onMove { rows.move(fromOffsets: $0, toOffset: $1); dirty = true }
            } footer: { Text("The order the Goodnight round walks the house. Drag a room to move it; switch one off to leave it out.") }
            Section {
                BusyButton(title: "Save order", busy: busy, action: save).disabled(!dirty)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
        .environment(\.editMode, .constant(.active))
        .task {
            let cfg: Cfg? = await store.load("/api/goodnight")
            rows = SettingsLogic.goodnightRows(rooms: store.rooms, order: cfg?.order ?? [])
            skip = Set(cfg?.skip ?? [])
        }
    }

    private func save() {
        busy = true
        Task {
            let err = await store.write("/api/goodnight", method: "PUT", body: ["order": rows.map(\.id), "skip": rows.map(\.id).filter(skip.contains)])
            result = err == nil ? ("Saved", true) : ("Couldn't save", false)
            if err == nil { dirty = false }
            busy = false
        }
    }
}

/// SuperProtectedSettings.tsx: the main network switch (the lifeline), which can never be turned off.
struct MainNetworkSwitchView: View {
    let store: HomeStore
    @State private var status: LifelineStatus?
    @State private var choice: HomeStore.LifelineOption?
    @State private var confirmNone = false
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                LabeledContent("Current", value: status.map { SettingsLogic.lifelineLabel($0, options: store.lifelineOptions) } ?? "…")
            } footer: {
                Text("The switch that powers your internet, router and this hub. It is locked so it can never be turned off. If that switch is a plain (non-smart) one, mark it as such so the app can run.")
            }
            Section {
                Picker("Change network switch", selection: $choice) {
                    Text(store.lifelineOptions.isEmpty ? "No on/off switches found" : "Select a switch…").tag(HomeStore.LifelineOption?.none)
                    ForEach(store.lifelineOptions) { Text($0.label).tag(Optional($0)) }
                }
                .pickerStyle(.navigationLink)
                BusyButton(title: "Save", busy: busy) { save(choice) }.disabled(choice == nil)
                Button("Not a smart switch") { confirmNone = true }.disabled(busy)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
        .task { await reload() }
        .confirmationDialog("Say your network switch isn't smart? The app then protects no switch from being turned off.",
                            isPresented: $confirmNone, titleVisibility: .visible) {
            Button("Not a smart switch", role: .destructive) { save(nil) }
        }
    }

    private func reload() async { status = await store.load("/api/super-protected") }

    private func save(_ option: HomeStore.LifelineOption?) {
        busy = true
        Task {
            let err = await store.setLifeline(option)
            result = err.outcome("Saved.")
            if err == nil { choice = nil }
            await reload(); busy = false
        }
    }
}

/// ShortcutTokenSettings.tsx: the one secret that lets shortcuts run from a URL.
struct ShortcutTokenView: View {
    let store: HomeStore
    private struct Token: Decodable { var token: String? }
    @State private var token: String?
    @State private var loaded = false
    @State private var shown = false
    @State private var copied = false
    @State private var confirm: Action?
    @State private var busy = false

    enum Action: Identifiable { case regenerate, remove; var id: Self { self } }

    var body: some View {
        Form {
            Section {
                if let token {
                    HStack {
                        Text(shown ? token : String(repeating: "•", count: 24)).font(.system(.body, design: .monospaced))
                            .textSelection(.enabled).lineLimit(1).minimumScaleFactor(0.6)
                        Spacer()
                        Button { shown.toggle() } label: { Image(systemName: shown ? "eye.slash" : "eye") }
                            .buttonStyle(.borderless).accessibilityLabel(shown ? "Hide token" : "Show token")
                    }
                    Button(copied ? "Copied" : "Copy", systemImage: copied ? "checkmark" : "doc.on.doc") {
                        UIPasteboard.general.string = token
                        copied = true
                        Task { try? await Task.sleep(for: .seconds(2)); copied = false }
                    }
                    BusyButton(title: "Regenerate token", busy: busy) { confirm = .regenerate }
                    Button("Remove", role: .destructive) { confirm = .remove }.disabled(busy)
                } else if loaded {
                    Text("No token yet: running shortcuts by URL is off.").foregroundStyle(.secondary)
                    BusyButton(title: "Generate token", busy: busy) { generate() }
                }
            } footer: {
                Text("Shortcuts with \"Accessible via API\" on can be run from /api/shortcuts/<id>/run?shortcut_token=…, for example from an iPhone Shortcut when you join home Wi-Fi. Keep it private.")
            }
        }
        .task { token = (await store.load("/api/shortcuts/token") as Token?)?.token; loaded = true }
        .confirmationDialog(confirm == .remove ? "Remove the token? Shortcuts can then no longer be run by URL."
                                               : "Make a new token? Every shortcut URL using the old one stops working.",
                            isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } }),
                            titleVisibility: .visible, presenting: confirm) { a in
            Button(a == .remove ? "Remove" : "Regenerate", role: .destructive) { a == .remove ? remove() : generate() }
        }
    }

    private func generate() {
        busy = true
        Task {
            if let r: Token = await store.perform({ try await $0.call("/api/shortcuts/token") }) { token = r.token; shown = true }
            busy = false
        }
    }

    private func remove() {
        busy = true
        Task { if await store.write("/api/shortcuts/token", method: "DELETE") == nil { token = nil }; busy = false }
    }
}

/// Settings.tsx "Loop protection": lock the app if one switch flips too often.
struct LoopProtectionView: View {
    let store: HomeStore
    private struct Guard: Decodable { var maxToggles: Int; var windowSec: Int }
    @State private var maxToggles = 20
    @State private var windowSec = 20
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                LabeledContent("Max toggles") { TextField("20", value: $maxToggles, format: .number).keyboardType(.numberPad).multilineTextAlignment(.trailing) }
                LabeledContent("Within (seconds)") { TextField("20", value: $windowSec, format: .number).keyboardType(.numberPad).multilineTextAlignment(.trailing) }
            } footer: {
                Text("If any switch toggles more than \(maxToggles) times within \(windowSec) seconds, the app locks itself until an admin unlocks it.")
            }
            Section {
                BusyButton(title: "Save", busy: busy) {
                    busy = true
                    Task {
                        let err = await store.write("/api/loop-guard", method: "PUT", body: ["maxToggles": maxToggles, "windowSec": windowSec])
                        result = err.outcome("Saved.")
                        // The hub clamps (2-1000 toggles, 2-3600 s): show what it kept.
                        if err == nil, let g: Guard = await store.load("/api/loop-guard") { maxToggles = g.maxToggles; windowSec = g.windowSec }
                        busy = false
                    }
                }
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
        .task { if let g: Guard = await store.load("/api/loop-guard") { maxToggles = g.maxToggles; windowSec = g.windowSec } }
    }
}
