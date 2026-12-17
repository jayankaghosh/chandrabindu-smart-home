import SwiftUI

struct LoginView: View {
    @Environment(\.sleek) private var s
    let router: AppRouter
    @State private var username = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?
    @FocusState private var field: Field?
    private enum Field { case user, pass }

    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                VStack(spacing: 10) {
                    Image("Logo").resizable().scaledToFill().frame(width: 64, height: 64)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .shadow(color: .black.opacity(0.3), radius: 14, y: 8)
                    Text("Welcome back").font(.title2.weight(.semibold)).foregroundStyle(s.title)
                    Text(subtitle).font(.subheadline).foregroundStyle(s.muted)
                    if let notice = router.notice {
                        Text(notice).font(.footnote).foregroundStyle(Tw.amber600).multilineTextAlignment(.center)
                    }
                }
                Group {
                    if let codes = router.backupCodes {
                        BackupCodesView(codes: codes) { router.finishTwoFactor() }
                    } else if let step = router.twoFactor {
                        TwoFactorCodeForm(step: step, submit: { await router.verifyCode($0) }) {
                            router.cancelTwoFactor(); password = ""
                        }
                    } else {
                        passwordForm
                    }
                }
                .padding(22).glass(s)
                Button { router.changeServer() } label: {
                    Label(router.address ?? "Hub address", systemImage: "network").font(.footnote).foregroundStyle(s.muted)
                }
            }
            .padding(.horizontal, 20).padding(.top, 60)
            .frame(maxWidth: 440).frame(maxWidth: .infinity)
        }
        .onAppear { field = .user }
    }

    private var subtitle: String {
        if router.backupCodes != nil { return "Your authenticator is set up" }
        if let step = router.twoFactor { return step.isSetup ? "This home needs an authenticator app" : "One more step" }
        return "Sign in with your username and password"
    }

    private var passwordForm: some View {
                VStack(spacing: 12) {
                    SleekField(placeholder: "Username (admin for the owner)", text: $username, symbol: "person")
                        .textInputAutocapitalization(.never).autocorrectionDisabled().textContentType(.username)
                        .focused($field, equals: .user).submitLabel(.next).onSubmit { field = .pass }
                    SleekField(placeholder: "Password", text: $password, symbol: "lock", secure: true)
                        .textContentType(.password).focused($field, equals: .pass).submitLabel(.go).onSubmit(signIn)
                    if let error { Text(error).font(.footnote).foregroundStyle(s.danger).frame(maxWidth: .infinity, alignment: .leading) }
                    PrimaryButton(title: "Sign in", busy: busy, enabled: !username.isEmpty && !password.isEmpty, action: signIn)
                }
    }

    private func signIn() {
        guard !busy, !username.isEmpty, !password.isEmpty else { return }
        busy = true; error = nil
        Task {
            error = await router.login(username: username.trimmingCharacters(in: .whitespaces), password: password)
            busy = false
        }
    }
}
