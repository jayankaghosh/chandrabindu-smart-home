import SwiftUI

/// The first screen once signed in: Home Control or Drive, like the TV apps'.
struct StartView: View {
    @Environment(\.sleek) private var s
    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.verticalSizeClass) private var height
    let router: AppRouter
    let store: HomeStore

    var body: some View {
        let beside = width == .regular || height == .compact
        ScrollView {
            VStack(spacing: 32) {
                HStack(spacing: 16) {
                    Image("Logo").resizable().scaledToFill().frame(width: 56, height: 56)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .accessibilityHidden(true)
                    Text(store.houseName).font(.system(size: 30, weight: .semibold)).foregroundStyle(s.title).lineLimit(2).minimumScaleFactor(0.7)
                        .accessibilityAddTraits(.isHeader)
                }
                (beside ? AnyLayout(HStackLayout(spacing: 20)) : AnyLayout(VStackLayout(spacing: 20))) {
                    choice("house.fill", "Home Control", "Rooms, favourites, routines and the rest of the house") { router.side = .house }
                    choice("externaldrive.fill", "Drive", driveNote, on: store.driveEnabled == true) { router.side = .theatre }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            .padding(20)
            .frame(maxWidth: 860).frame(maxWidth: .infinity)
            .containerRelativeFrame(.vertical, alignment: .center) { h, _ in h }
        }
        .scrollBounceBehavior(.basedOnSize)
        .task(id: store.driveEnabled == nil) {
            // Until the hub has said whether there is a drive.
            while store.driveEnabled == nil, !Task.isCancelled {
                try? await Task.sleep(for: .seconds(3))
                if !Task.isCancelled, store.driveEnabled == nil { await store.checkDrive() }
            }
        }
    }

    private var driveNote: String {
        switch store.driveEnabled {
        case true?: return "Films, series and your files"
        case false?: return "The drive isn't set up on this hub"
        case nil: return "Checking the drive"
        }
    }

    private func choice(_ symbol: String, _ title: String, _ note: String, on: Bool = true, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 6) {
                Image(systemName: symbol).font(.system(size: 38, weight: .semibold)).foregroundStyle(s.dark ? .white : Tw.brand500)
                Spacer(minLength: 24)
                Text(title).font(.system(size: 24, weight: .semibold)).foregroundStyle(s.title)
                Text(note).font(.subheadline).foregroundStyle(s.muted).multilineTextAlignment(.leading)
            }
            .padding(26)
            .frame(maxWidth: .infinity, minHeight: 176, alignment: .leading)
            .glass(s)
            .opacity(on ? 1 : 0.5)
        }
        .buttonStyle(PressableStyle(scale: 0.97))
        .disabled(!on)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(title). \(note)")
        .accessibilityAddTraits(.isButton)
    }
}
