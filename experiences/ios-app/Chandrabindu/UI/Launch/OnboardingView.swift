import SwiftUI

/// First-run hub setup (OnboardingWizard.tsx): name + admin password, then the one-time Tuya sync,
/// or devices added by hand.
struct OnboardingView: View {
    @Environment(\.sleek) private var s
    let router: AppRouter
    private enum Step { case password, cloud, manual }
    @State private var step = Step.password
    @State private var houseName = ""
    @State private var password = ""
    @State private var confirm = ""
    @State private var accessId = ""
    @State private var accessSecret = ""
    @State private var baseUrl = TuyaCredentialsView.regions[0].1
    @State private var openrouterKey = ""
    @State private var manualCount = 0
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        if step == .manual {
            NavigationStack {
                VStack(spacing: 0) {
                    VStack(alignment: .leading, spacing: 6) {
                        if let error { Text(error).font(.footnote).foregroundStyle(Tw.amber600) }
                        Text("Enter each device's ID and local key. Added so far: \(manualCount)").font(.subheadline).foregroundStyle(s.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20).padding(.vertical, 10)
                    ManualDeviceView(client: router.client) { manualCount += 1 }
                }
                .navigationTitle("Add devices manually")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Finish") { router.finishOnboarding() }.disabled(manualCount == 0)
                    }
                }
            }
        } else {
            ScrollView {
                VStack(spacing: 22) {
                    header
                    VStack(spacing: 12) {
                        if step == .password { passwordStep } else { cloudStep }
                        if let error { Text(error).font(.footnote).foregroundStyle(s.danger).frame(maxWidth: .infinity, alignment: .leading) }
                    }
                    .padding(22).glass(s)
                }
                .padding(.horizontal, 20).padding(.top, 60)
                .frame(maxWidth: 440).frame(maxWidth: .infinity)
            }
        }
    }

    private var header: some View {
        VStack(spacing: 10) {
            Image("Logo").resizable().scaledToFill().frame(width: 64, height: 64)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .shadow(color: .black.opacity(0.3), radius: 14, y: 8)
            Text("Smart Home setup").font(.title2.weight(.semibold)).foregroundStyle(s.title)
            Text(step == .password ? "Step 1 of 2 · Name your home & set a password" : "Step 2 of 2 · Connect Tuya cloud (one-time sync)")
                .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center)
        }
    }

    @ViewBuilder private var passwordStep: some View {
        SleekField(placeholder: "Home name, e.g. Sharma Residence", text: $houseName, symbol: "house")
        SleekField(placeholder: "Admin password (min 4 characters)", text: $password, symbol: "lock", secure: true).textContentType(.newPassword)
        SleekField(placeholder: "Confirm password", text: $confirm, symbol: "lock", secure: true).textContentType(.newPassword)
        Text("You'll sign in as admin with this password.").font(.footnote).foregroundStyle(s.muted).frame(maxWidth: .infinity, alignment: .leading)
        PrimaryButton(title: "Continue", busy: busy, enabled: !password.isEmpty) {
            busy = true; error = nil
            Task {
                error = await router.onboard(password: password, confirm: confirm, houseName: houseName)
                if error == nil { step = .cloud }
                busy = false
            }
        }
    }

    @ViewBuilder private var cloudStep: some View {
        Text("Your devices, rooms and local keys are pulled once from the Tuya IoT platform. After that, everything runs on your Wi-Fi.")
            .font(.footnote).foregroundStyle(s.muted).frame(maxWidth: .infinity, alignment: .leading)
        SleekField(placeholder: "Access ID / Client ID", text: $accessId, symbol: "person.badge.key")
            .textInputAutocapitalization(.never).autocorrectionDisabled()
        SleekField(placeholder: "Access Secret / Client Secret", text: $accessSecret, symbol: "key", secure: true)
        Picker("Region", selection: $baseUrl) { ForEach(TuyaCredentialsView.regions, id: \.1) { Text("\($0.0)").tag($0.1) } }
            .pickerStyle(.menu).frame(maxWidth: .infinity, alignment: .leading)
        SleekField(placeholder: "OpenRouter API key, optional, for Insights", text: $openrouterKey, symbol: "sparkles", secure: true)
        PrimaryButton(title: busy ? "Syncing…" : "Sync devices", busy: busy, enabled: !accessId.isEmpty && !accessSecret.isEmpty, action: sync)
        Button("Skip, add devices manually instead") { error = nil; step = .manual }
            .font(.subheadline).foregroundStyle(s.muted).disabled(busy)
    }

    private func sync() {
        guard let client = router.client else { return }
        busy = true; error = nil
        Task {
            // The optional key is saved first and never blocks the sync (like the web).
            let key = openrouterKey.trimmingCharacters(in: .whitespaces)
            if !key.isEmpty { _ = try? await client.send("/api/insights/config", method: "PUT", body: ["apiKey": key]) }
            do {
                try await client.send("/api/sync", body: ["accessId": accessId.trimmingCharacters(in: .whitespaces),
                                                          "accessSecret": accessSecret.trimmingCharacters(in: .whitespaces), "baseUrl": baseUrl], timeout: 120)
                router.finishOnboarding()
            } catch {
                self.error = "\(error.localizedDescription). You can add devices manually instead."
                step = .manual
            }
            busy = false
        }
    }
}
