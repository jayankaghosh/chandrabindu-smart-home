import AVFoundation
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
    @State private var downloading: Task<Void, Never>?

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
            downloading?.cancel()
            if let player {
                player.pause()
                // Back to the app's usual session: mixes with other audio, quiet on silent.
                let session = AVAudioSession.sharedInstance()
                try? session.setActive(false, options: .notifyOthersOnDeactivation)
                try? session.setCategory(.ambient, options: .mixWithOthers)
            }
            if let local { try? FileManager.default.removeItem(at: local.deletingLastPathComponent()) }
        }
        .alert("Something went wrong", isPresented: Binding(get: { store.lastError != nil }, set: { if !$0 { store.lastError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: { Text(store.lastError ?? "") }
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
            // Video and audio play even with the silent switch on.
            try? AVAudioSession.sharedInstance().setCategory(.playback)
            try? AVAudioSession.sharedInstance().setActive(true)
            let p = AVPlayer(playerItem: AVPlayerItem(asset: asset))
            player = p
            p.play()
        } else if fetches {
            do {
                // Text shows its first megabyte only, like the web.
                let file = try await drive.fetch(entry.path, name: entry.name, firstBytes: entry.kind == .text ? 1 << 20 : nil)
                // Closed while it was coming: nothing will show or delete it.
                if Task.isCancelled { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()); return }
                local = file
            } catch {
                if !(error is CancellationError) { self.error = UploadTray.message(error) }
            }
        }
    }

    private func download() {
        guard let drive = store.drive else { return }
        preparing = true
        downloading = Task {
            do {
                let f = DriveSharedFile(url: try await drive.fetch(entry.path, name: entry.name, download: true))
                if Task.isCancelled { f.discard() } else { share = f }
            } catch { if !(error is CancellationError) { store.lastError = UploadTray.message(error) } }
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
