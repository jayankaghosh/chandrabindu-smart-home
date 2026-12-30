import SwiftUI

/// What the film or episode is, who made it and who is in it, over the player. One part is open at a time.
struct AboutSheet: View {
    @Environment(\.dismiss) private var dismiss
    let store: TheatreStore
    let card: DriveCard
    @State private var about: About?
    /// Nil while it loads.
    @State private var note: String?
    @State private var open: About.Part?

    var body: some View {
        NavigationStack {
            Group {
                if let about { list(about) }
                else if let note { Text(note).foregroundStyle(Stage.soft).multilineTextAlignment(.center).padding(24) }
                else { ProgressView().controlSize(.large) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .navigationTitle("About \(card.title)").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } } }
        }
        .foregroundStyle(.white)
        .preferredColorScheme(.dark)
        .task {
            do {
                let a = try await store.home.drive?.about(card.entry.path)
                if let a, !a.isBare { open = a.parts.first; about = a } else { note = "Nothing more is known about this one yet." }
            } catch { note = "The hub didn't answer. Open About again to try once more." }
        }
    }

    private func list(_ a: About) -> some View {
        List {
            ForEach(a.parts, id: \.self) { part in
                Section {
                    DisclosureGroup(part.rawValue, isExpanded: Binding { open == part } set: { open = $0 ? part : nil }) { inside(part, a) }
                        .font(.headline)
                }
            }
        }
        .tint(Stage.soft)
    }

    @ViewBuilder private func inside(_ part: About.Part, _ a: About) -> some View {
        Group {
            switch part {
            case .story:
                VStack(alignment: .leading, spacing: 6) {
                    if !a.madeLine.isEmpty { Text(a.madeLine).font(.subheadline).foregroundStyle(Stage.faint) }
                    if !a.description.isEmpty { Text(a.description) }
                }
            case .cast:
                ForEach(Array(a.cast.enumerated()), id: \.offset) { _, p in
                    HStack(spacing: 12) {
                        FaceView(store: store, path: p.photo)
                        VStack(alignment: .leading) {
                            Text(p.name)
                            if let c = p.character { Text(c).font(.subheadline).foregroundStyle(Stage.faint) }
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            case .trivia:
                ForEach(Array(a.trivia.enumerated()), id: \.offset) { Text($1) }
            }
        }
        .font(.body)
    }
}

/// A person's photo, or a person's icon without one.
private struct FaceView: View {
    @Environment(\.displayScale) private var scale
    let store: TheatreStore
    let path: String?
    @State private var image: UIImage?

    var body: some View {
        Image(systemName: "person.fill").font(.system(size: 22)).foregroundStyle(Stage.faint)
            .frame(width: 52, height: 52).background(Tw.slate800)
            .overlay { if let image { Image(uiImage: image).resizable().scaledToFill() } }
            .clipShape(Circle())
            .accessibilityHidden(true)
            .task {
                guard let path, let url = store.home.drive?.thumbURL(path) else { return }
                image = await TheatrePictures.first(of: [url], maxPixels: 52 * scale * 1.5, from: store.home.drive)?.0
            }
    }
}
