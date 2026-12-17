import SwiftUI

// Tailwind colours the web's Sleek theme uses (tailwind.config.ts + defaults),
// so the native screens render the same palette.
extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255,
                  blue: Double(hex & 0xFF) / 255, opacity: alpha)
    }
}

enum Tw {
    static let slate100 = Color(hex: 0xF1F5F9), slate200 = Color(hex: 0xE2E8F0), slate300 = Color(hex: 0xCBD5E1)
    static let slate400 = Color(hex: 0x94A3B8), slate500 = Color(hex: 0x64748B), slate600 = Color(hex: 0x475569)
    static let slate700 = Color(hex: 0x334155), slate800 = Color(hex: 0x1E293B), slate900 = Color(hex: 0x0F172A)
    static let brand400 = Color(hex: 0x818CF8), brand500 = Color(hex: 0x6366F1), brand600 = Color(hex: 0x4F46E5)
    static let amber300 = Color(hex: 0xFCD34D), amber400 = Color(hex: 0xFBBF24), amber500 = Color(hex: 0xF59E0B), amber600 = Color(hex: 0xD97706)
    static let orange500 = Color(hex: 0xF97316)
    static let sky400 = Color(hex: 0x38BDF8), sky500 = Color(hex: 0x0EA5E9)
    static let cyan500 = Color(hex: 0x06B6D4)
    static let emerald400 = Color(hex: 0x34D399), emerald500 = Color(hex: 0x10B981), emerald600 = Color(hex: 0x059669)
    static let teal500 = Color(hex: 0x14B8A6)
    static let rose400 = Color(hex: 0xFB7185), rose500 = Color(hex: 0xF43F5E), rose600 = Color(hex: 0xE11D48)
    static let red500 = Color(hex: 0xEF4444), red600 = Color(hex: 0xDC2626)
    static let pink500 = Color(hex: 0xEC4899), fuchsia500 = Color(hex: 0xD946EF)
    static let indigo400 = Color(hex: 0x818CF8), indigo500 = Color(hex: 0x6366F1), indigo600 = Color(hex: 0x4F46E5)
    static let violet500 = Color(hex: 0x8B5CF6), violet600 = Color(hex: 0x7C3AED), purple600 = Color(hex: 0x9333EA)
    static let blue500 = Color(hex: 0x3B82F6), blue600 = Color(hex: 0x2563EB)
}

/// Light/dark tokens (the web's `dark:` variants).
struct Sleek {
    let dark: Bool
    var text: Color { dark ? Color(hex: 0xE7E7EA) : Tw.slate900 }
    var title: Color { dark ? Tw.slate100 : Tw.slate900 }
    var muted: Color { dark ? Tw.slate400 : Tw.slate500 }
    var faint: Color { dark ? Tw.slate500 : Tw.slate400 }
    var glassBg: Color { dark ? .white.opacity(0.06) : .white.opacity(0.45) }
    var glassBorder: Color { dark ? .white.opacity(0.10) : .white.opacity(0.6) }
    var tileOffBg: Color { dark ? .white.opacity(0.05) : .white.opacity(0.40) }
    var tileOffBorder: Color { dark ? .white.opacity(0.10) : .white.opacity(0.55) }
    var iconFg: Color { dark ? Tw.slate300 : Tw.slate700 }
    var chipBg: Color { dark ? .white.opacity(0.06) : .white.opacity(0.5) }
    var fieldBg: Color { dark ? .white.opacity(0.06) : .white.opacity(0.7) }
    var primaryBg: LinearGradient {
        dark ? LinearGradient(colors: [.white, .white], startPoint: .leading, endPoint: .trailing)
             : LinearGradient(colors: [Tw.brand500, Tw.brand400], startPoint: .leading, endPoint: .trailing)
    }
    var primaryFg: Color { dark ? Tw.slate900 : .white }
    var danger: Color { dark ? Tw.rose400 : Tw.rose600 }
}

private struct SleekKey: EnvironmentKey { static let defaultValue = Sleek(dark: false) }
extension EnvironmentValues {
    var sleek: Sleek {
        get { self[SleekKey.self] }
        set { self[SleekKey.self] = newValue }
    }
}

/// Theme choice per device ("system", "light", "dark"), like the web's localStorage "theme".
enum ThemeChoice: String, CaseIterable, Identifiable {
    case system, light, dark
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
    var scheme: ColorScheme? { self == .light ? .light : self == .dark ? .dark : nil }
}

/// A lit tile's gradient and glow per control kind (KIND_ON_GRADIENT in lib/icons.ts).
extension Controls.Kind {
    var gradient: [Color] {
        switch self {
        case .light: return [Tw.amber400, Tw.orange500]
        case .fan: return [Tw.sky400, Tw.cyan500]
        case .socket: return [Tw.emerald400, Tw.teal500]
        case .lock: return [Tw.rose400, Tw.pink500]
        case .power: return [Tw.indigo400, Tw.violet500]
        }
    }
    var glow: Color { gradient[0] }
}

// MARK: - Surfaces

extension View {
    /// `.card`: the frosted glass surface.
    func glass(_ s: Sleek, radius: CGFloat = 24, bg: Color? = nil) -> some View {
        background(RoundedRectangle(cornerRadius: radius, style: .continuous).fill(bg ?? s.glassBg))
            .background(.ultraThinMaterial.opacity(s.dark ? 0.35 : 0.6), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(s.glassBorder, lineWidth: 1))
    }
}

/// Framer's `whileTap` scale.
struct PressableStyle: ButtonStyle {
    var scale: CGFloat = 0.96
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? scale : 1)
            .animation(.spring(response: 0.25, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

/// `.btn-primary`.
struct PrimaryButton: View {
    @Environment(\.sleek) private var s
    let title: String
    var icon: String?
    var busy = false
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if busy { ProgressView().tint(s.primaryFg) } else if let icon { Image(systemName: icon) }
                Text(title).fontWeight(.semibold)
            }
            .foregroundStyle(s.primaryFg)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(s.primaryBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .shadow(color: s.dark ? .clear : Tw.brand500.opacity(0.45), radius: 12, y: 6)
            .opacity(enabled ? 1 : 0.5)
        }
        .buttonStyle(PressableStyle())
        .disabled(!enabled || busy)
    }
}

/// `.btn-ghost`.
struct GhostButton: View {
    @Environment(\.sleek) private var s
    let title: String
    var icon: String?
    var role: ButtonRole?
    let action: () -> Void

    var body: some View {
        Button(role: role, action: action) {
            HStack(spacing: 8) {
                if let icon { Image(systemName: icon) }
                Text(title).fontWeight(.medium)
            }
            .foregroundStyle(role == .destructive ? s.danger : (s.dark ? Tw.slate200 : Tw.slate700))
            .padding(.horizontal, 16).frame(minHeight: 44)
            .glass(s, radius: 12)
        }
        .buttonStyle(PressableStyle())
    }
}

/// `.icon-btn`.
struct IconButton: View {
    @Environment(\.sleek) private var s
    let symbol: String
    let label: String
    var big = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: symbol)
                .font(.system(size: big ? 20 : 15, weight: .medium))
                .foregroundStyle(s.iconFg)
                .frame(width: big ? 48 : 40, height: big ? 48 : 40)
                .glass(s, radius: big ? 16 : 12)
        }
        .buttonStyle(PressableStyle(scale: 0.92))
        .accessibilityLabel(label)
    }
}

/// `.field`: a text input on glass.
struct SleekField: View {
    @Environment(\.sleek) private var s
    let placeholder: String
    @Binding var text: String
    var symbol: String?
    var secure = false

    var body: some View {
        HStack(spacing: 10) {
            if let symbol { Image(systemName: symbol).foregroundStyle(s.faint).frame(width: 18) }
            Group {
                if secure { SecureField(placeholder, text: $text) }
                else { TextField(placeholder, text: $text) }
            }
            .foregroundStyle(s.text)
        }
        .padding(.horizontal, 14).frame(minHeight: 50)
        .background(s.fieldBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(s.glassBorder))
    }
}
