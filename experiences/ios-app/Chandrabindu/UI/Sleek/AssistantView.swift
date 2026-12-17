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

/// The chat sheet. Device actions and routines it proposes run only after the confirm card.
struct AssistantView: View {
    @Environment(\.sleek) private var s
    @Environment(\.dismiss) private var dismiss
    let model: AssistantModel
    @State private var draft = ""
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 10) {
                        if model.messages.isEmpty { intro }
                        ForEach(model.messages) { bubble($0) }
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
                .onChange(of: model.messages.count) { withAnimation { proxy.scrollTo("end", anchor: .bottom) } }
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
    }

    private var intro: some View {
        VStack(spacing: 8) {
            Image(systemName: "sparkles").font(.title2).foregroundStyle(Tw.brand500)
            Text("Ask about your home or give a command").font(.subheadline.weight(.medium)).foregroundStyle(s.title)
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

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 10) {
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
        .padding(.horizontal, 16).padding(.vertical, 10)
        .background(.bar)
    }

    private func send() {
        let text = draft
        draft = ""
        Task { await model.send(text) }
    }
}
