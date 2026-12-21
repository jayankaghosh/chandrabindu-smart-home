import AVKit
import PDFKit
import QuickLook
import SwiftUI

/// Opens one file (components/drive/DriveViewer.tsx). Video and audio stream with the token in
/// the request header; PDFs, images and text are fetched to a temp file first, deleted on close.
struct DriveViewer: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.sleek) private var s
    let store: HomeStore
    let entry: DriveEntry
    @State private var player: AVPlayer?
    @State private var local: URL?
    @State private var error: String?
    @State private var share: DriveSharedFile?
    @State private var preparing = false

    private var streams: Bool { entry.kind == .video || entry.kind == .audio }
    private var fetches: Bool { [.image, .pdf, .text].contains(entry.kind) }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                content.frame(maxWidth: .infinity, maxHeight: .infinity)
                Text("\(DriveRules.size(entry.size)) · \(Date(timeIntervalSince1970: entry.mtime / 1000).formatted(date: .abbreviated, time: .shortened)) · \(entry.owner == "house" ? "House" : entry.owner)")
                    .font(.caption).foregroundStyle(.secondary).padding(10)
            }
            .navigationTitle(entry.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Done") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    if preparing { ProgressView() } else {
                        Button { download() } label: { Image(systemName: "square.and.arrow.down") }.accessibilityLabel("Download")
                    }
                }
            }
        }
        .task { await prepare() }
        .onDisappear {
            player?.pause()
            if let local { try? FileManager.default.removeItem(at: local.deletingLastPathComponent()) }
        }
        .sheet(item: $share) { f in
            ShareSheet(items: [f.url]).ignoresSafeArea().presentationDetents([.medium, .large]).onDisappear { f.discard() }
        }
    }

    @ViewBuilder private var content: some View {
        if let error {
            EmptyState(symbol: "exclamationmark.triangle", title: error)
        } else if let player {
            VideoPlayer(player: player)
        } else if let local {
            if entry.kind == .pdf { PDFKitView(url: local) } else { QuickLookView(url: local) }
        } else if streams || fetches {
            ProgressView()
        } else {
            Text("No preview for this kind of file.").font(.subheadline).foregroundStyle(.secondary)
        }
    }

    private func prepare() async {
        guard let drive = store.drive else { error = driveLanOnly; return }
        if streams {
            guard let asset = drive.mediaAsset(entry.path) else { error = driveLanOnly; return }
            let p = AVPlayer(playerItem: AVPlayerItem(asset: asset))
            player = p
            p.play()
        } else if fetches {
            do {
                // Text shows its first megabyte only, like the web.
                local = try await drive.fetch(entry.path, name: entry.name, firstBytes: entry.kind == .text ? 1 << 20 : nil)
            } catch {
                if !(error is CancellationError) { self.error = UploadTray.message(error) }
            }
        }
    }

    private func download() {
        guard let drive = store.drive else { return }
        preparing = true
        Task {
            do { share = DriveSharedFile(url: try await drive.fetch(entry.path, name: entry.name, download: true)) }
            catch { if !(error is CancellationError) { self.error = UploadTray.message(error) } }
            preparing = false
        }
    }
}

struct PDFKitView: UIViewRepresentable {
    let url: URL
    func makeUIView(context: Context) -> PDFView {
        let v = PDFView()
        v.autoScales = true
        v.document = PDFDocument(url: url)
        return v
    }
    func updateUIView(_ v: PDFView, context: Context) {}
}

/// Images (with pinch zoom) and text.
struct QuickLookView: UIViewControllerRepresentable {
    let url: URL
    func makeCoordinator() -> Source { Source(url: url) }
    func makeUIViewController(context: Context) -> QLPreviewController {
        let c = QLPreviewController()
        c.dataSource = context.coordinator
        return c
    }
    func updateUIViewController(_ c: QLPreviewController, context: Context) {}

    final class Source: NSObject, QLPreviewControllerDataSource {
        let url: URL
        init(url: URL) { self.url = url }
        func numberOfPreviewItems(in controller: QLPreviewController) -> Int { 1 }
        func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { url as NSURL }
    }
}
