import SwiftUI
import PhotosUI

/// Screensaver section (SleekScreensaverSettings.tsx): this device's switch for everyone;
/// admins also set the timing and the shared photos.
struct ScreensaverSettingsView: View {
    @Environment(\.sleek) private var s
    @Bindable var controller: ScreensaverController
    @State private var idleSec = ""
    @State private var imageSec = ""
    @State private var picks: [PhotosPickerItem] = []
    @State private var thumbs: [String: UIImage] = [:]
    @State private var busy = false
    @State private var message: Outcome?
    @State private var photoMessage: Outcome?
    @State private var deleting: String?

    private var home: HomeStore { controller.home }

    var body: some View {
        VStack(spacing: 14) {
            HStack(spacing: 14) {
                Image(systemName: "display").font(.system(size: 20, weight: .semibold)).foregroundStyle(.white)
                    .frame(width: 46, height: 46).background(LinearGradient(colors: [Tw.slate500, Tw.slate400], startPoint: .top, endPoint: .bottom), in: RoundedRectangle(cornerRadius: 14))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Screensaver on this device").font(.headline).foregroundStyle(s.title)
                    Text("Shows a clock and photos after \(controller.config.idleSec)s of no activity.").font(.footnote).foregroundStyle(s.muted)
                }
                Spacer()
                Toggle("", isOn: $controller.enabled).labelsHidden().tint(Tw.emerald500)
            }
            .padding(18).glass(s)

            if home.isAdmin {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .bottom, spacing: 12) {
                        field("Idle before showing (seconds)", $idleSec)
                        field("Seconds per image", $imageSec)
                    }
                    BusyButton(title: "Save timing", busy: busy) { Task { await saveTiming() } }
                    PanelMessage(text: message?.text, ok: message?.ok ?? true)
                }
                .padding(18).glass(s)

                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text("Photos").font(.headline).foregroundStyle(s.title)
                        Spacer()
                        PhotosPicker(selection: $picks, maxSelectionCount: 30, matching: .images) {
                            Label("Add photos", systemImage: "plus").font(.subheadline.weight(.semibold))
                        }
                        .disabled(busy)
                    }
                    PanelMessage(text: photoMessage?.text, ok: photoMessage?.ok ?? true)
                    if controller.config.images.isEmpty {
                        Text("No photos yet. The screensaver shows just the clock.").font(.footnote).foregroundStyle(s.muted)
                    }
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 8)], spacing: 8) {
                        ForEach(controller.config.images, id: \.self) { id in thumb(id) }
                    }
                }
                .padding(18).glass(s)
            }
        }
        .frame(maxWidth: 720).frame(maxWidth: .infinity)
        .task { await controller.load(); syncFields() }
        .onChange(of: picks) { _, items in if !items.isEmpty { Task { await upload(items) } } }
        .confirmationDialog("Delete this photo from the screensaver?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
            Button("Delete", role: .destructive) { if let id = deleting { Task { await delete(id) } } }
        }
    }

    private func field(_ label: String, _ text: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.caption.weight(.medium)).foregroundStyle(s.muted)
            TextField("", text: text).keyboardType(.numberPad)
                .padding(10).background(s.dark ? Color.white.opacity(0.08) : Color.white.opacity(0.7), in: RoundedRectangle(cornerRadius: 10))
        }
    }

    private func thumb(_ id: String) -> some View {
        ZStack(alignment: .topTrailing) {
            Rectangle().fill(.quaternary).frame(height: 96)
                .overlay { if let img = thumbs[id] { Image(uiImage: img).resizable().scaledToFill() } }
                .clipShape(RoundedRectangle(cornerRadius: 12))
            Button { deleting = id } label: {
                Image(systemName: "trash").font(.caption.weight(.bold)).foregroundStyle(.white)
                    .frame(width: 28, height: 28).background(.black.opacity(0.55), in: Circle())
            }
            .padding(6).accessibilityLabel("Delete image")
        }
        .task {
            if thumbs[id] == nil, let client = home.client,
               let (data, _) = try? await client.download("/api/screensaver/images/\(id)") {
                thumbs[id] = UIImage(data: data)?.preparingThumbnail(of: CGSize(width: 240, height: 240))
            }
        }
    }

    private func syncFields() {
        idleSec = String(controller.config.idleSec)
        imageSec = String(controller.config.imageSec ?? 12)
    }

    private func saveTiming() async {
        busy = true; defer { busy = false }
        let err = await send("/api/screensaver", method: "PUT", body: ["idleSec": Int(idleSec) ?? 120, "imageSec": Int(imageSec) ?? 12])
        await controller.load(); syncFields()   // the hub clamps the values
        message = err == nil ? ("Saved", true) : (err!, false)
    }

    private func upload(_ items: [PhotosPickerItem]) async {
        guard let client = home.client else { return }
        busy = true; defer { busy = false; picks = [] }
        var failed: [String] = []
        for item in items {
            guard let raw = try? await item.loadTransferable(type: Data.self) else { failed.append("one photo couldn't be read"); continue }
            let gif = ImageDownscale.isGif(raw)
            let data = gif ? raw : ImageDownscale.jpeg(raw)
            do {
                _ = try await client.upload("/api/screensaver/images", fileField: "file", data: data,
                                            filename: gif ? "photo.gif" : "photo.jpg", mime: gif ? "image/gif" : "image/jpeg")
            } catch {
                home.handleTransport(error)
                failed.append(error.localizedDescription)
            }
        }
        await controller.load()
        photoMessage = failed.isEmpty ? ("Added \(items.count) photo\(items.count == 1 ? "" : "s")", true) : (failed.joined(separator: " "), false)
    }

    /// A screensaver write; nothing else in the house changes, so no house reload.
    private func send(_ path: String, method: String, body: [String: Any]? = nil) async -> String? {
        guard let client = home.client else { return nil }
        do { _ = try await client.send(path, method: method, body: body); return nil }
        catch { home.handleTransport(error); return error.localizedDescription }
    }

    private func delete(_ id: String) async {
        let err = await send("/api/screensaver/images/\(id)", method: "DELETE")
        await controller.load()
        if let err { photoMessage = (err, false) }
    }
}
