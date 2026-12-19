import SwiftUI
import CoreImage.CIFilterBuiltins
import UniformTypeIdentifiers

/// HomeKitSettings.tsx: publish the house to the Home app (the bridge runs in the gateway).
struct AppleHomeView: View {
    let store: HomeStore
    private struct Status: Decodable {
        var running: Bool?; var paired: Bool?; var setupCode: String?; var setupURI: String?
        var rooms: Int?; var controls: Int?; var routines: Int?; var error: String?
    }
    private struct View_: Decodable { var enabled: Bool; var gatewayConfigured: Bool; var gatewayReachable: Bool; var status: Status? }
    @State private var view: View_?
    @State private var busy = false
    @State private var confirmReset = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                if view == nil {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    Toggle("Show this home in Apple Home", isOn: Binding(get: { view?.enabled ?? false }, set: { setEnabled($0) }))
                        .disabled(busy || view?.gatewayConfigured != true)
                }
                if let v = view, !v.gatewayConfigured {
                    Text("Needs the device gateway: it runs the Apple Home bridge. Set GATEWAY_URL for the app.").foregroundStyle(.orange)
                } else if let v = view, !v.gatewayReachable {
                    Text("The device gateway isn't responding.").foregroundStyle(.orange)
                }
                if busy { Text("Working…").foregroundStyle(.secondary) }
                if let v = view, v.enabled, let e = v.status?.error { Text(e).foregroundStyle(.red) }
            } footer: {
                Text("Control the house from the Home app: Control Center, the Lock Screen, widgets, StandBy and Siri. Nothing to install.")
            }
            if let v = view, v.enabled, let s = v.status, s.running == true {
                Section(s.paired == true ? "Added to Apple Home" : "Add it to the Home app") {
                    if let uri = s.setupURI, let qr = Self.qr(uri) {
                        Image(uiImage: qr).interpolation(.none).resizable().scaledToFit()
                            .frame(width: 200, height: 200).frame(maxWidth: .infinity).accessibilityLabel("Apple Home setup code")
                    }
                    if let code = s.setupCode {
                        Text(code).font(.system(.title2, design: .monospaced).weight(.semibold)).frame(maxWidth: .infinity).textSelection(.enabled)
                    }
                    if s.paired == true {
                        Text("To share it, open Home settings and choose Invite People.")
                    } else {
                        Text("In the Home app tap +, then Add Accessory, and scan this code. Tap Add Anyway when it warns that the bridge isn't certified. Each room arrives as one accessory.")
                    }
                    Text("\(s.controls ?? 0) controls in \(s.rooms ?? 0) rooms and \(s.routines ?? 0) routines. Protected controls and locked rooms are left out.")
                        .font(.caption).foregroundStyle(.secondary)
                    Button("Reset pairing", role: .destructive) { confirmReset = true }.disabled(busy)
                }
            }
            if let result { Section { PanelMessage(text: result.text, ok: result.ok) } }
        }
        .task {
            await reload()
            // Like the web: poll while waiting to be paired.
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(4))
                if let v = view, v.enabled, v.status?.running == true, v.status?.paired != true { await reload() }
            }
        }
        .confirmationDialog("Remove this house from Apple Home on every device and make a new setup code?", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Reset pairing", role: .destructive) { reset() }
        }
    }

    private func reload() async { if let v: View_ = await store.load("/api/homekit") { view = v } }

    private func setEnabled(_ on: Bool) {
        guard let client = store.client else { return }
        busy = true
        Task {
            do { view = try await client.call("/api/homekit", method: "PUT", body: ["enabled": on], timeout: 30) }
            catch { result = (error.localizedDescription, false); store.handleTransport(error) }
            busy = false
        }
    }

    private func reset() {
        busy = true
        Task {
            let err = await store.write("/api/homekit/reset", timeout: 30)
            result = err == nil ? ("Pairing reset. Scan the new code to add it again.", true) : (err ?? "Couldn't reset", false)
            await reload(); busy = false
        }
    }

    static func qr(_ text: String) -> UIImage? {
        let f = CIFilter.qrCodeGenerator()
        f.message = Data(text.utf8)
        guard let out = f.outputImage?.transformed(by: .init(scaleX: 10, y: 10)),
              let cg = CIContext().createCGImage(out, from: out.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}

/// Settings.tsx "Backup & restore": a full .cnbdu of the hub's state (with secrets).
struct BackupRestoreView: View {
    let store: HomeStore
    private struct Restored: Decodable { var restored: Int? }
    @State private var file: ExportButton.ExportedFile?
    @State private var busy = false
    @State private var picking = false
    @State private var pending: URL?
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                BusyButton(title: "Download backup", busy: busy, action: backup)
                Button("Restore…") { picking = true }.disabled(busy)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            } footer: {
                Text("A full backup holds password hashes and device keys: keep it like a password. Restoring overwrites everything on the hub and may sign everyone out.")
            }
        }
        .sheet(item: $file) { ShareSheet(items: [$0.url]).ignoresSafeArea().presentationDetents([.medium, .large]) }
        .fileImporter(isPresented: $picking, allowedContentTypes: [.cnbdu, .json, .data]) { r in
            if case .success(let url) = r { pending = url }
        }
        .confirmationDialog("Restore this backup? It overwrites current settings, devices, automations and secrets, and may sign everyone out.",
                            isPresented: Binding(get: { pending != nil }, set: { if !$0 { pending = nil } }), titleVisibility: .visible, presenting: pending) { url in
            Button("Restore", role: .destructive) { restore(url) }
        }
    }

    private func backup() {
        guard let client = store.client else { return }
        busy = true
        Task {
            do {
                let (data, name) = try await client.download("/api/backup")
                let url = FileManager.default.temporaryDirectory.appendingPathComponent(name ?? "backup.cnbdu")
                try data.write(to: url, options: [.atomic, .completeFileProtection])
                file = .init(url: url)
            } catch { result = (error.localizedDescription, false); store.handleTransport(error) }
            busy = false
        }
    }

    private func restore(_ url: URL) {
        guard let client = store.client else { return }
        busy = true
        Task {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            do {
                let data = try Data(contentsOf: url)
                let raw = try await client.upload("/api/restore", fileField: "file", data: data, filename: url.lastPathComponent, mime: "application/octet-stream")
                let n = (try? JSONDecoder().decode(Restored.self, from: raw))?.restored ?? 0
                result = ("Restored \(n) file(s). Reloading…", true)
                await store.refresh()
            } catch { result = (error.localizedDescription, false); store.handleTransport(error) }
            busy = false
        }
    }
}

/// The stored Tuya credentials (GET /api/credentials), shared by sync and the credentials form.
private struct Creds: Decodable { var hasCreds: Bool; var accessId: String?; var baseUrl: String? }

/// Settings.tsx "Re-sync from cloud".
struct CloudSyncView: View {
    let store: HomeStore
    private struct Synced: Decodable { var rooms: Int; var devices: Int }
    @State private var creds: Creds?
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                BusyButton(title: "Re-sync now", busy: busy, action: sync).disabled(creds?.hasCreds != true)
                if creds?.hasCreds == false { Text("No credentials stored. Add them under Tuya credentials first.").foregroundStyle(.secondary) }
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            } footer: { Text("Pulls devices, rooms and local keys again with the stored credentials. Manual devices and your local edits are kept.") }
        }
        .task { creds = await store.load("/api/credentials") }
    }

    private func sync() {
        guard let client = store.client else { return }
        busy = true
        Task {
            do {
                let r: Synced = try await client.call("/api/sync", timeout: 120)
                result = ("Synced \(r.devices) devices across \(r.rooms) rooms.", true)
                await store.refresh()
            } catch { result = (error.localizedDescription, false); store.handleTransport(error) }
            busy = false
        }
    }
}

/// Settings.tsx "Scan LAN for devices".
struct ScanView: View {
    let store: HomeStore
    private struct Found: Decodable { var found: Int; var matched: Int }
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                BusyButton(title: busy ? "Scanning… (up to a minute)" : "Scan LAN now", busy: busy, action: scan)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            } footer: {
                Text("If devices show as unreachable, your network may block Tuya's discovery broadcast. This scans the Wi-Fi directly and saves the addresses it finds.")
            }
        }
    }

    private func scan() {
        guard let client = store.client else { return }
        busy = true
        Task {
            do {
                let r: Found = try await client.call("/api/scan", timeout: 130)
                result = ("Found \(r.found) Tuya device(s) on the network, matched \(r.matched) to your catalog. They're now reachable directly.", true)
            } catch { result = (error.localizedDescription, false); store.handleTransport(error) }
            busy = false
        }
    }
}

/// Settings.tsx "Tuya credentials": verified against Tuya before they're saved.
struct TuyaCredentialsView: View {
    let store: HomeStore
    static let regions = [("India", "https://openapi.tuyain.com"), ("Central Europe", "https://openapi.tuyaeu.com"),
                          ("Western America", "https://openapi.tuyaus.com"), ("China", "https://openapi.tuyacn.com")]
    @State private var creds: Creds?
    @State private var accessId = ""
    @State private var secret = ""
    @State private var baseUrl = TuyaCredentialsView.regions[0].1
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            if let c = creds, c.hasCreds {
                Section { LabeledContent("Current", value: "\(c.accessId ?? "") at \(c.baseUrl ?? "")") }
            }
            Section {
                TextField("Access ID / Client ID", text: $accessId).textInputAutocapitalization(.never).autocorrectionDisabled()
                SecureField("Access Secret (re-enter to update)", text: $secret)
                Picker("Region", selection: $baseUrl) { ForEach(Self.regions, id: \.1) { Text($0.0).tag($0.1) } }
            }
            Section {
                BusyButton(title: "Verify & save", busy: busy, action: save).disabled(accessId.isEmpty || secret.isEmpty)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
        .task { await reload() }
    }

    private func reload() async {
        creds = await store.load("/api/credentials")
        if let c = creds, c.hasCreds {
            if accessId.isEmpty { accessId = c.accessId ?? "" }
            if let u = c.baseUrl, Self.regions.contains(where: { $0.1 == u }) { baseUrl = u }
        }
    }

    private func save() {
        busy = true
        Task {
            let err = await store.write("/api/credentials", method: "PUT", body: ["accessId": accessId, "accessSecret": secret, "baseUrl": baseUrl], timeout: 40)
            result = err.outcome("Credentials verified and saved.")
            if err == nil { secret = "" }
            await reload(); busy = false
        }
    }
}

/// AiProviderSettings.tsx: OpenRouter or a local Ollama model on the hub, one on/off switch.
struct AiProviderView: View {
    let store: HomeStore
    private typealias Status = AiStatus
    private struct Check: Decodable { var baseUrl: String; var model: String; var reachable: Bool; var installed: Bool; var models: [String]? }
    @State private var status: Status?
    @State private var check: Check?
    @State private var checking = false
    @State private var apiKey = ""
    @State private var model = ""
    @State private var localUrl = ""
    @State private var localModel = ""
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            if let s = status {
                Section {
                    Toggle(isOn: Binding(get: { s.available }, set: { _ in put(["enabled": !s.enabled]) })) {
                        VStack(alignment: .leading) {
                            Text("AI features")
                            Text(!s.isConfigured ? "Add an API key below to enable." : s.enabled ? "On · \(s.activeProvider == "local" ? "local" : "OpenRouter") model \(s.model)" : "Off")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .disabled(!s.isConfigured || busy)
                } footer: { Text("Powers Insights, the Assistant chat and routine ideas, through OpenRouter or a local model on the hub. They all turn off together.") }
                if s.supportsLocal { Section("Provider") {
                    Picker("Provider", selection: Binding(get: { s.activeProvider }, set: { if $0 != s.activeProvider { put(["provider": $0]) } })) {
                        Text("OpenRouter: cloud models, needs an API key").tag("openrouter")
                        Text("Local model: runs on the hub, nothing leaves the house").tag("local")
                    }
                    .pickerStyle(.inline).labelsHidden().disabled(busy)
                } }
                if s.activeProvider == "local" {
                    Section {
                        TextField("Ollama server (http://127.0.0.1:11434)", text: $localUrl).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        TextField("Model (qwen3:1.7b)", text: $localModel).textInputAutocapitalization(.never).autocorrectionDisabled()
                        BusyButton(title: "Save", busy: busy) { put(["localBaseUrl": localUrl, "localModel": localModel], saved: "Saved") }
                            .disabled(localUrl == s.local?.baseUrl && localModel == s.local?.model)
                    } footer: { Text("A local model is private and free, but slower: seconds to a minute per answer.") }
                    Section {
                        HStack {
                            Text(checkText).foregroundStyle(check.map { $0.reachable && $0.installed ? Color.green : .orange } ?? .secondary)
                            Spacer()
                            Button { Task { await runCheck() } } label: { Image(systemName: "arrow.clockwise") }
                                .buttonStyle(.borderless).disabled(checking).accessibilityLabel("Check again")
                        }
                    }
                } else {
                    Section {
                        SecureField(s.hasKey ? "OpenRouter API key (re-enter to change)" : "OpenRouter API key (sk-or-…)", text: $apiKey)
                        TextField("Model (e.g. qwen/qwen3-coder:free)", text: $model).textInputAutocapitalization(.never).autocorrectionDisabled()
                        BusyButton(title: "Save", busy: busy) { put(["apiKey": apiKey, "model": model], saved: "Saved.") }
                            .disabled(apiKey.isEmpty && model.isEmpty)
                    }
                }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
            if let result { Section { PanelMessage(text: result.text, ok: result.ok) } }
        }
        .task { await reload() }
    }

    private var checkText: String {
        guard let c = check, !checking else { return "Checking the local model server…" }
        if !c.reachable { return "Can't reach Ollama at \(c.baseUrl). Install it on the hub with scripts/install-local-llm.sh, or check the address." }
        if !c.installed {
            let have = (c.models ?? []).joined(separator: ", ")
            return "Ollama is running, but \(c.model) isn't installed. On the hub run ollama pull \(c.model)\(have.isEmpty ? "" : " (installed: \(have))")."
        }
        return "Ready: \(c.model) is installed and Ollama is running."
    }

    private func reload() async {
        guard let s: Status = await store.load("/api/insights/config") else { return }
        status = s
        model = s.openrouterModel ?? s.model
        localUrl = s.local?.baseUrl ?? ""; localModel = s.local?.model ?? ""
        if s.activeProvider == "local" { await runCheck() }
    }

    private func runCheck() async {
        checking = true
        check = await store.load("/api/insights/config/local", timeout: 20)
        checking = false
    }

    private func put(_ body: [String: Any], saved: String? = nil) {
        guard let client = store.client else { return }
        busy = true
        Task {
            do {
                status = try await client.call("/api/insights/config", method: "PUT", body: body)
                if let saved { result = (saved, true) }
                apiKey = ""
                await reload()
            } catch { result = (error.localizedDescription, false); store.handleTransport(error) }
            busy = false
        }
    }
}

/// Settings.tsx "Voice (Realtime)": OpenAI's realtime model; the key never leaves the hub.
struct VoiceConfigView: View {
    let store: HomeStore
    private struct Status: Decodable { var hasKey: Bool; var enabled: Bool; var available: Bool; var model: String; var voice: String; var idleTimeoutSec: Int? }
    static let models = [("gpt-realtime-2.1", "gpt-realtime-2.1, best quality"), ("gpt-realtime-2.1-mini", "gpt-realtime-2.1-mini, faster and cheaper")]
    static let voices = ["marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse"]
    @State private var status: Status?
    @State private var apiKey = ""
    @State private var model = ""
    @State private var voice = ""
    @State private var idle = 10
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            if let s = status {
                Section {
                    Toggle(isOn: Binding(get: { s.available }, set: { _ in put(["enabled": !s.enabled]) })) {
                        VStack(alignment: .leading) {
                            Text("Voice mode")
                            Text(!s.hasKey ? "Add an OpenAI key below to enable." : s.enabled ? "On · model \(s.model), voice \(s.voice)" : "Off")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .disabled(!s.hasKey || busy)
                } footer: { Text("Hands-free voice through OpenAI's realtime model. It needs its own OpenAI key (not OpenRouter), which stays on the hub.") }
                Section {
                    SecureField(s.hasKey ? "OpenAI API key (re-enter to change)" : "OpenAI API key (sk-…)", text: $apiKey)
                    Picker("Model", selection: $model) {
                        ForEach(Self.models, id: \.0) { Text($0.1).tag($0.0) }
                        if !Self.models.contains(where: { $0.0 == model }) && !model.isEmpty { Text(model).tag(model) }
                    }
                    Picker("Voice", selection: $voice) {
                        ForEach(Self.voices, id: \.self) { Text($0).tag($0) }
                        if !Self.voices.contains(voice) && !voice.isEmpty { Text(voice).tag(voice) }
                    }
                    Stepper("End after \(idle) s of silence", value: $idle, in: 0...3600)
                } footer: { Text("0 seconds ends the conversation right after each reply.") }
                Section {
                    BusyButton(title: "Save", busy: busy) {
                        var body: [String: Any] = ["model": model, "voice": voice, "idleTimeoutSec": idle]
                        if !apiKey.isEmpty { body["apiKey"] = apiKey }
                        put(body, saved: "Saved.")
                    }
                    PanelMessage(text: result?.text, ok: result?.ok ?? true)
                }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .task { await reload() }
    }

    private func reload() async {
        guard let s: Status = await store.load("/api/voice/config") else { return }
        status = s; model = s.model; voice = s.voice; idle = s.idleTimeoutSec ?? 10
    }

    private func put(_ body: [String: Any], saved: String? = nil) {
        guard let client = store.client else { return }
        busy = true
        Task {
            do {
                let s: Status = try await client.call("/api/voice/config", method: "PUT", body: body)
                status = s
                if let saved { result = (saved, true) }
                apiKey = ""
            } catch { result = (error.localizedDescription, false); store.handleTransport(error) }
            busy = false
        }
    }
}

/// ManualDeviceForm.tsx: add a device by id + local key; the hub connects over the LAN.
struct ManualDeviceView: View {
    let client: HubClient?
    /// Runs after each device is saved (the count in setup, a house reload in Settings).
    var onAdded: () async -> Void = {}
    static let types = [("Wall switch", "kg"), ("Socket / plug", "cz"), ("Light", "dj"), ("Fan", "fs"), ("Curtain", "cl"), ("Other", "unknown")]
    private struct Added: Decodable { var reachable: Bool; var functions: Int; var error: String? }
    @State private var id = ""
    @State private var key = ""
    @State private var name = ""
    @State private var room = ""
    @State private var type = "kg"
    @State private var version = "3.4"
    @State private var ip = ""
    @State private var busy = false
    @State private var result: Outcome?

    var body: some View {
        Form {
            Section {
                TextField("Device ID (d7abc…)", text: $id)
                SecureField("Local key (16 characters)", text: $key)
                TextField("Name (Living room switch)", text: $name)
                TextField("Room (Living Room)", text: $room)
            } footer: { Text("Needs the device ID and its 16-character local key. The hub connects over the LAN and finds its controls.") }
            .textInputAutocapitalization(.never).autocorrectionDisabled()
            Section {
                Picker("Type", selection: $type) { ForEach(Self.types, id: \.1) { Text($0.0).tag($0.1) } }
                Picker("Protocol version", selection: $version) { ForEach(["3.4", "3.3", "3.5", "3.1"], id: \.self) { Text($0) } }
                TextField("IP address (optional, speeds up first connect)", text: $ip).keyboardType(.numbersAndPunctuation)
            }
            Section {
                BusyButton(title: "Add device", busy: busy, action: add).disabled(id.isEmpty || key.isEmpty || name.isEmpty)
                PanelMessage(text: result?.text, ok: result?.ok ?? true)
            }
        }
    }

    /// End the hub's message with exactly one stop ("Wi-Fi?" stays as it is).
    static func sentence(_ s: String) -> String {
        let t = s.trimmingCharacters(in: .whitespaces)
        return t.last.map { ".?!".contains($0) } == true ? t : t + "."
    }

    private func add() {
        guard let client else { return }
        let t = { (s: String) in s.trimmingCharacters(in: .whitespaces) }
        busy = true
        Task {
            do {
                let r: Added = try await client.call("/api/devices/manual", body: ["id": t(id), "key": t(key), "name": t(name), "type": type,
                                                                                  "roomName": t(room), "version": version, "ip": t(ip)], timeout: 60)
                result = r.reachable ? ("Added. Found \(r.functions) controllable action(s) over the LAN.", true)
                                     : ("Saved, but couldn't reach it on the network: \(Self.sentence(r.error ?? "no answer")) It will work once it's online.", false)
                id = ""; key = ""; name = ""; room = ""; ip = ""
                await onAdded()
            } catch { result = (error.localizedDescription, false) }
            busy = false
        }
    }
}
