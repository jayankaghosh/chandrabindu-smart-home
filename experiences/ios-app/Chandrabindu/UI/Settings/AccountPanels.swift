import SwiftUI

/// ChangePassword.tsx. The hub re-issues this phone's session, so it stays signed in.
struct ChangePasswordView: View {
    let router: AppRouter
    let store: HomeStore
    @State private var current = ""
    @State private var new = ""
    @State private var confirm = ""
    @State private var busy = false
    @State private var result: Outcome?

    private var minLength: Int { store.isAdmin ? 4 : 6 }

    var body: some View {
        Form {
            Section {
                SecureField("Current password", text: $current).textContentType(.password)
                SecureField("New password (min \(minLength) chars)", text: $new).textContentType(.newPassword)
                SecureField("Confirm new password", text: $confirm).textContentType(.newPassword)
            } footer: { Text("Change your password. You'll stay signed in on this iPhone.") }
            Section {
                BusyButton(title: "Update password", busy: busy, action: save)
                    .disabled(current.isEmpty || new.count < minLength || confirm.isEmpty)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
    }

    private func save() {
        if let p = SettingsLogic.passwordProblem(new: new, confirm: confirm) { result = (p, false); return }
        guard let client = store.client else { return }
        busy = true
        Task {
            do {
                if let token = try await client.changePassword(current: current, new: new) { router.replaceToken(token) }
                current = ""; new = ""; confirm = ""
                result = ("Password updated.", true)
            } catch {
                if case .unreachable? = error as? HubError { store.onLost() }
                result = (error.localizedDescription, false)
            }
            busy = false
        }
    }
}

/// Light, dark or follow the iPhone. (The web's Classic/Nebula looks are web only.)
struct AppearanceView: View {
    @AppStorage("ui-theme") private var theme: ThemeChoice = .system
    var body: some View {
        Form {
            Picker("Look", selection: $theme) {
                ForEach(ThemeChoice.allCases) { Text($0 == .system ? "Match iPhone" : $0.label).tag($0) }
            }
            .pickerStyle(.inline)
            .labelsHidden()
        } 
    }
}

/// DevicePairing.tsx: a 6-digit, 5-minute code for the Telegram bot, a TV or a till.
struct LinkDeviceView: View {
    let store: HomeStore
    private struct Code: Decodable { var code: String; var expiresAt: Double }
    @State private var code: Code?
    @State private var busy = false
    @State private var error: String?
    @State private var copied = false
    @State private var scanning = false

    var body: some View {
        Form {
            Section {
                Button("Scan a QR", systemImage: "qrcode.viewfinder") { error = nil; scanning = true }
                if let code {
                    TimelineView(.periodic(from: .now, by: 1)) { ctx in
                        let left = SettingsLogic.remaining(expiresAt: code.expiresAt, now: ctx.date)
                        VStack(spacing: 10) {
                            Text(code.code).font(.system(size: 46, weight: .bold, design: .monospaced)).tracking(6)
                                .textSelection(.enabled)
                            Text("expires in \(SettingsLogic.mmss(left))").font(.subheadline).foregroundStyle(.secondary)
                            Button(copied ? "Copied" : "Copy", systemImage: copied ? "checkmark" : "doc.on.doc") {
                                UIPasteboard.general.string = code.code
                                copied = true
                                Task { try? await Task.sleep(for: .seconds(1.5)); copied = false }
                            }
                        }
                        .frame(maxWidth: .infinity).padding(.vertical, 8)
                        .onChange(of: left == 0) { _, done in if done { self.code = nil } }
                    }
                } else {
                    BusyButton(title: "Generate pairing code", busy: busy, action: generate)
                }
                PanelMessage(text: error, ok: false)
            } footer: {
                Text("Scan the QR code on a TV's sign-in screen, or make a code for the Telegram bot, a TV or a till. In Telegram, send /pair followed by the code. Each code works once and expires after 5 minutes.")
            }
        }
        .sheet(isPresented: $scanning) {
            ScanQrView { id in
                scanning = false
                // Asked once the sheet is away: two things can't be shown at once.
                Task { try? await Task.sleep(for: .seconds(0.6)); store.linkRequest = id }
            }
        }
    }

    private func generate() {
        guard let client = store.client else { return }
        busy = true; error = nil
        Task {
            do { code = try await client.call("/api/pairing/code") }
            catch { self.error = (error as? HubError).map { $0.localizedDescription } ?? "Could not generate a code" }
            busy = false
        }
    }
}

/// UsersManager.tsx: standard users view, run routines and control devices; admins can do
/// everything. Nobody changes their own role, deletes themselves, or touches the owner.
struct UsersView: View {
    let store: HomeStore
    private struct User: Decodable, Identifiable {
        var username: String
        var role: String?
        var twoFactor: Bool?
        var id: String { username }
    }
    private struct Users: Decodable { var users: [User]; var me: String? }
    @State private var users: [User] = []
    @State private var me = ""
    @State private var newRole = "user"
    @State private var resettingTwoFactor: String?
    @State private var loaded = false
    @State private var name = ""
    @State private var password = ""
    @State private var resetting: String?
    @State private var resetPassword = ""
    @State private var removing: String?
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                if loaded && users.isEmpty { Text("No users yet, only the admin can sign in.").foregroundStyle(.secondary) }
                ForEach(users) { u in
                    let isMe = u.username.lowercased() == me
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Label {
                                HStack(spacing: 4) {
                                    Text(u.username)
                                    if isMe { Text("(you)").foregroundStyle(.secondary) }
                                    if u.twoFactor == true {
                                        Image(systemName: "lock.shield.fill").font(.caption).foregroundStyle(.green)
                                            .accessibilityLabel("Authenticator set up")
                                    }
                                }
                            } icon: { Image(systemName: u.role == "admin" ? "person.badge.key" : "person") }
                            Spacer()
                            if isMe {
                                Text(u.role == "admin" ? "Admin" : "Standard").font(.subheadline).foregroundStyle(.secondary)
                            } else {
                                Menu(u.role == "admin" ? "Admin" : "Standard") {
                                    Button("Standard") { setRole(u.username, "user") }
                                    Button("Admin") { setRole(u.username, "admin") }
                                }
                                .accessibilityLabel("Role for \(u.username)")
                                if u.twoFactor == true {
                                    Button { resettingTwoFactor = u.username } label: { Image(systemName: "iphone.slash") }
                                        .buttonStyle(.borderless).accessibilityLabel("Reset authenticator for \(u.username)")
                                }
                            }
                            Button { resetting = resetting == u.username ? nil : u.username; resetPassword = "" } label: { Image(systemName: "key") }
                                .buttonStyle(.borderless).accessibilityLabel("Reset password for \(u.username)")
                            if !isMe {
                                Button(role: .destructive) { removing = u.username } label: { Image(systemName: "trash") }
                                    .buttonStyle(.borderless).accessibilityLabel("Remove \(u.username)")
                            }
                        }
                        if resetting == u.username {
                            HStack {
                                SecureField("New password (min 6 chars)", text: $resetPassword).textContentType(.newPassword)
                                Button("Set") { reset(u.username) }.buttonStyle(.borderless).disabled(resetPassword.count < 6)
                            }
                        }
                    }
                }
            } footer: { Text("Standard users can view rooms, run routines and control devices, but can't add or change anything. Admins can do everything the owner can, including managing users.") }
            Section("Add a user") {
                TextField("Username", text: $name).textInputAutocapitalization(.never).autocorrectionDisabled()
                SecureField("Password (min 6 chars)", text: $password).textContentType(.newPassword)
                Picker("Role", selection: $newRole) {
                    Text("Standard").tag("user")
                    Text("Admin").tag("admin")
                }
                .pickerStyle(.segmented)
                BusyButton(title: "Add user", busy: busy, action: add)
                    .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || password.count < 6)
            }
            if let result { Section { PanelMessage(text: result.text, ok: result.ok) } }
        }
        .task { await reload() }
        .confirmationDialog("Remove \(removing ?? "")? They can no longer sign in.", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                            titleVisibility: .visible, presenting: removing) { n in
            Button("Remove", role: .destructive) { remove(n) }
        }
        .confirmationDialog("Reset \(resettingTwoFactor ?? "")'s authenticator? They'll be signed out and set up a new one at their next sign-in.",
                            isPresented: Binding(get: { resettingTwoFactor != nil }, set: { if !$0 { resettingTwoFactor = nil } }),
                            titleVisibility: .visible, presenting: resettingTwoFactor) { n in
            Button("Reset authenticator", role: .destructive) { resetTwoFactor(n) }
        }
    }

    private func reload() async {
        if let r: Users = await store.load("/api/users") { users = r.users; me = (r.me ?? store.username).lowercased() }
        loaded = true
    }

    private func add() {
        busy = true
        Task {
            let err = await store.write("/api/users", body: ["username": name.trimmingCharacters(in: .whitespaces), "password": password, "role": newRole])
            if err == nil { name = ""; password = ""; newRole = "user" }
            result = err.outcome("User added.")
            await reload(); busy = false
        }
    }

    private func reset(_ user: String) {
        Task {
            let path = "/api/users/\(user.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? user)"
            let err = await store.write(path, method: "PUT", body: ["password": resetPassword])
            if err == nil { resetting = nil }
            result = err.outcome("Password updated.")
        }
    }

    private func path(_ user: String) -> String {
        "/api/users/\(user.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? user)"
    }

    /// A role change applies on that person's next refresh; nobody is signed out.
    private func setRole(_ user: String, _ role: String) {
        Task {
            result = await store.write(path(user), method: "PUT", body: ["role": role]).outcome("Role updated.")
            await reload()
        }
    }

    private func resetTwoFactor(_ user: String) {
        Task {
            result = await store.write(path(user) + "/2fa", method: "DELETE").outcome("Authenticator reset.")
            await reload()
        }
    }

    private func remove(_ user: String) {
        Task {
            let path = "/api/users/\(user.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? user)"
            result = await store.write(path, method: "DELETE").map { ($0, false) }
            await reload()
        }
    }
}

/// TwoFactorSettings.tsx: your own authenticator (set up, or move to a new phone), and for
/// admins the switch that requires one for every account. Both hand back a fresh session.
struct SignInSecurityView: View {
    @Environment(\.sleek) private var s
    let router: AppRouter
    let store: HomeStore
    private struct Status: Decodable { var required: Bool; var enrolled: Bool; var backupLeft: Int }
    @State private var status: Status?
    @State private var step: TwoFactorChallenge?
    @State private var codes: [String]?
    @State private var busy = false
    @State private var confirmRequire = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            if let status {
                Section {
                    LabeledContent("Authenticator app", value: status.enrolled ? "Set up" : "Not set up")
                    if status.enrolled { LabeledContent("Backup codes left", value: "\(status.backupLeft)") }
                    BusyButton(title: status.enrolled ? "Set up a new phone" : "Set up authenticator", busy: busy, action: enroll)
                } footer: {
                    Text(status.enrolled
                         ? "Setting up a new phone signs out your other devices."
                         : "Sign-in will ask for a 6-digit code from an authenticator app.")
                }
                if store.isAdmin {
                    Section {
                        Toggle("Require for everyone", isOn: Binding(get: { status.required }, set: { on in
                            if on { confirmRequire = true } else { setRequired(false) }
                        }))
                        .disabled(busy)
                    } footer: {
                        Text("Every account signs in with a password and a code, on the web and in the apps. People without an authenticator set one up at their next sign-in.")
                    }
                }
            } else {
                ProgressView()
            }
            if let result { Section { PanelMessage(text: result.text, ok: result.ok) } }
        }
        .task { await reload() }
        .confirmationDialog("Everyone, you included on other devices, will need to sign in again with a code.",
                            isPresented: $confirmRequire, titleVisibility: .visible) {
            Button("Require authenticator") { setRequired(true) }
        }
        .sheet(isPresented: Binding(get: { step != nil || codes != nil }, set: { if !$0 { step = nil; codes = nil } })) {
            ScrollView {
                Group {
                    if let codes {
                        BackupCodesView(codes: codes) { self.codes = nil; Task { await reload() } }
                    } else if let step {
                        TwoFactorCodeForm(step: step, submit: confirm) { self.step = nil }
                    }
                }
                .padding(22).glass(s).padding(20)
            }
            .environment(\.sleek, s)
            .interactiveDismissDisabled(codes != nil)
        }
    }

    private func reload() async {
        status = await store.load("/api/auth/2fa/settings")
    }

    private func enroll() {
        guard let client = store.client else { return }
        busy = true; result = nil
        Task {
            do {
                let r: LoginResponse = try await client.call("/api/auth/2fa/enroll")
                step = r.challengeStep
            } catch {
                result = (error.localizedDescription, false)
            }
            busy = false
        }
    }

    /// The code for the new authenticator. Its session replaces ours (the stamp changed).
    private func confirm(_ code: String) async -> String? {
        guard let client = store.client, let step else { return "Try again." }
        do {
            let r: LoginResponse = try await client.call("/api/auth/2fa", body: ["challenge": step.challenge, "code": code])
            if let token = r.token { router.replaceToken(token) }
            self.step = nil
            if let c = r.backupCodes, !c.isEmpty { codes = c } else { await reload() }
            return nil
        } catch HubError.unauthorized {
            self.step = nil
            result = ("That took too long. Try again.", false)
            return nil
        } catch {
            return error.localizedDescription
        }
    }

    private func setRequired(_ on: Bool) {
        guard let client = store.client else { return }
        busy = true; result = nil
        Task {
            do {
                let r: LoginResponse = try await client.call("/api/auth/2fa/settings", method: "PUT", body: ["required": on])
                if let token = r.token { router.replaceToken(token) }
                result = (on ? "Required. Everyone else was signed out." : "No longer required.", true)
            } catch {
                result = (error.localizedDescription, false)
            }
            await reload()
            busy = false
        }
    }
}
