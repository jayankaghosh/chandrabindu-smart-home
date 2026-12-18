import SwiftUI

/// Bottom-right button that opens the assistant chat (Assistant.tsx, `big` in Sleek).
struct AssistantButton: View {
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: "sparkles").font(.system(size: 21, weight: .semibold))
                .foregroundStyle(.white).frame(width: 56, height: 56)
                .background(LinearGradient(colors: [Tw.violet500, Tw.brand500], startPoint: .topLeading, endPoint: .bottomTrailing), in: Circle())
                .shadow(color: Tw.violet500.opacity(0.4), radius: 12, y: 6)
        }
        .buttonStyle(PressableStyle(scale: 0.92))
        .accessibilityLabel("Open assistant")
        .padding(.trailing, 20).padding(.bottom, 24)
    }
}

/// The assistant: type or talk in one conversation. Typing goes to the chat (device actions and
/// routines it proposes run only after the confirm card); the mic starts a voice session whose
/// transcripts land in the same thread (SleekVoice.tsx: same tools, rules and memory).
struct AssistantView: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let model: AssistantModel
    let voice: VoiceSession
    @State private var draft = ""
    @FocusState private var focused: Bool

    private var live: Bool { voice.state == .live }
    private var connecting: Bool { voice.state == .connecting }

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        if model.messages.isEmpty { intro }
                        ForEach(model.messages.filter { !$0.content.isEmpty }) { bubble($0) }
                        if model.sending {
                            HStack(spacing: 8) { ProgressView(); Text("Thinking…") }.font(.subheadline).foregroundStyle(s.muted)
                        }
                        if let p = model.pending { confirmCard(p) }
                        if let e = model.error { Text(e).font(.subheadline).foregroundStyle(s.danger) }
                        Color.clear.frame(height: 1).id("end")
                    }
                    .padding(16)
                }
                .scrollDismissesKeyboard(.interactively)
                .onChange(of: model.messages) { withAnimation { proxy.scrollTo("end", anchor: .bottom) } }
                .onChange(of: model.pending) { withAnimation { proxy.scrollTo("end", anchor: .bottom) } }
            }
            .safeAreaInset(edge: .bottom) { composer }
            .background { SleekBackground() }
            .navigationTitle("Assistant")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .task { await voice.checkAvailable() }
        .onChange(of: voice.log) { _, turns in model.mergeVoice(turns) }
        // The mic never stays on behind a closed sheet.
        .onDisappear { model.mergeVoice(voice.log); voice.disconnect() }
    }

    private var intro: some View {
        VStack(spacing: 8) {
            Image(systemName: "sparkles").font(.title2).foregroundStyle(Tw.brand500)
            Text("Ask about your home or give a command").font(.subheadline.weight(.medium)).foregroundStyle(s.title)
            if voice.available == true {
                Text("Type below, or tap the mic and just talk.").font(.footnote).foregroundStyle(s.muted)
            }
            Text("e.g. \"How many lights are on?\" or \"Turn on all the striplights and turn the other lights off.\"")
                .font(.footnote).foregroundStyle(s.muted).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity).padding(.vertical, 30)
    }

    private func bubble(_ m: ChatMessage) -> some View {
        let mine = m.role == "user"
        return HStack {
            if mine { Spacer(minLength: 40) }
            Text(.init(m.content)).font(.subheadline).textSelection(.enabled)
                .foregroundStyle(mine ? .white : s.text)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background {
                    if mine { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Tw.brand500) }
                    else { RoundedRectangle(cornerRadius: 18, style: .continuous).fill(.regularMaterial) }
                }
            if !mine { Spacer(minLength: 40) }
        }
    }

    private func confirmCard(_ p: AssistantModel.Pending) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Confirm these actions?").font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
            ForEach(Array(p.actions.enumerated()), id: \.offset) { _, a in
                HStack(spacing: 8) {
                    Image(systemName: a.locked == true ? "lock.fill" : "switch.2").foregroundStyle(a.locked == true ? Tw.amber600 : s.muted).frame(width: 18)
                    VStack(alignment: .leading, spacing: 1) {
                        Text("\(a.deviceName ?? a.deviceId) · \(a.controlName ?? a.code)").font(.subheadline).foregroundStyle(s.text)
                        Text([a.roomName, a.locked == true ? "room locked, will be skipped" : nil].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption).foregroundStyle(s.muted)
                    }
                    Spacer()
                    Text(a.valueLabel ?? a.value.string).font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                }
            }
            ForEach(Array(p.routines.enumerated()), id: \.offset) { _, r in
                HStack(spacing: 8) {
                    Image(systemName: "play.fill").foregroundStyle(Tw.fuchsia500).frame(width: 18)
                    Text("Run \(r.name)").font(.subheadline).foregroundStyle(s.text)
                    Spacer()
                    if let n = r.actionCount { Text("\(n) action\(n == 1 ? "" : "s")").font(.caption).foregroundStyle(s.muted) }
                }
            }
            HStack(spacing: 10) {
                GhostButton(title: "Cancel") { model.pending = nil }.disabled(model.running)
                PrimaryButton(title: "Run", icon: "play.fill", busy: model.running) { Task { await model.runConfirmed() } }
            }
        }
        .padding(16).glass(s, radius: 18)
    }

    private var voiceStatus: String? {
        if connecting { return "Connecting…" }
        if live { return voice.speaking ? "Speaking…" : "Listening… just talk" }
        if voice.state == .error { return voice.error ?? "Something went wrong" }
        return voice.notice
    }

    private var composer: some View {
        VStack(spacing: 8) {
            if let text = voiceStatus {
                HStack(spacing: 8) {
                    if live { Circle().fill(voice.speaking ? Tw.sky500 : Tw.emerald500).frame(width: 8, height: 8) }
                    Text(text).font(.footnote.weight(.medium)).foregroundStyle(voice.state == .error ? s.danger : s.muted)
                    if live, let e = voice.error { Text(e).font(.footnote).foregroundStyle(s.danger) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            inputRow
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        .background(.bar)
    }

    /// Starts or ends talking; the ring follows your voice while it listens.
    private var micButton: some View {
        let colors: [Color] = connecting ? [Tw.slate400, Tw.slate400]
            : live ? (voice.speaking ? [Tw.sky500, Tw.cyan500] : [Tw.emerald500, Tw.teal500])
            : [Tw.violet500, Tw.purple600]
        return Button {
            if live || connecting { voice.disconnect() } else { Task { await voice.connect() } }
        } label: {
            ZStack {
                if live {
                    Circle().stroke(colors[0].opacity(0.35), lineWidth: 4)
                        .scaleEffect(1 + CGFloat(voice.level) * 0.5)
                        .animation(.easeOut(duration: 0.12), value: voice.level)
                }
                Circle().fill(LinearGradient(colors: colors, startPoint: .topLeading, endPoint: .bottomTrailing))
                if connecting { ProgressView().tint(.white) } else {
                    Image(systemName: live ? "stop.fill" : "mic.fill").font(.system(size: 16, weight: .bold)).foregroundStyle(.white)
                }
            }
            .frame(width: 40, height: 40)
        }
        .buttonStyle(PressableStyle(scale: 0.92))
        .accessibilityLabel(live || connecting ? "Stop talking" : "Talk")
    }

    private var inputRow: some View {
        HStack(alignment: .bottom, spacing: 10) {
            if voice.available == true { micButton }
            TextField("Ask or command your home…", text: $draft, axis: .vertical)
                .lineLimit(1...4).focused($focused).submitLabel(.send).onSubmit(send)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            Button(action: send) {
                Image(systemName: "arrow.up").font(.system(size: 16, weight: .bold)).foregroundStyle(.white)
                    .frame(width: 40, height: 40).background(Tw.brand500, in: Circle())
            }
            .disabled(draft.trimmingCharacters(in: .whitespaces).isEmpty || model.sending)
            .opacity(draft.trimmingCharacters(in: .whitespaces).isEmpty ? 0.5 : 1)
            .accessibilityLabel("Send")
        }
    }

    private func send() {
        let text = draft
        draft = ""
        Task { await model.send(text) }
    }
}
