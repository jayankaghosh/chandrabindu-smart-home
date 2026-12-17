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

    var body: some View {
        Form {
            Section {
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
                Text("Link the Telegram bot, a TV or a till to your account without sharing your password. In Telegram, send /pair followed by the code. Each code works once and expires after 5 minutes.")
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

/// UsersManager.tsx: standard users can view, run routines and control devices, nothing more.
struct UsersView: View {
    let store: HomeStore
    private struct User: Decodable, Identifiable { var username: String; var id: String { username } }
    private struct Users: Decodable { var users: [User] }
    @State private var users: [User] = []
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
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Label(u.username, systemImage: "person")
                            Spacer()
                            Button { resetting = resetting == u.username ? nil : u.username; resetPassword = "" } label: { Image(systemName: "key") }
                                .buttonStyle(.borderless).accessibilityLabel("Reset password for \(u.username)")
                            Button(role: .destructive) { removing = u.username } label: { Image(systemName: "trash") }
                                .buttonStyle(.borderless).accessibilityLabel("Remove \(u.username)")
                        }
                        if resetting == u.username {
                            HStack {
                                SecureField("New password (min 6 chars)", text: $resetPassword).textContentType(.newPassword)
                                Button("Set") { reset(u.username) }.buttonStyle(.borderless).disabled(resetPassword.count < 6)
                            }
                        }
                    }
                }
            } footer: { Text("Standard users can view rooms, run routines and control devices, but can't add or change anything.") }
            Section("Add a user") {
                TextField("Username", text: $name).textInputAutocapitalization(.never).autocorrectionDisabled()
                SecureField("Password (min 6 chars)", text: $password).textContentType(.newPassword)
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
    }

    private func reload() async {
        if let r: Users = await store.load("/api/users") { users = r.users }
        loaded = true
    }

    private func add() {
        busy = true
        Task {
            let err = await store.write("/api/users", body: ["username": name.trimmingCharacters(in: .whitespaces), "password": password])
            if err == nil { name = ""; password = "" }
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

    private func remove(_ user: String) {
        Task {
            let path = "/api/users/\(user.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? user)"
            result = await store.write(path, method: "DELETE").map { ($0, false) }
            await reload()
        }
    }
}
