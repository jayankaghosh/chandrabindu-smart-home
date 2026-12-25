import SwiftUI

/// Settings: "Link a device", then the main sections; each opens a page with its own panels (SettingsMap.swift).
/// Admin-only sections are hidden for standard users.
struct SettingsView: View {
    let router: AppRouter
    let store: HomeStore
    @State private var confirmSignOut = false
    private let device = UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"

    var body: some View {
        Form {
            Section {
                NavigationLink { page(.linkDevice) } label: {
                    row("Link a device", "Sign in a TV, the Telegram bot or another device with a code", "link", tint: .white, on: .accentColor)
                        .padding(.vertical, 6)
                }
            }
            Section {
                ForEach(SettingsGroup.visible(isAdmin: store.isAdmin)) { group in
                    NavigationLink { sectionPage(group) } label: { row(group.label(device: device), group.blurb, group.symbol) }
                }
            }
            Section {
                LabeledContent("Signed in as", value: "\(store.username)\(store.isAdmin ? " (admin)" : "")")
                Button("Log out", role: .destructive) { confirmSignOut = true }
            }
            Section { LabeledContent("App version", value: AppInfo.version) }
        }
        .safeAreaInset(edge: .top, spacing: 0) { PowerQualityBanner(store: store) }
        .navigationTitle("Settings")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .confirmationDialog("Log out of \(store.houseName)?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Log out", role: .destructive) { store.detach(); router.signOut() }
        }
    }

    private func row(_ title: String, _ note: String, _ symbol: String, tint: Color = .accentColor, on: Color = .accentColor.opacity(0.14)) -> some View {
        HStack(spacing: 14) {
            Image(systemName: symbol).font(.body.weight(.semibold)).foregroundStyle(tint)
                .frame(width: 36, height: 36).background(on, in: RoundedRectangle(cornerRadius: 9))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body.weight(.medium))
                Text(note).font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 2)
    }

    private func sectionPage(_ group: SettingsGroup) -> some View {
        Form {
            if group == .device {
                Section {
                    LabeledContent("Hub address", value: router.address ?? "")
                    Button("Change hub address") { router.changeServer() }
                }
            }
            Section {
                ForEach(group.panels) { panel in
                    NavigationLink { page(panel) } label: { Label(panel.rawValue, systemImage: panel.symbol) }
                }
            }
        }
        .navigationTitle(group.label(device: device))
        .navigationBarTitleDisplayMode(.inline)
    }

    private func page(_ panel: SettingsPanel) -> some View {
        content(panel).navigationTitle(panel.rawValue).navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder private func content(_ panel: SettingsPanel) -> some View {
        switch panel {
        case .appearance: AppearanceView()
        case .password: ChangePasswordView(router: router, store: store)
        case .signIn: SignInSecurityView(router: router, store: store)
        case .linkDevice: LinkDeviceView(store: store)
        case .houseName: HouseNameView(store: store)
        case .location: LocationView(store: store)
        case .goodnight: GoodnightSettingsView(store: store)
        case .users: UsersView(store: store)
        case .networkSwitch: MainNetworkSwitchView(store: store)
        case .mains: MainsSettingsView(store: store)
        case .tariff: TariffSettingsView(store: store)
        case .powerQuality: PowerQualitySettingsView(store: store)
        case .protected: ProtectedView(store: store)
        case .loopProtection: LoopProtectionView(store: store)
        case .ai: AiProviderView(store: store)
        case .voice: VoiceConfigView(store: store)
        case .appleHome: AppleHomeView(store: store)
        case .shortcutApi: ShortcutTokenView(store: store)
        case .gateway: GatewayView(store: store)
        case .cloudSync: CloudSyncView(store: store)
        case .scan: ScanView(store: store)
        case .addDevice: ManualDeviceView(client: store.client) { await store.refresh() }
        case .tuya: TuyaCredentialsView(store: store)
        case .backup: BackupRestoreView(store: store)
        }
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
