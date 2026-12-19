import SwiftUI

/// Settings (components/Settings.tsx): this phone's own section first, then the web's panels in the
/// web's order, each a native page. Admin-only panels are hidden for standard users.
struct SettingsView: View {
    let router: AppRouter
    let store: HomeStore
    @State private var confirmSignOut = false

    var body: some View {
        Form {
            Section("This iPhone") {
                LabeledContent("Hub address", value: router.address ?? "")
                Button("Change hub address") { router.changeServer() }
                LabeledContent("Signed in as", value: "\(store.username)\(store.isAdmin ? " (admin)" : "")")
                Button("Log out", role: .destructive) { confirmSignOut = true }
            }
            Section("Account") {
                link("Change password", "key") { ChangePasswordView(router: router, store: store) }
                link("Sign-in security", "lock.shield") { SignInSecurityView(router: router, store: store) }
                link("Appearance", "circle.lefthalf.filled") { AppearanceView() }
                link("Link a device", "link") { LinkDeviceView(store: store) }
            }
            if store.isAdmin {
                Section("House") {
                    link("Users", "person.2") { UsersView(store: store) }
                    link("Device gateway", "point.3.connected.trianglepath.dotted") { GatewayView(store: store) }
                    link("Protected controls", "shield") { ProtectedView(store: store) }
                    link("Home name", "house") { HouseNameView(store: store) }
                    link("Location", "location") { LocationView(store: store) }
                    link("Goodnight round", "moon.stars") { GoodnightSettingsView(store: store) }
                    link("Main network switch", "bolt.shield") { MainNetworkSwitchView(store: store) }
                    link("Main power (mains)", "bolt") { MainsSettingsView(store: store) }
                    link("Electricity tariff", "indianrupeesign.circle") { TariffSettingsView(store: store) }
                    link("Power quality", "waveform.path.ecg") { PowerQualitySettingsView(store: store) }
                    link("Apple Home", "homekit") { AppleHomeView(store: store) }
                    link("Shortcut API", "command") { ShortcutTokenView(store: store) }
                    link("Loop protection", "arrow.triangle.2.circlepath") { LoopProtectionView(store: store) }
                }
                Section("Hub") {
                    link("Backup & restore", "externaldrive") { BackupRestoreView(store: store) }
                    link("Re-sync from cloud", "icloud.and.arrow.down") { CloudSyncView(store: store) }
                    link("Scan LAN for devices", "wifi") { ScanView(store: store) }
                    link("Tuya credentials", "key.horizontal") { TuyaCredentialsView(store: store) }
                    link("AI features", "sparkles") { AiProviderView(store: store) }
                    link("Voice (Realtime)", "waveform") { VoiceConfigView(store: store) }
                    link("Add a device manually", "plus.circle") { ManualDeviceView(client: store.client) { await store.refresh() } }
                }
            }
            Section { LabeledContent("App version", value: AppInfo.version) }
        }
        .safeAreaInset(edge: .top, spacing: 0) { PowerQualityBanner(store: store) }
        .navigationTitle(store.isAdmin ? "Advanced settings" : "Settings")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .confirmationDialog("Log out of \(store.houseName)?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Log out", role: .destructive) { store.detach(); router.signOut() }
        }
    }

    private func link<D: View>(_ title: String, _ symbol: String, @ViewBuilder _ destination: @escaping () -> D) -> some View {
        NavigationLink { destination().navigationTitle(title).navigationBarTitleDisplayMode(.inline) } label: { Label(title, systemImage: symbol) }
    }
}

/// The one-line result under a panel's action ("Saved.", or the hub's error).
struct PanelMessage: View {
    let text: String?
    var ok = true
    var body: some View {
        if let text { Text(text).font(.subheadline).foregroundStyle(ok ? .green : .red) }
    }
}

/// A button row that shows a spinner while its work runs.
struct BusyButton: View {
    let title: String
    var busy = false
    var role: ButtonRole?
    let action: () -> Void
    var body: some View {
        Button(role: role, action: action) {
            HStack { Text(title); if busy { Spacer(); ProgressView() } }
        }
        .disabled(busy)
    }
}

/// Result of a write: (text, ok) from the hub's answer, for PanelMessage.
typealias Outcome = (text: String, ok: Bool)
extension Optional where Wrapped == String {
    /// nil error -> success text; otherwise the error, in red.
    func outcome(_ success: String) -> Outcome { map { ($0, false) } ?? (success, true) }
}
