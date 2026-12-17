import SwiftUI
import UIKit

/// TwoFactorSteps.tsx CodeStep: the authenticator step. For setup it shows the QR,
/// the key, and a button that hands the account straight to an authenticator on
/// this iPhone (iOS Passwords or an app), so nothing needs scanning.
struct TwoFactorCodeForm: View {
    @Environment(\.sleek) private var s
    @Environment(\.openURL) private var openURL
    let step: TwoFactorChallenge
    /// Sends the code; returns an error to show, or nil.
    let submit: (String) async -> String?
    let cancel: () -> Void
    @State private var code = ""
    @State private var busy = false
    @State private var error: String?
    @State private var copied = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: 14) {
            if step.isSetup {
                Text("Add this home to an authenticator, then type the 6-digit code it shows.")
                    .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center)
                if let url = step.otpauthUrl.flatMap(URL.init(string:)) {
                    Button { openURL(url) } label: {
                        Label("Set up on this iPhone", systemImage: "key.viewfinder").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered).controlSize(.large)
                }
                if let data = step.qrData, let image = UIImage(data: data) {
                    Image(uiImage: image).interpolation(.none).resizable().scaledToFit()
                        .frame(width: 180, height: 180).padding(8)
                        .background(.white, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .accessibilityLabel("QR code to scan from another phone")
                }
                if let secret = step.secret {
                    Button {
                        UIPasteboard.general.string = secret
                        copied = true
                    } label: {
                        VStack(spacing: 2) {
                            Text(copied ? "Key copied" : "Or enter this key").font(.caption).foregroundStyle(s.faint)
                            Text(secret.chunked(4)).font(.system(.callout, design: .monospaced)).foregroundStyle(s.text)
                                .multilineTextAlignment(.center)
                        }
                    }
                    .buttonStyle(.plain)
                }
            } else {
                Text("Type the 6-digit code from your authenticator. Lost your phone? Use a backup code.")
                    .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center)
            }
            SleekField(placeholder: step.isSetup ? "123456" : "123456 or backup code", text: $code, symbol: "number")
                .textContentType(.oneTimeCode)
                .keyboardType(step.isSetup ? .numberPad : .asciiCapable)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .focused($focused).submitLabel(.go).onSubmit(send)
            if let error {
                Text(error).font(.footnote).foregroundStyle(s.danger).frame(maxWidth: .infinity, alignment: .leading)
            }
            PrimaryButton(title: step.isSetup ? "Turn on" : "Verify", busy: busy, enabled: code.filter { !$0.isWhitespace }.count >= 6, action: send)
            Button("Cancel", action: cancel).font(.footnote).foregroundStyle(s.muted)
        }
        .onAppear { if !step.isSetup { focused = true } }
    }

    private func send() {
        guard !busy, code.filter({ !$0.isWhitespace }).count >= 6 else { return }
        busy = true; error = nil
        Task {
            error = await submit(code)
            if error != nil { code = "" }
            busy = false
        }
    }
}

/// TwoFactorSteps.tsx BackupCodes: shown once, with copy, until they're saved.
struct BackupCodesView: View {
    @Environment(\.sleek) private var s
    let codes: [String]
    let onDone: () -> Void
    @State private var copied = false

    var body: some View {
        VStack(spacing: 14) {
            Text("Keep these backup codes somewhere safe. Each one signs you in once if you lose your phone. They won't be shown again.")
                .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                ForEach(codes, id: \.self) { Text($0).font(.system(.body, design: .monospaced)).foregroundStyle(s.text) }
            }
            .padding(12)
            .background(s.fieldBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .textSelection(.enabled)
            Button(copied ? "Copied" : "Copy codes", systemImage: copied ? "checkmark" : "doc.on.doc") {
                UIPasteboard.general.string = codes.joined(separator: "\n")
                copied = true
            }
            PrimaryButton(title: "I've saved them", busy: false, enabled: true, action: onDone)
        }
    }
}

extension String {
    /// "ABCDEFGH" -> "ABCD EFGH", for reading a key aloud or typing it in.
    func chunked(_ size: Int) -> String {
        stride(from: 0, to: count, by: size).map { i -> String in
            let start = index(startIndex, offsetBy: i)
            return String(self[start..<(index(start, offsetBy: size, limitedBy: endIndex) ?? endIndex)])
        }.joined(separator: " ")
    }
}
