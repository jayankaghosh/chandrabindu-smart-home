import SwiftUI

/// Asks for the hub's address: on first launch, when the saved hub can't be
/// reached, or from Settings. Past addresses are listed for one tap.
struct ServerView: View {
    @Environment(\.sleek) private var s
    let router: AppRouter
    let reason: ServerReason
    var onCancel: (() -> Void)?
    @State private var typed = ""
    @State private var busy: String?
    @State private var error: String?
    @FocusState private var focused: Bool

    private var headline: String {
        switch reason {
        case .firstRun: return router.address == nil ? "Welcome home" : "Hub address"
        case .unreachable: return "Can't reach your home"
        case .notHub: return "That isn't your home hub"
        }
    }

    private var message: String {
        switch reason {
        case .firstRun: return "What's your home hub's address? It's usually 192.168.68.68, or type the address you use in the browser, like https://home.example.com."
        case .unreachable(let a): return AppRouter.unreachableCopy(a)
        case .notHub(let a): return "Something answered at \(a), but it isn't a Chandrabindu hub. Has the address changed?"
        }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 22) {
                VStack(spacing: 12) {
                    Image(systemName: reason == .firstRun ? "house.fill" : "wifi.exclamationmark")
                        .font(.system(size: 30, weight: .semibold))
                        .foregroundStyle(reason == .firstRun ? Tw.brand500 : Tw.amber500)
                        .frame(width: 72, height: 72).glass(s, radius: 22)
                    Text(headline).font(.title2.weight(.semibold)).foregroundStyle(s.title)
                    Text(message).font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center)
                    if case .unreachable = reason {
                        HStack(spacing: 6) {
                            ProgressView().controlSize(.small)
                            Text("Trying again every 20 seconds").font(.caption)
                        }
                        .foregroundStyle(s.faint)
                    }
                }
                .padding(.top, 40)

                VStack(spacing: 12) {
                    SleekField(placeholder: "192.168.68.68 or https://…", text: $typed, symbol: "link")
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .submitLabel(.go).focused($focused)
                        .onSubmit { connect(typed) }
                    if let error {
                        Text(error).font(.footnote).foregroundStyle(s.danger).frame(maxWidth: .infinity, alignment: .leading)
                    }
                    PrimaryButton(title: "Connect", icon: "arrow.right", busy: busy == typed && !typed.isEmpty,
                                  enabled: !typed.trimmingCharacters(in: .whitespaces).isEmpty && busy == nil) { connect(typed) }
                }
                .padding(18).glass(s)

                if !router.servers.history.isEmpty { history }

                if let onCancel { GhostButton(title: "Cancel", action: onCancel) }
            }
            .padding(.horizontal, 20).padding(.bottom, 40)
            .frame(maxWidth: 520)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .onAppear {
            if typed.isEmpty {
                typed = (router.address ?? ServerStore.defaultAddress).replacingOccurrences(of: "http://", with: "")
            }
        }
    }

    private var history: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("ADDRESSES YOU'VE USED").font(.caption.weight(.semibold)).foregroundStyle(s.muted).padding(.leading, 6)
            List {
                ForEach(router.servers.history, id: \.self) { address in
                    Button { connect(address) } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "clock.arrow.circlepath").foregroundStyle(s.faint)
                            Text(address).foregroundStyle(s.text).lineLimit(1).truncationMode(.middle)
                            Spacer()
                            if busy == address { ProgressView() }
                            else if address == router.address { Image(systemName: "checkmark").foregroundStyle(Tw.brand500) }
                        }
                        .frame(height: 56)
                    }
                    .disabled(busy != nil)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
                    .swipeActions { Button("Forget", role: .destructive) { router.servers.forget(address) } }
                }
            }
            .listStyle(.plain).scrollDisabled(true).scrollContentBackground(.hidden)
            .frame(height: CGFloat(router.servers.history.count) * 57)   // 56 pt row + separator
            .glass(s, radius: 20)
            Text("Swipe left to forget an address.").font(.caption2).foregroundStyle(s.faint).padding(.leading, 6)
        }
    }

    private func connect(_ address: String) {
        guard busy == nil else { return }
        focused = false
        busy = address
        error = nil
        Task {
            error = await router.connect(address)
            busy = nil
            if error == nil { UINotificationFeedbackGenerator().notificationOccurred(.success) }
        }
    }
}
