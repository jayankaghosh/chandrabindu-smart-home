import SwiftUI
import UniformTypeIdentifiers

extension UTType {
    /// .cnbdu, declared in Info.plist.
    static let cnbdu = UTType(exportedAs: "com.chandrabindu.cnbdu", conformingTo: .json)
}

/// Downloads one routine/automation/shortcut as .cnbdu and opens the share sheet (ItemTransfer.tsx ExportButton).
struct ExportButton: View {
    let rules: RulesStore
    let kind: String
    let id: String
    let name: String
    @State private var file: ExportedFile?
    @State private var busy = false

    struct ExportedFile: Identifiable { let url: URL; var id: URL { url } }

    var body: some View {
        IconButton(symbol: busy ? "hourglass" : "square.and.arrow.up", label: "Export \(name)") {
            busy = true
            Task {
                if let url = await rules.exportItem(kind: kind, id: id) { file = ExportedFile(url: url) }
                busy = false
            }
        }
        .disabled(busy)
        .sheet(item: $file) { ShareSheet(items: [$0.url]).ignoresSafeArea().presentationDetents([.medium, .large]) }
    }
}

/// Picks a .cnbdu file and imports it as a new record, with the hub's notice underneath.
struct ImportButton: View {
    @Environment(\.sleek) private var s
    let rules: RulesStore
    let kind: String
    @State private var picking = false
    @State private var busy = false
    @State private var notice: (text: String, ok: Bool)?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            GhostButton(title: busy ? "Importing…" : "Import", icon: "square.and.arrow.down") { picking = true }
                .disabled(busy)
            if let notice {
                HStack(alignment: .top) {
                    Text(notice.text).font(.subheadline)
                    Spacer()
                    Button { self.notice = nil } label: { Image(systemName: "xmark") }.accessibilityLabel("Dismiss")
                }
                .foregroundStyle(notice.ok ? (s.dark ? Tw.emerald400 : Tw.emerald600) : s.danger)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background((notice.ok ? Tw.emerald500 : Tw.red500).opacity(0.1), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
        }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.cnbdu, .json, .data]) { result in
            guard case .success(let url) = result else { return }
            busy = true
            Task {
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                if let data = try? Data(contentsOf: url) {
                    let r = await rules.importItem(kind: kind, data: data)
                    notice = (r.text, r.ok)
                } else {
                    notice = ("Import failed", false)
                }
                busy = false
            }
        }
    }
}

/// UIActivityViewController for a file (Save to Files, AirDrop, Messages…).
struct ShareSheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: items, applicationActivities: nil) }
    func updateUIViewController(_ vc: UIActivityViewController, context: Context) {}
}
