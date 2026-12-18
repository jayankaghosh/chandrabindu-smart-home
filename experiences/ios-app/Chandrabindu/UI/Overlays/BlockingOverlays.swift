import SwiftUI

/// Dimmed full-screen backdrop with a centred card, used by the blocking overlays.
private struct OverlayCard<Content: View>: View {
    @Environment(\.sleek) private var s
    @ViewBuilder let content: () -> Content

    var body: some View {
        ZStack {
            Rectangle().fill(.ultraThinMaterial).ignoresSafeArea()
            Tw.slate900.opacity(0.55).ignoresSafeArea()
            ScrollView {
                VStack(spacing: 0) { content() }
                    .padding(26)
                    .frame(maxWidth: 440)
                    .background(s.dark ? AnyShapeStyle(Tw.slate900.opacity(0.92)) : AnyShapeStyle(Color.white.opacity(0.92)),
                                in: RoundedRectangle(cornerRadius: 28, style: .continuous))
                    .padding(24)
                    .frame(maxWidth: .infinity, minHeight: UIScreen.main.bounds.height * 0.8)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .transition(.opacity)
    }
}

private struct BadgeIcon: View {
    let symbol: String
    let tint: Color
    var body: some View {
        Image(systemName: symbol).font(.system(size: 30, weight: .semibold)).foregroundStyle(tint)
            .frame(width: 64, height: 64).background(tint.opacity(0.15), in: Circle())
            .padding(.bottom, 16)
    }
}

/// "APP IS LOCKED" when the loop guard trips (LockedOverlay.tsx). Admins can unlock.
struct LockedOverlayView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    @State private var busy = false
    @State private var error: String?
    @State private var confirm = false

    var body: some View {
        OverlayCard {
            BadgeIcon(symbol: "lock.fill", tint: Tw.red500)
            Text("APP IS LOCKED").font(.title2.weight(.bold)).foregroundStyle(s.title)
            Text("A runaway switch loop was detected and all control has been halted to protect your devices.")
                .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center).padding(.top, 4).padding(.bottom, 16)
            if let reason = store.lockReason {
                Label(reason, systemImage: "exclamationmark.shield.fill").font(.subheadline)
                    .foregroundStyle(s.dark ? Tw.amber300 : Color(hex: 0xB45309))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(14).background(Tw.amber500.opacity(0.1), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Tw.amber500.opacity(0.3)))
                    .padding(.bottom, 18)
            }
            if store.isAdmin {
                PrimaryButton(title: "Unlock", icon: "lock.open.fill", busy: busy) { confirm = true }
                if let error { Text(error).font(.subheadline).foregroundStyle(s.danger).padding(.top, 8) }
            } else {
                Text("Ask an administrator to unlock the app.").font(.subheadline.weight(.medium)).foregroundStyle(s.muted)
            }
        }
        .alert("Unlock the app?", isPresented: $confirm) {
            Button("Cancel", role: .cancel) {}
            Button("Unlock") {
                busy = true
                Task { error = await store.unlockApp(); busy = false }
            }
        } message: { Text("Make sure the switch loop has stopped first. Control comes back for everyone.") }
    }
}

/// Setup gate until the main network switch is named (SuperProtectedGate.tsx).
struct SetupGateView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    @State private var choice: HomeStore.LifelineOption?
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        OverlayCard {
            BadgeIcon(symbol: "powerplug.fill", tint: Tw.indigo500)
            if !store.isAdmin {
                Text("Setup incomplete").font(.title2.weight(.bold)).foregroundStyle(s.title)
                Text("This home hasn't been fully set up yet. Please contact your administrator.")
                    .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center).padding(.top, 4)
            } else {
                Text("Choose the main network switch").font(.title2.weight(.bold)).foregroundStyle(s.title).multilineTextAlignment(.center)
                Text("Select the switch that powers your internet, router and this hub. It will be locked so it can never be turned off by accident. The app can't run until this is set.")
                    .font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.center).padding(.top, 4).padding(.bottom, 18)
                Menu {
                    ForEach(store.lifelineOptions) { opt in Button(opt.label) { choice = opt } }
                } label: {
                    HStack {
                        Text(choice?.label ?? (store.lifelineOptions.isEmpty ? "No on/off switches found" : "Select a switch…"))
                            .foregroundStyle(choice == nil ? s.faint : s.title).lineLimit(2).multilineTextAlignment(.leading)
                        Spacer()
                        Image(systemName: "chevron.up.chevron.down").foregroundStyle(s.faint)
                    }
                    .padding(14).background(s.fieldBg, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .disabled(busy || store.lifelineOptions.isEmpty)
                .padding(.bottom, 12)
                PrimaryButton(title: "Set as network switch", icon: "checkmark.shield.fill", busy: busy, enabled: choice != nil) { save(choice) }
                HStack(spacing: 12) {
                    Rectangle().fill(s.glassBorder).frame(height: 1)
                    Text("or").font(.caption).foregroundStyle(s.faint)
                    Rectangle().fill(s.glassBorder).frame(height: 1)
                }
                .padding(.vertical, 14)
                GhostButton(title: "My network switch isn't a smart switch", icon: "nosign") { save(nil) }
                Text("You can change this later in Settings.").font(.caption).foregroundStyle(s.faint).padding(.top, 14)
                if let error { Text(error).font(.subheadline).foregroundStyle(s.danger).padding(.top, 8) }
            }
        }
    }

    private func save(_ option: HomeStore.LifelineOption?) {
        busy = true; error = nil
        Task { error = await store.setLifeline(option); busy = false }
    }
}

/// Popup when a protected control is off (ProtectedAlert.tsx); dismissed until next launch.
struct ProtectedAlertView: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let onDismiss: () -> Void

    var body: some View {
        let items = store.protectedOff
        OverlayCard {
            HStack(spacing: 12) {
                Image(systemName: "exclamationmark.shield.fill").font(.system(size: 24, weight: .semibold))
                    .foregroundStyle(s.dark ? Tw.rose400 : Tw.rose500)
                    .frame(width: 48, height: 48)
                    .background(s.dark ? Color.white.opacity(0.1) : Tw.rose500.opacity(0.15), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Protected control\(items.count > 1 ? "s" : "") off").font(.headline).foregroundStyle(s.title)
                    Text("These should stay on.").font(.subheadline).foregroundStyle(s.muted)
                }
                Spacer()
            }
            VStack(spacing: 8) {
                ForEach(items, id: \.self) { c in
                    HStack {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(c.controlName).font(.subheadline.weight(.medium)).foregroundStyle(s.title).lineLimit(1)
                            Text(c.deviceName).font(.caption).foregroundStyle(s.faint).lineLimit(1)
                        }
                        Spacer()
                        Button { turnOn(c) } label: {
                            Label("Turn on", systemImage: "power").font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                                .padding(.horizontal, 14).padding(.vertical, 10)
                                .background(LinearGradient(colors: [Tw.emerald500, Tw.teal500], startPoint: .leading, endPoint: .trailing),
                                            in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                        .buttonStyle(PressableStyle())
                    }
                    .padding(.horizontal, 14).padding(.vertical, 10)
                    .glass(s, radius: 16)
                }
            }
            .padding(.vertical, 16)
            HStack {
                Spacer()
                GhostButton(title: "Not now", icon: "xmark", action: onDismiss).fixedSize()
                PrimaryButton(title: "Turn all on", icon: "power") { items.forEach(turnOn) }.fixedSize()
            }
        }
    }

    private func turnOn(_ c: ProtectedControl) {
        Task { await store.send(c.deviceId, c.code, .bool(true)) }
    }
}
