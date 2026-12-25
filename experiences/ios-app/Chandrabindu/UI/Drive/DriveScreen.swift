import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

private let kinds: [(String, String)] = [("all", "All"), ("folder", "Folders"), ("image", "Images"), ("video", "Video"),
                                         ("audio", "Audio"), ("pdf", "PDF"), ("text", "Text"), ("other", "Other")]
private let sorts: [(String, String)] = [("name", "Name"), ("date", "Date"), ("size", "Size"), ("type", "Type")]
private let page = 60

extension DriveKind {
    var symbol: String {
        switch self {
        case .folder: return "folder.fill"
        case .image: return "photo"
        case .video: return "film"
        case .audio: return "music.note"
        case .pdf, .text: return "doc.text"
        case .other: return "doc"
        }
    }
}

/// A downloaded file waiting in the share sheet (Save to Files, Save to Photos, AirDrop...).
struct DriveSharedFile: Identifiable {
    let url: URL
    var id: URL { url }
    /// Each download sits in a temp folder of its own; drop it when the sheet closes.
    func discard() { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
}

/// Home Drive: My Drive, what others share, and Theatre, on the home Wi-Fi only (components/drive/DriveBrowser.tsx).
struct DriveScreen: View {
    @Environment(\.sleek) private var s
    let store: HomeStore
    let nav: NavStack
    var reloads = 0
    /// The folder this level shows; opening one pushes a new level, so Back goes up.
    let path: String

    @State private var scope: String
    @State private var kind = "all"
    @State private var sort = "name"
    @State private var asc = true
    @AppStorage("drive-view") private var view = "grid"
    @State private var q = ""
    @State private var dq = ""
    @State private var data: DriveList?
    @State private var error: DriveError?
    @State private var loading = true
    @State private var tick = 0
    @State private var limit = page
    @State private var waited = false
    @State private var viewer: DriveEntry?
    @State private var share: DriveSharedFile?
    @State private var preparing: String?
    @State private var downloading: Task<Void, Never>?
    // Name prompt: new folder (target nil) or rename.
    @State private var naming = false
    @State private var nameTarget: DriveEntry?
    @State private var nameText = ""
    @State private var moving: DriveEntry?
    @State private var deleting: DriveEntry?
    @State private var picking = false
    @State private var photos = false
    @State private var photoItems: [PhotosPickerItem] = []

    init(store: HomeStore, nav: NavStack, reloads: Int = 0, scope: String = "mine", path: String = "") {
        self.store = store; self.nav = nav; self.reloads = reloads; self.path = path
        _scope = State(initialValue: scope)
    }

    private var grid: Bool { view != "list" }
    private var here: String { data?.path ?? path }
    private var rootLabel: String { DriveRules.scopes.first { $0.id == scope }?.label ?? "" }
    private var uploads: DriveUploads { store.driveUploads }

    private struct LoadKey: Hashable {
        var scope, path, kind, sort: String
        var asc: Bool
        var q: String
        var tick, finished, reloads: Int
        var lan: URL?
    }

    private var key: LoadKey {
        LoadKey(scope: scope, path: path, kind: kind, sort: sort, asc: asc, q: dq, tick: tick, finished: uploads.finished, reloads: reloads, lan: store.lanBase)
    }

    var body: some View {
        Group {
            if store.lanBase == nil {
                if waited { note("wifi.slash", driveLanOnly) } else { ProgressView().frame(maxWidth: .infinity).padding(.vertical, 60) }
            } else if error?.lanOnly == true {
                note("wifi.slash", driveLanOnly)
            } else if error?.notConnected == true {
                note("externaldrive.badge.xmark", driveNotConnected)
            } else {
                browser
            }
        }
        .task {
            store.driveOpened()
            // Give the home address check a few seconds to answer before saying we're away.
            try? await Task.sleep(for: .seconds(4))
            waited = true
        }
        .task(id: q) {
            try? await Task.sleep(for: .milliseconds(250))
            if !Task.isCancelled { dq = q.trimmingCharacters(in: .whitespaces) }
        }
        .task(id: key) { await load() }
        .onChange(of: q) { _, v in nav.interceptBack = v.isEmpty ? nil : { q = ""; return true } }
        .onDisappear { downloading?.cancel(); nav.interceptBack = nil }
        .sheet(item: $viewer) { DriveViewer(store: store, entry: $0) }
        .sheet(item: $share) { f in
            ShareSheet(items: [f.url]).ignoresSafeArea().presentationDetents([.medium, .large])
                .onDisappear { f.discard() }
        }
        .sheet(item: $moving) { e in
            // Everyone moves within their own folder; admins also to Theatre.
            FolderPickerSheet(store: store, scope: store.isAdmin ? "shared" : "mine",
                              start: here, exclude: e.path) { dir in
                guard let drive = store.drive else { return }
                _ = try await drive.move(e.path, to: dir)
                tick += 1
            }
        }
        .alert(nameTarget == nil ? "New folder" : "Rename", isPresented: $naming) {
            TextField("Name", text: $nameText)
            Button("Cancel", role: .cancel) {}
            Button(nameTarget == nil ? "Create" : "Rename") { submitName() }
        }
        .confirmationDialog(deleting.map { "Delete \($0.name)?" } ?? "", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
                            titleVisibility: .visible, presenting: deleting) { e in
            Button("Delete", role: .destructive) { act { try await $0.delete(e.path) } }
        } message: { e in
            Text((e.kind == .folder ? "This folder and everything in it will be deleted." : "This file will be deleted.") + " This can't be undone.")
        }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.item], allowsMultipleSelection: true) { result in
            guard case .success(let urls) = result, !urls.isEmpty, let drive = store.drive else { return }
            uploads.add(urls.map { PickedUpload(url: $0, scoped: true) }, dir: here, client: drive)
        }
        .photosPicker(isPresented: $photos, selection: $photoItems, matching: .any(of: [.images, .videos]), preferredItemEncoding: .current)
        .onChange(of: photoItems) { _, items in
            guard !items.isEmpty else { return }
            photoItems = []
            addPhotos(items, dir: here)
        }
    }

    // MARK: - Browser

    private var browser: some View {
        VStack(alignment: .leading, spacing: 14) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) { ForEach(DriveRules.scopes, id: \.id) { c in chip(c.label, on: scope == c.id) { switchScope(c.id) } } }
            }
            SleekField(placeholder: "Search \(rootLabel)", text: $q, symbol: "magnifyingglass")
            breadcrumb
            HStack(spacing: 8) {
                Menu {
                    Picker("Sort by", selection: $sort) { ForEach(sorts, id: \.0) { Text($0.1).tag($0.0) } }
                } label: {
                    HStack {
                        Text("Sort by \(sorts.first { $0.0 == sort }?.1 ?? "Name")").foregroundStyle(s.text)
                        Spacer()
                        Image(systemName: "chevron.up.chevron.down").foregroundStyle(s.faint)
                    }
                    .padding(.horizontal, 14).frame(minHeight: 44).glass(s, radius: 12)
                }
                IconButton(symbol: asc ? "arrow.up" : "arrow.down", label: asc ? "Ascending" : "Descending") { asc.toggle() }
                IconButton(symbol: grid ? "list.bullet" : "square.grid.2x2", label: grid ? "List view" : "Grid view") { view = grid ? "list" : "grid" }
            }
            if data?.canWrite == true && dq.isEmpty {
                HStack(spacing: 8) {
                    GhostButton(title: "New folder", icon: "folder.badge.plus") { nameTarget = nil; nameText = ""; naming = true }
                        .frame(maxWidth: .infinity)
                    Menu {
                        Button { photos = true } label: { Label("Photos and videos", systemImage: "photo.on.rectangle") }
                        Button { picking = true } label: { Label("Files", systemImage: "folder") }
                    } label: {
                        Label("Upload", systemImage: "arrow.up.doc").fontWeight(.semibold)
                            .foregroundStyle(s.primaryFg).frame(maxWidth: .infinity, minHeight: 44)
                            .background(s.primaryBg, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
            }
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) { ForEach(kinds, id: \.0) { k in chip(k.1, on: kind == k.0) { kind = k.0 } } }
            }
            UploadTrayView(uploads: uploads)
            if let error { Text(error.message).font(.subheadline).foregroundStyle(s.danger) }
            if let preparing { Label("Getting \(preparing)…", systemImage: "arrow.down.circle").font(.subheadline).foregroundStyle(s.muted) }
            entries
        }
    }

    @ViewBuilder private var entries: some View {
        let all = data?.entries ?? []
        if loading && data == nil {
            ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
        } else if all.isEmpty && !loading {
            Text(!dq.isEmpty ? "Nothing found" : scope == "others" && path.isEmpty ? "Nobody has shared anything yet" : "This folder is empty").font(.subheadline).foregroundStyle(s.muted)
                .frame(maxWidth: .infinity).padding(.vertical, 40)
        }
        let shown = Array(all.prefix(limit))
        if grid {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 12)], spacing: 12) {
                ForEach(shown) { cell($0) }
            }
        } else {
            LazyVStack(spacing: 6) { ForEach(shown) { cell($0) } }
        }
        if all.count > limit { GhostButton(title: "Show more") { limit += page }.frame(maxWidth: .infinity) }
    }

    private var breadcrumb: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                Button(rootLabel) { q = ""; nav.driveJump(scope: scope, to: "") }.font(.subheadline.weight(.semibold)).foregroundStyle(s.title)
                ForEach(DriveRules.crumbs(path: here, scope: scope), id: \.path) { c in
                    Image(systemName: "chevron.right").font(.caption).foregroundStyle(s.faint)
                    Button(c.name) { q = ""; nav.driveJump(scope: scope, to: c.path) }.font(.subheadline).foregroundStyle(s.muted).lineLimit(1)
                }
            }
            .padding(.vertical, 6)
        }
        .accessibilityLabel("Folder")
    }

    private func cell(_ e: DriveEntry) -> some View {
        let canModify = DriveRules.canModify(e, username: store.username, isAdmin: store.isAdmin)
        let sub = (e.kind == .folder ? "Folder" : DriveRules.size(e.size)) + " · "
            + Date(timeIntervalSince1970: e.mtime / 1000).formatted(date: .abbreviated, time: .omitted)
            + (!dq.isEmpty && !e.parent.isEmpty ? " · \(e.parent)" : "")
        let label = VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 6) {
                Text(e.name).font(.subheadline.weight(.medium)).foregroundStyle(s.title).lineLimit(1)
                if e.shared {
                    Text("Shared").font(.caption2.weight(.semibold)).foregroundStyle(s.muted)
                        .padding(.horizontal, 6).padding(.vertical, 1).background(.ultraThinMaterial, in: Capsule())
                }
            }
            Text(sub).font(.caption).foregroundStyle(s.muted).lineLimit(1)
        }
        let menu = Menu {
            Button { open(e) } label: { Label("Open", systemImage: "eye") }
            if e.kind != .folder { Button { download(e) } label: { Label("Download", systemImage: "square.and.arrow.down") } }
            if DriveRules.canShare(e, username: store.username, isAdmin: store.isAdmin) {
                if let via = e.sharedVia {
                    Toggle("Visible to everyone in the house", isOn: .constant(true)).disabled(true)
                    Text("Shared by folder \(via.split(separator: "/").last.map(String.init) ?? via)")
                } else {
                    Toggle("Visible to everyone in the house", isOn: Binding(get: { e.shared }, set: { on in
                        act { try await $0.setShared(path: e.path, on: on) }
                    }))
                }
            }
            if canModify {
                Button { nameTarget = e; nameText = e.name; naming = true } label: { Label("Rename", systemImage: "pencil") }
                Button { moving = e } label: { Label("Move", systemImage: "folder") }
                Button(role: .destructive) { deleting = e } label: { Label("Delete", systemImage: "trash") }
            }
        } label: {
            Image(systemName: "ellipsis").font(.system(size: 15, weight: .semibold)).foregroundStyle(s.iconFg)
                .frame(width: 40, height: 40).contentShape(Rectangle())
        }
        .accessibilityLabel("Actions for \(e.name)")
        return Group {
            if grid {
                VStack(alignment: .leading, spacing: 8) {
                    DriveThumb(store: store, entry: e, side: nil)
                        .overlay(alignment: .topTrailing) { menu.background(.ultraThinMaterial, in: Circle()).padding(4) }
                    label
                }
                .padding(10).glass(s, radius: 20)
            } else {
                HStack(spacing: 12) {
                    DriveThumb(store: store, entry: e, side: 44)
                    label.frame(maxWidth: .infinity, alignment: .leading)
                    menu
                }
                .padding(.horizontal, 10).padding(.vertical, 8).glass(s, radius: 20)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture { open(e) }
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isButton)
    }

    private func chip(_ label: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label).font(.subheadline.weight(.medium))
                .foregroundStyle(on ? (s.dark ? Tw.slate900 : .white) : (s.dark ? Tw.slate200 : Tw.slate700))
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(on ? (s.dark ? Color.white : Tw.brand500) : s.chipBg, in: Capsule())
        }
        .buttonStyle(PressableStyle(scale: 0.95))
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func note(_ symbol: String, _ text: String) -> some View {
        EmptyState(symbol: symbol, title: text)
    }

    // MARK: - Actions

    private func load() async {
        guard let drive = store.drive, store.lanBase != nil else { return }
        loading = true
        // A newer load (scope or folder switch) owns the spinner; don't flash an empty folder.
        defer { if !Task.isCancelled { loading = false } }
        do {
            let d = dq.isEmpty
                ? try await drive.list(scope: scope, path: path, kind: kind, sort: sort, order: asc ? "asc" : "desc")
                : DriveList(entries: try await drive.search(dq, scope: scope, kind: kind), path: path, canWrite: false)
            if Task.isCancelled { return }
            data = d; error = nil; limit = page
        } catch let e as DriveError {
            if !Task.isCancelled { error = e }
        } catch {}
    }

    private func switchScope(_ sc: String) {
        guard sc != scope else { return }
        q = ""; nav.driveRestart(scope: sc)
    }

    private func open(_ e: DriveEntry) {
        if e.kind == .folder { q = ""; nav.push(.driveAt(scope: scope, path: e.path)) } else { viewer = e }
    }

    private func download(_ e: DriveEntry) {
        guard let drive = store.drive, preparing == nil else { return }
        preparing = e.name
        downloading = Task {
            do {
                let f = DriveSharedFile(url: try await drive.fetch(e.path, name: e.name, download: true))
                if Task.isCancelled { f.discard() } else { share = f }
            } catch { if !(error is CancellationError) { store.lastError = UploadTray.message(error) } }
            preparing = nil
        }
    }

    private func submitName() {
        let name = nameText.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return }
        let target = nameTarget, dir = here
        act { drive in
            if let target { _ = try await drive.rename(target.path, to: name) } else { _ = try await drive.folder(in: dir, name: name) }
        }
    }

    /// Run a change, then reload; the hub's refusal shows in the shared alert.
    private func act(_ work: @escaping (DriveClient) async throws -> Void) {
        guard let drive = store.drive else { return }
        Task {
            do { try await work(drive); tick += 1 }
            catch { if !(error is CancellationError) { store.lastError = UploadTray.message(error) } }
        }
    }

    /// Photos come in as files (originals, never whole in memory), copied to temp folders the tray deletes.
    private func addPhotos(_ items: [PhotosPickerItem], dir: String) {
        guard let drive = store.drive else { return }
        Task {
            for item in items {
                do {
                    guard let f = try await item.loadTransferable(type: PickedPhoto.self) else { continue }
                    uploads.add([PickedUpload(url: f.url, temp: true)], dir: dir, client: drive)
                } catch {
                    store.lastError = "Couldn't read a photo from your library."
                }
            }
        }
    }
}

/// A photo or video from the library, as a file of our own.
struct PickedPhoto: Transferable {
    let url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .movie) { try copy($0.file) }
        FileRepresentation(importedContentType: .image) { try copy($0.file) }
    }

    // The picker's file only lives during the callback.
    private static func copy(_ file: URL) throws -> PickedPhoto {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("drive-pick-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let out = dir.appendingPathComponent(file.lastPathComponent)
        do { try FileManager.default.copyItem(at: file, to: out) }
        catch { try? FileManager.default.removeItem(at: dir); throw error }
        return PickedPhoto(url: out)
    }
}

/// Thumbnails, decoded at the size they're drawn and kept in a small memory cache.
enum DriveThumbs {
    static let cache: NSCache<NSString, UIImage> = { let c = NSCache<NSString, UIImage>(); c.countLimit = 300; return c }()

    static func decode(_ data: Data, maxPixels: CGFloat) -> UIImage? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixels,
        ]
        return CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary).map { UIImage(cgImage: $0) }
    }
}

struct DriveThumb: View {
    @Environment(\.sleek) private var s
    @Environment(\.displayScale) private var scale
    let store: HomeStore
    let entry: DriveEntry
    /// A square of this side, or nil for the grid's full-width strip.
    let side: CGFloat?
    @State private var image: UIImage?

    private var key: NSString { "\(entry.path)|\(entry.mtime)|\(side ?? 0)" as NSString }

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 12, style: .continuous).fill(s.dark ? Color.white.opacity(0.08) : Tw.slate900.opacity(0.05))
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Image(systemName: entry.kind.symbol).font(.system(size: side == nil ? 30 : 18))
                    .foregroundStyle(entry.kind == .folder ? Tw.amber500 : s.muted)
            }
        }
        .frame(width: side, height: side ?? 96)
        .frame(maxWidth: side == nil ? .infinity : nil)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        .task(id: key) {
            guard entry.kind == .image || entry.kind == .video else { return }
            if let hit = DriveThumbs.cache.object(forKey: key) { image = hit; return }
            guard let drive = store.drive, let data = await drive.thumb(entry.path) else { return }
            // The grid strip is at most ~300 points wide.
            let px = (side ?? 300) * scale
            if let img = await Task.detached(operation: { DriveThumbs.decode(data, maxPixels: px) }).value {
                DriveThumbs.cache.setObject(img, forKey: key)
                image = img
            }
        }
    }
}

/// Pick a destination folder to move something into. Starts in `start` and can't enter `exclude`.
struct FolderPickerSheet: View {
    @Environment(\.dismiss) private var dismiss
    let store: HomeStore
    let scope: String
    let start: String
    let exclude: String
    let onPick: (String) async throws -> Void
    @State private var path: String?
    @State private var list: DriveList?
    @State private var error: String?
    @State private var busy = false

    private var here: String { path ?? start }
    private var dirs: [DriveEntry]? { list?.entries.filter { $0.path != exclude } }
    /// My Drive ends at the person's own folder, Drive/<person>.
    private var up: String? {
        let above = here.split(separator: "/").dropLast()
        return !here.isEmpty && (scope == "shared" || above.count > 1) ? above.joined(separator: "/") : nil
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    if let up { Button { path = up } label: { Label("Up", systemImage: "chevron.left") } }
                    if let error { Text(error).foregroundStyle(.red) }
                    if dirs == nil && error == nil { ProgressView() }
                    ForEach(dirs ?? []) { d in
                        Button { path = d.path } label: { Label(d.name, systemImage: "folder.fill") }
                    }
                    if dirs?.isEmpty == true { Text("No folders here").foregroundStyle(.secondary) }
                } header: { Text("/" + here).textCase(nil).lineLimit(1) }
            }
            .navigationTitle("Move to")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Move here") {
                        busy = true; error = nil
                        Task {
                            do { try await onPick(here); dismiss() }
                            catch { self.error = UploadTray.message(error); busy = false }
                        }
                    }
                    .disabled(busy || list?.canWrite != true)
                }
            }
            .task(id: here) {
                list = nil; error = nil
                do { list = try await store.drive?.list(scope: scope, path: here, kind: "folder") }
                catch { self.error = UploadTray.message(error) }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
