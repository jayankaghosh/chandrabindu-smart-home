import SwiftUI

/// Files on their way up, with per-file progress and cancel (components/drive/UploadTray.tsx).
struct UploadTrayView: View {
    @Environment(\.sleek) private var s
    let uploads: DriveUploads

    var body: some View {
        let items = uploads.items
        if !items.isEmpty {
            let busy = UploadTray.busy(items)
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(busy ? "Uploading" : "Uploads").font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                    Spacer()
                    if !busy { Button("Clear") { uploads.clearFinished() }.font(.footnote).foregroundStyle(s.muted) }
                }
                ForEach(items) { i in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 8) {
                            Text(i.name).font(.footnote).foregroundStyle(s.text).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                            switch i.status {
                            case .done: Image(systemName: "checkmark").foregroundStyle(Tw.emerald500).accessibilityLabel("Uploaded")
                            case .failed: Image(systemName: "exclamationmark.circle").foregroundStyle(Tw.red500).accessibilityLabel("Failed")
                            case .cancelled: Text("Cancelled").font(.caption).foregroundStyle(s.faint)
                            case .queued, .uploading:
                                Button { uploads.cancel(i.id) } label: { Image(systemName: "xmark").font(.footnote.weight(.semibold)).foregroundStyle(s.muted).frame(width: 28, height: 28) }
                                    .accessibilityLabel("Cancel \(i.name)")
                            }
                        }
                        if i.status == .uploading {
                            ProgressView(value: i.size > 0 ? min(1, Double(i.loaded) / Double(i.size)) : 1).tint(Tw.brand500)
                        }
                        if i.status == .failed, let e = i.error { Text(e).font(.caption).foregroundStyle(Tw.red500) }
                    }
                }
            }
            .padding(12).glass(s, radius: 20)
        }
    }
}
