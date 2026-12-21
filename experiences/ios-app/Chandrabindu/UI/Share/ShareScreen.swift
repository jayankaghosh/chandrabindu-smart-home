import Photos
import PhotosUI
import SwiftUI

/// Nearby Share: send files straight to another device in the house (components/share/NearbyShare.tsx).
struct ShareScreen: View {
    @Environment(\.sleek) private var s
    @Environment(\.scenePhase) private var scenePhase
    let store: HomeStore
    @State private var session: ShareSession?
    @State private var waited = false
    @State private var picking = false
    @State private var photos = false
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var moving: ShareFile?

    var body: some View {
        Group {
            if let session, !session.offLan {
                content(session)
            } else if waited || session?.offLan == true {
                EmptyState(symbol: "wifi.slash", title: "Only available on the home Wi-Fi")
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 60)
            }
        }
        .task {
            store.refreshLan()
            // Give the home address check a few seconds before saying we're away.
            try? await Task.sleep(for: .seconds(4))
            waited = true
        }
        .task(id: store.lanBase) {
            // Requests go only to the probed LAN address; one session per visit.
            if session == nil, let base = store.lanBase { session = ShareSession(client: ShareClient(base: base, token: store.client?.token)) }
        }
        .onDisappear { session?.leave() }
        .onChange(of: scenePhase) { _, phase in session?.scene(background: phase == .background) }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
            if case .success(let urls) = result { session?.add(files: urls) }
        }
        .photosPicker(isPresented: $photos, selection: $photoItems, matching: .any(of: [.images, .videos]), preferredItemEncoding: .current)
        .onChange(of: photoItems) { _, items in
            guard !items.isEmpty else { return }
            photoItems = []
            Task {
                for item in items {
                    // Originals as files, never whole in memory.
                    if let f = try? await item.loadTransferable(type: PickedPhoto.self) { session?.add(files: [f.url]) }
                    else { store.lastError = "Couldn't read a photo from your library." }
                }
            }
        }
        .fileMover(isPresented: Binding(get: { moving != nil }, set: { if !$0 { moving = nil } }), file: moving?.saved) { result in
            if case .success = result, let id = moving?.id { session?.movedOut(id) }
            moving = nil
        }
    }

    @ViewBuilder private func content(_ x: ShareSession) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            if let p = x.partner {
                connected(x, p)
            } else if x.me == nil {
                HStack(spacing: 12) {
                    modeButton("Send", "arrow.up.circle.fill") { x.start(role: .send) }
                    modeButton("Receive", "arrow.down.circle.fill") { x.start(role: .receive) }
                }
                .disabled(x.starting)
                if x.starting { ProgressView().frame(maxWidth: .infinity) }
            } else if x.role == .receive {
                receiving(x)
            } else {
                sending(x)
            }
            if let n = x.notice { Text(n).font(.subheadline).foregroundStyle(s.muted) }
            if !x.files.isEmpty {
                VStack(spacing: 10) { ForEach(x.files) { row(x, $0) } }
                    .padding(12).glass(s, radius: 20)
            }
        }
    }

    private func modeButton(_ title: String, _ symbol: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 10) {
                Image(systemName: symbol).font(.system(size: 34, weight: .semibold)).foregroundStyle(Tw.teal500)
                Text(title).font(.headline).foregroundStyle(s.title)
            }
            .frame(maxWidth: .infinity, minHeight: 130).glass(s, radius: 24)
        }
        .buttonStyle(PressableStyle())
    }

    @ViewBuilder private func receiving(_ x: ShareSession) -> some View {
        if x.requests.isEmpty {
            EmptyState(symbol: "dot.radiowaves.left.and.right", title: "Waiting for someone to send", detail: "Visible as \(x.me?.name ?? "")", tint: Tw.teal500)
        }
        ForEach(x.requests) { r in
            VStack(alignment: .leading, spacing: 12) {
                Label("\(r.name) wants to send you files", systemImage: deviceSymbol(r.device)).font(.headline).foregroundStyle(s.title)
                HStack(spacing: 10) {
                    GhostButton(title: "Decline") { x.answer(r.peerId, accept: false) }.frame(maxWidth: .infinity)
                    PrimaryButton(title: "Accept") { x.answer(r.peerId, accept: true) }
                }
            }
            .padding(16).glass(s, radius: 20)
        }
    }

    @ViewBuilder private func sending(_ x: ShareSession) -> some View {
        if let w = x.waitingFor {
            HStack(spacing: 10) {
                ProgressView()
                Text("Waiting for \(w.name) to accept").font(.subheadline).foregroundStyle(s.text)
            }
            .padding(16).frame(maxWidth: .infinity, alignment: .leading).glass(s, radius: 20)
        }
        if x.peers.isEmpty {
            EmptyState(symbol: "magnifyingglass", title: "Looking for devices. Ask the other person to open Nearby Share and tap Receive.")
        }
        ForEach(x.peers) { p in
            Button { x.request(p.peerId) } label: {
                HStack(spacing: 12) {
                    Image(systemName: deviceSymbol(p.device)).font(.title3).foregroundStyle(Tw.teal500).frame(width: 36)
                    Text(p.name).font(.body.weight(.medium)).foregroundStyle(s.title)
                    if p.guest {
                        Text("Guest").font(.caption.weight(.semibold)).foregroundStyle(s.muted)
                            .padding(.horizontal, 8).padding(.vertical, 3).background(s.chipBg, in: Capsule())
                    }
                    Spacer()
                    Image(systemName: "chevron.right").foregroundStyle(s.faint)
                }
                .padding(14).glass(s, radius: 18)
            }
            .buttonStyle(PressableStyle())
            .disabled(x.waitingFor != nil)
        }
    }

    @ViewBuilder private func connected(_ x: ShareSession, _ p: SharePeer) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Connected to \(p.name)", systemImage: deviceSymbol(p.device)).font(.headline).foregroundStyle(s.title)
            if x.relay {
                Label("Sending through the hub (slower)", systemImage: "arrow.triangle.2.circlepath").font(.subheadline).foregroundStyle(Tw.amber600)
            }
            Text("Keep Nearby Share open until the files finish. iPhone pauses it in the background.").font(.footnote).foregroundStyle(s.muted)
            HStack(spacing: 10) {
                if x.role == .send {
                    Menu {
                        Button { photos = true } label: { Label("Photos and videos", systemImage: "photo.on.rectangle") }
                        Button { picking = true } label: { Label("Files", systemImage: "folder") }
                    } label: {
                        Label("Add files", systemImage: "plus").fontWeight(.semibold)
                            .foregroundStyle(s.primaryFg).frame(maxWidth: .infinity, minHeight: 44)
                            .background(s.primaryBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
                GhostButton(title: "Close connection", role: .destructive) { x.close() }.frame(maxWidth: .infinity)
            }
        }
        .padding(16).glass(s, radius: 20)
    }

    private func row(_ x: ShareSession, _ f: ShareFile) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                Image(systemName: f.outgoing ? "arrow.up" : "arrow.down").font(.caption.weight(.bold)).foregroundStyle(s.faint)
                Text(f.name).font(.footnote).foregroundStyle(s.text).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading)
                Text(status(f)).font(.caption).foregroundStyle(f.status == .failed ? s.danger : s.muted)
                if f.unfinished {
                    Button { x.cancel(f.id) } label: { Image(systemName: "xmark").font(.footnote.weight(.semibold)).foregroundStyle(s.muted).frame(width: 28, height: 28) }
                        .accessibilityLabel("Cancel \(f.name)")
                }
            }
            if f.status == .active {
                ProgressView(value: f.size > 0 ? min(1, Double(f.bytes) / Double(f.size)) : 1).tint(Tw.teal500)
            }
            if let n = f.note { Text(n).font(.caption).foregroundStyle(f.status == .failed ? s.danger : s.muted) }
            if f.status == .done, !f.outgoing, let url = f.saved {
                HStack(spacing: 8) {
                    GhostButton(title: "Save to Files", icon: "folder") { moving = f }
                    if f.isMedia {
                        GhostButton(title: "Save to Photos", icon: "photo") { saveToPhotos(x, f, url) }
                    }
                }
                .font(.footnote)
            }
        }
    }

    private func status(_ f: ShareFile) -> String {
        switch f.status {
        case .waiting: return "Waiting"
        case .active:
            let pct = f.size > 0 ? Int(Double(f.bytes) * 100 / Double(f.size)) : 100
            return "\(pct)% · \(DriveRules.size(f.speed))/s"
        case .done: return "Done"
        case .cancelled: return "Cancelled"
        case .failed: return "Failed"
        }
    }

    private func deviceSymbol(_ device: String) -> String {
        device == "phone" ? "iphone" : device == "tablet" ? "ipad" : "laptopcomputer"
    }

    /// Add-only access: we never read the library.
    private func saveToPhotos(_ x: ShareSession, _ f: ShareFile, _ url: URL) {
        Task {
            guard await PHPhotoLibrary.requestAuthorization(for: .addOnly) == .authorized else {
                x.setNote(f.id, "Allow Chandrabindu to add photos in Settings."); return
            }
            do {
                try await PHPhotoLibrary.shared().performChanges {
                    if f.mime.hasPrefix("video/") { PHAssetChangeRequest.creationRequestForAssetFromVideo(atFileURL: url) }
                    else { PHAssetChangeRequest.creationRequestForAssetFromImage(atFileURL: url) }
                }
                x.setNote(f.id, "Saved to Photos")
            } catch {
                x.setNote(f.id, "Couldn't save to Photos.")
            }
        }
    }
}
