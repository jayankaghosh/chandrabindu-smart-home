import SwiftUI
import UIKit

/// Bottom-left Master on/off button that opens All On / All Off, each confirmed
/// first (SleekMasterControl.tsx). Admins get the Run / Edit button under it.
struct FloatingControls: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    @State private var open = false
    @State private var confirm: Bool?
    @State private var busy = false
    @State private var result: String?
    @State private var modeOpen = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let result {
                Text(result).font(.subheadline).foregroundStyle(.white)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(Tw.slate900.opacity(0.9), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .frame(maxWidth: 280, alignment: .leading)
                    .transition(.opacity.combined(with: .move(edge: .bottom)))
            }
            if open {
                VStack(alignment: .leading, spacing: 8) {
                    menuButton("All On", icon: "power", bg: Tw.emerald500) { confirm = true }
                    menuButton("All Off", icon: "poweroff", bg: s.dark ? Tw.slate600 : Tw.slate700) { confirm = false }
                }
                .transition(.scale(scale: 0.9, anchor: .bottomLeading).combined(with: .opacity))
            }
            Button {
                withAnimation(.spring(duration: 0.3)) { open.toggle() }
            } label: {
                Image(systemName: open ? "xmark" : "bolt.fill").font(.system(size: 21, weight: .semibold))
                    .foregroundStyle(.white).frame(width: 56, height: 56)
                    .background(LinearGradient(colors: [Tw.brand500, Tw.brand400], startPoint: .topLeading, endPoint: .bottomTrailing), in: Circle())
                    .shadow(color: Tw.brand500.opacity(0.4), radius: 12, y: 6)
            }
            .buttonStyle(PressableStyle(scale: 0.92))
            .accessibilityLabel("Master on/off")

            if store.isAdmin { modeButton }
        }
        .padding(.leading, 20).padding(.bottom, 12)
        .alert(confirm == true ? "Turn everything on?" : "Turn everything off?",
               isPresented: Binding(get: { confirm != nil }, set: { if !$0 && !busy { confirm = nil } })) {
            Button("Cancel", role: .cancel) { confirm = nil }
            Button(confirm == true ? "Turn all on" : "Turn all off", role: confirm == true ? nil : .destructive) {
                if let on = confirm { run(on) }
            }
        } message: {
            Text(confirm == true ? "Every switch in every unlocked room will turn on." : "Every switch will turn off. Protected controls stay on.")
        }
    }

    private func menuButton(_ title: String, icon: String, bg: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: icon).font(.body.weight(.semibold)).foregroundStyle(.white)
                .padding(.horizontal, 16).padding(.vertical, 12)
                .background(bg, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .shadow(color: .black.opacity(0.2), radius: 8, y: 4)
        }
        .buttonStyle(PressableStyle())
    }

    /// Small Run / Edit button (amber while editing, so a phone is never left editable unnoticed).
    private var modeButton: some View {
        HStack(spacing: 8) {
            Button { withAnimation(.snappy) { modeOpen.toggle() } } label: {
                Image(systemName: store.editMode ? "pencil" : "play.fill").font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(store.editMode ? .white : (s.dark ? Tw.slate300 : Tw.slate500))
                    .frame(width: 40, height: 40)
                    .background(store.editMode ? AnyShapeStyle(Tw.amber500) : AnyShapeStyle(.regularMaterial), in: Circle())
                    .overlay(Circle().stroke(store.editMode ? Tw.amber400.opacity(0.6) : s.glassBorder, lineWidth: 1))
                    .shadow(color: .black.opacity(0.15), radius: 8, y: 4)
            }
            .buttonStyle(PressableStyle(scale: 0.92))
            .accessibilityLabel("\(store.editMode ? "Edit" : "Run") mode. Change mode")
            if modeOpen {
                HStack(spacing: 0) {
                    modeOption("Run", icon: "play.fill", edit: false)
                    modeOption("Edit", icon: "pencil", edit: true)
                }
                .padding(4)
                .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .shadow(color: .black.opacity(0.15), radius: 10, y: 4)
                .transition(.scale(scale: 0.9, anchor: .leading).combined(with: .opacity))
            }
        }
        .padding(.leading, 8)
    }

    private func modeOption(_ title: String, icon: String, edit: Bool) -> some View {
        let active = store.editMode == edit
        return Button {
            store.editMode = edit
            withAnimation(.snappy) { modeOpen = false }
        } label: {
            Label(title, systemImage: icon).font(.subheadline.weight(.semibold))
                .foregroundStyle(active ? .white : (s.dark ? Tw.slate300 : Tw.slate600))
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(active ? (edit ? Tw.amber500 : Tw.brand500) : .clear, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
    }

    private func run(_ on: Bool) {
        busy = true
        Task {
            let text = await store.master(on: on)
            busy = false
            confirm = nil
            withAnimation { open = false; result = text }
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            try? await Task.sleep(nanoseconds: 3_500_000_000)
            withAnimation { result = nil }
        }
    }
}
