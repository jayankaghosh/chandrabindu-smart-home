import SwiftUI

/// Shown on a cold launch until the saved hub has been checked.
struct SplashView: View {
    @Environment(\.sleek) private var s
    @State private var appeared = false

    var body: some View {
        VStack(spacing: 18) {
            Image("Logo").resizable().scaledToFill()
                .frame(width: 96, height: 96)
                .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
                .shadow(color: .black.opacity(0.25), radius: 18, y: 10)
                .scaleEffect(appeared ? 1 : 0.85)
            Text("Chandrabindu").font(.system(size: 28, weight: .semibold, design: .rounded)).foregroundStyle(s.title)
            ProgressView().tint(s.muted).padding(.top, 6)
        }
        .opacity(appeared ? 1 : 0)
        .onAppear { withAnimation(.spring(response: 0.6, dampingFraction: 0.7)) { appeared = true } }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Chandrabindu, connecting to your home")
    }
}
