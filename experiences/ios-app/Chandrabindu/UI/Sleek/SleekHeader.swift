import SwiftUI
import UIKit

/// The sticky top bar: greeting + house name on home, Back / title / Home inside.
struct SleekHeader<Trailing: View>: View {
    @Environment(\.sleek) private var s
    let title: String
    var greeting: String?
    var onBack: (() -> Void)?
    /// The house's logo, on home only: back to the choice of Home Control or Drive.
    var onLogo: (() -> Void)?
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack(spacing: 12) {
            if let onBack {
                IconButton(symbol: "chevron.left", label: "Back", big: true, action: onBack)
            }
            if let onLogo {
                Button(action: onLogo) {
                    Image("Logo").resizable().scaledToFill().frame(width: 44, height: 44)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(PressableStyle(scale: 0.92))
                .accessibilityLabel("Home Control or Drive")
            }
            VStack(alignment: .leading, spacing: 1) {
                if let greeting {
                    Text(greeting.uppercased()).font(.system(size: 11, weight: .semibold)).tracking(0.8).foregroundStyle(s.faint)
                }
                Text(title).font(.system(size: 24, weight: .semibold)).foregroundStyle(s.title).lineLimit(1)
            }
            Spacer(minLength: 8)
            HStack(spacing: 8) { trailing() }
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
        .overlay(alignment: .bottom) { Rectangle().fill(s.glassBorder).frame(height: 1) }
    }
}

/// Sun/moon switch, remembered per device.
struct ThemeToggleButton: View {
    @Environment(\.colorScheme) private var scheme
    @AppStorage("ui-theme") private var theme: ThemeChoice = .system
    var big = false

    var body: some View {
        IconButton(symbol: scheme == .dark ? "sun.max.fill" : "moon.fill", label: "Switch light or dark", big: big) {
            theme = scheme == .dark ? .light : .dark
        }
    }
}

/// Keeps the edge swipe-back working while the system navigation bar is hidden
/// (the Sleek header replaces it).
extension UINavigationController: @retroactive UIGestureRecognizerDelegate {
    override open func viewDidLoad() {
        super.viewDidLoad()
        interactivePopGestureRecognizer?.delegate = self
    }

    public func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        viewControllers.count > 1
    }
}
