import SwiftUI

/// Voice screen (SleekVoice.tsx): transcript above a big orb that connects, listens and speaks.
struct VoiceView: View {
    @Environment(\.sleek) private var s
    @State private var voice: VoiceSession
    @State private var typed = ""

    init(store: HomeStore) {
        _voice = State(initialValue: VoiceSession(home: store, audio: AudioIO()) { RealtimeSocket(model: $0, secret: $1) })
    }

    private var live: Bool { voice.state == .live }
    private var connecting: Bool { voice.state == .connecting }

    private var statusText: String {
        if connecting { return "Connecting…" }
        if live { return voice.speaking ? "Speaking…" : "Listening… just talk" }
        if voice.state == .error { return voice.error ?? "Something went wrong" }
        return "Tap connect and talk to your home"
    }

    var body: some View {
        Group {
            if voice.available == false {
                EmptyState(symbol: "mic.slash.fill", title: "Voice isn't set up",
                           detail: "An admin can add an OpenAI key in Settings → Voice to enable hands-free voice control.")
            } else {
                VStack(spacing: 18) {
                    transcript
                    if let n = voice.notice { Text(n).font(.footnote).foregroundStyle(s.muted).multilineTextAlignment(.center) }
                    if live, let e = voice.error { Text(e).font(.footnote).foregroundStyle(s.danger) }
                    orb
                    Text(statusText).font(.subheadline.weight(.medium)).foregroundStyle(voice.state == .error ? s.danger : s.muted)
                        .multilineTextAlignment(.center)
                    if live { typeBar }
                }
                .frame(maxWidth: 560).frame(maxWidth: .infinity)
            }
        }
        .task { await voice.checkAvailable() }
        .onDisappear { voice.disconnect() }
    }

    private var transcript: some View {
        VStack(alignment: .leading, spacing: 10) {
            if voice.turns.isEmpty {
                Text("Hands-free voice, try \u{201C}turn off the bedroom lights\u{201D} or \u{201C}is the kitchen light on?\u{201D}")
                    .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.vertical, 30)
            }
            ForEach(voice.turns) { t in
                let mine = t.role == "user"
                HStack {
                    if mine { Spacer(minLength: 40) }
                    Text(t.text).font(.subheadline).foregroundStyle(mine ? .white : s.text)
                        .padding(.horizontal, 14).padding(.vertical, 10)
                        .background {
                            if mine { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Tw.brand500) }
                            else { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(.regularMaterial) }
                        }
                    if !mine { Spacer(minLength: 40) }
                }
            }
        }
        .frame(minHeight: 200, alignment: .bottom)
    }

    private var orb: some View {
        let colors: [Color] = connecting ? [Tw.slate400, Tw.slate400]
            : live ? (voice.speaking ? [Tw.sky500, Tw.cyan500] : [Tw.emerald500, Tw.teal500])
            : [Tw.brand500, Tw.brand400]
        return Button {
            if live || connecting { voice.disconnect() } else { Task { await voice.connect() } }
        } label: {
            ZStack {
                if live {
                    Circle().stroke(colors[0].opacity(0.35), lineWidth: 10)
                        .frame(width: 150, height: 150)
                        .scaleEffect(1 + CGFloat(voice.level) * 0.5)
                        .animation(.easeOut(duration: 0.12), value: voice.level)
                }
                Circle().fill(LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: 128, height: 128)
                    .shadow(color: colors[0].opacity(0.45), radius: 20, y: 8)
                Group {
                    if connecting { ProgressView().tint(.white).controlSize(.large) }
                    else { Image(systemName: live ? (voice.speaking ? "waveform" : "mic.fill") : "mic") }
                }
                .font(.system(size: 42, weight: .semibold)).foregroundStyle(.white)
            }
            .frame(width: 180, height: 180).padding(.bottom, 14)
        }
        .buttonStyle(PressableStyle(scale: 0.94))
        .accessibilityLabel(live || connecting ? "Disconnect" : "Connect")
        .overlay(alignment: .bottom) {
            if live {
                Text("Tap to end").font(.caption).foregroundStyle(s.faint).offset(y: 4)
            }
        }
    }

    private var typeBar: some View {
        HStack(spacing: 10) {
            TextField("Or type here…", text: $typed).submitLabel(.send).onSubmit(sendTyped)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            Button(action: sendTyped) {
                Image(systemName: "arrow.up").font(.system(size: 16, weight: .bold)).foregroundStyle(.white)
                    .frame(width: 40, height: 40).background(Tw.brand500, in: Circle())
            }
            .disabled(typed.trimmingCharacters(in: .whitespaces).isEmpty)
            .accessibilityLabel("Send")
        }
        .padding(.top, 8)
    }

    private func sendTyped() {
        voice.sendText(typed)
        typed = ""
    }
}
