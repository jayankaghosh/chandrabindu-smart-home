import Foundation
import Observation

/// A Realtime connection the session talks through (the WebSocket in the app, a fake in tests).
@MainActor
protocol RealtimeTransport: AnyObject {
    var onEvent: (String) -> Void { get set }
    var onClose: (String?) -> Void { get set }
    func send(_ text: String)
    func close()
}

struct VoiceTurn: Identifiable, Hashable {
    let id: String
    let role: String
    var text: String
}

private struct VoiceSecret: Decodable { var clientSecret: String; var model: String; var idleTimeoutSec: Int? }
private struct VoiceAvailability: Decodable { var available: Bool }

/// Hands-free voice (SleekVoice.tsx) over the OpenAI Realtime WebSocket. The hub mints a
/// two-minute key with the persona, catalog and tools already set; device actions go back
/// through the hub, which re-checks protected controls and locked rooms.
@MainActor
@Observable
final class VoiceSession {
    enum State { case idle, connecting, live, error }
    let home: HomeStore
    private let audio: AudioIO?
    private let open: (String, String) -> RealtimeTransport
    private(set) var state = State.idle
    /// Includes a blank slot for speech still being transcribed, so your words keep their
    /// place above the reply even though their text arrives after the reply starts.
    private(set) var log: [VoiceTurn] = []
    var turns: [VoiceTurn] { log.filter { !$0.text.isEmpty } }
    private(set) var available: Bool?
    private(set) var speaking = false
    private(set) var level: Float = 0
    private(set) var idleTimeout = 10
    var error: String?
    var notice: String?

    private var transport: RealtimeTransport?
    private var activeResponse = false
    private var userSpeaking = false
    private var toolHandled = false
    private var toolTasks: [Task<Void, Never>] = []
    private var followUp: Task<Void, Never>?
    private var endRequested = false
    private var idleTask: Task<Void, Never>?
    private var assistantTurn: [String: Int] = [:]

    init(home: HomeStore, audio: AudioIO?, open: @escaping (String, String) -> RealtimeTransport) {
        self.home = home
        self.audio = audio
        self.open = open
    }

    func checkAvailable() async {
        if let a: VoiceAvailability = await home.load("/api/voice/session") { available = a.available }
    }

    func connect() async {
        guard state != .live, state != .connecting, let client = home.client else { return }
        state = .connecting; error = nil; notice = nil; log = []; assistantTurn = [:]
        endRequested = false; activeResponse = false; toolHandled = false
        // Ask for the microphone first, so a slow prompt never eats the two-minute key.
        let micOK = await audio?.requestPermission() ?? false
        guard state == .connecting else { return }   // disconnected while the prompt was up
        do {
            let s: VoiceSecret = try await client.call("/api/voice/session", timeout: 30)
            guard state == .connecting else { return }
            idleTimeout = s.idleTimeoutSec ?? 10
            let t = open(s.model, s.clientSecret)
            t.onEvent = { [weak self] in self?.handle($0) }
            t.onClose = { [weak self] reason in
                guard let self, self.state == .live else { return }
                self.teardown()
                if let reason { self.error = reason; self.state = .error } else { self.state = .idle }
            }
            transport = t
            state = .live
            if let audio {
                audio.onChunk = { [weak self] in self?.send(["type": "input_audio_buffer.append", "audio": $0]) }
                audio.onLevel = { [weak self] in self?.level = $0 }
                audio.onPlaybackIdle = { [weak self] in self?.playbackFinished() }
                if micOK {
                    do { try audio.start() } catch { notice = "Couldn't start the microphone. You can type instead." }
                } else {
                    try? audio.startPlaybackOnly()
                    notice = "The microphone is off. Allow it in Settings, or type instead."
                }
            }
            refreshIdle()
        } catch {
            guard state == .connecting else { return }
            home.handleTransport(error)
            self.error = error.localizedDescription
            state = .error
        }
    }

    func disconnect(_ reason: String? = nil) {
        teardown()
        state = .idle
        if let reason { notice = reason }
    }

    private func teardown() {
        idleTask?.cancel(); idleTask = nil
        followUp?.cancel(); followUp = nil
        toolTasks.forEach { $0.cancel() }; toolTasks = []
        audio?.stop()
        transport?.close(); transport = nil
        speaking = false; level = 0
    }

    /// Typed turn: same conversation, answered out loud.
    func sendText(_ text: String) {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, state == .live else { return }
        log.append(VoiceTurn(id: UUID().uuidString, role: "user", text: t))
        send(["type": "conversation.item.create",
              "item": ["type": "message", "role": "user", "content": [["type": "input_text", "text": t]]]])
        if !activeResponse { send(["type": "response.create"]) }
    }

    /// Tests: wait until tool results are in and the follow-up reply was asked for.
    func waitForTools() async {
        for t in toolTasks { await t.value }
        await followUp?.value
    }

    private func send(_ obj: [String: Any]) {
        guard let transport, let data = try? JSONSerialization.data(withJSONObject: obj),
              let text = String(data: data, encoding: .utf8) else { return }
        transport.send(text)
    }

    // MARK: - Events

    private func handle(_ raw: String) {
        guard let ev = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: Any] else { return }
        let type = ev["type"] as? String ?? ""
        switch type {
        case "input_audio_buffer.speech_started":
            userSpeaking = true
            audio?.flush()   // barge-in: stop the reply that's playing
        case "input_audio_buffer.speech_stopped": userSpeaking = false
        case "response.created":
            activeResponse = true; toolHandled = false
        case "response.output_audio.delta", "response.audio.delta":
            if let b64 = ev["delta"] as? String { audio?.play(base64: b64); speaking = true }
        case "response.done":
            activeResponse = false
            responseDone()
        case "response.function_call_arguments.done":
            toolCall(name: ev["name"] as? String ?? "", callId: ev["call_id"] as? String ?? "", args: ev["arguments"] as? String ?? "{}")
        case "error":
            error = (ev["error"] as? [String: Any])?["message"] as? String ?? "Voice error"
        case "input_audio_buffer.committed":
            if let id = ev["item_id"] as? String { log.append(VoiceTurn(id: id, role: "user", text: "")) }
        default:
            if type.contains("input_audio_transcription"), type.hasSuffix(".completed") || type.hasSuffix(".done"),
               let text = (ev["transcript"] ?? ev["text"]) as? String, !text.isEmpty {
                if let id = ev["item_id"] as? String, let i = log.firstIndex(where: { $0.id == id }) {
                    log[i].text = text
                } else {
                    log.append(VoiceTurn(id: UUID().uuidString, role: "user", text: text))
                }
            } else if type.hasSuffix("audio_transcript.delta") || type == "response.output_text.delta",
                      let delta = ev["delta"] as? String {
                let id = (ev["response_id"] ?? ev["item_id"]) as? String ?? "cur"
                if let i = assistantTurn[id] { log[i].text += delta } else {
                    assistantTurn[id] = log.count
                    log.append(VoiceTurn(id: id, role: "assistant", text: delta))
                }
            }
        }
        refreshIdle()
    }

    private func responseDone() {
        if toolHandled {
            // Reply once, after this response ended and every tool output was sent.
            toolHandled = false
            let pending = toolTasks
            toolTasks = []
            followUp = Task { [weak self] in
                for t in pending { await t.value }
                guard let self, !Task.isCancelled, !self.activeResponse else { return }
                self.send(["type": "response.create"])
            }
        } else if endRequested || idleTimeout <= 0 {
            endWhenQuiet(endRequested ? nil : "Ended after the reply.")
        }
    }

    private func toolCall(name: String, callId: String, args: String) {
        if name == "end_conversation" {
            endRequested = true
            send(["type": "conversation.item.create", "item": ["type": "function_call_output", "call_id": callId, "output": #"{"ok":true}"#]])
            return
        }
        toolHandled = true
        toolTasks.append(Task { [weak self] in
            guard let self else { return }
            let output = await self.runTool(name, args: args)
            guard !Task.isCancelled else { return }
            self.send(["type": "conversation.item.create", "item": ["type": "function_call_output", "call_id": callId, "output": output]])
        })
    }

    private func runTool(_ name: String, args: String) async -> String {
        guard let client = home.client else { return #"{"error":"not connected"}"# }
        let a = (try? JSONSerialization.jsonObject(with: Data(args.utf8))) as? [String: Any] ?? [:]
        do {
            let data: Data
            switch name {
            case "set_controls": data = try await client.send("/api/voice/execute", body: ["actions": a["actions"] ?? []], timeout: 60)
            case "get_status": data = try await client.send("/api/voice/status", body: ["deviceIds": a["deviceIds"] ?? []], timeout: 60)
            case "get_power_data":
                var b: [String: Any] = ["topic": a["topic"] as? String ?? ""]
                if let h = a["hours"] { b["hours"] = h }
                data = try await client.send("/api/voice/data", body: b, timeout: 60)
            case "run_routine": data = try await client.send("/api/routines/\(a["routineId"] as? String ?? "")/run", timeout: 120)
            case "remember":
                var b: [String: Any] = [:]
                for k in ["add", "remove", "scope"] { if let v = a[k] { b[k] = v } }
                data = try await client.send("/api/voice/memory", body: b)
            default: return #"{"error":"unknown tool"}"#
            }
            if name == "set_controls" || name == "run_routine", !home.live { await home.refreshStatuses() }
            return String(data: data, encoding: .utf8) ?? "{}"
        } catch {
            home.handleTransport(error)
            let msg = (try? JSONSerialization.data(withJSONObject: ["error": error.localizedDescription])).flatMap { String(data: $0, encoding: .utf8) }
            return msg ?? #"{"error":"failed"}"#
        }
    }

    // MARK: - Ending

    private func playbackFinished() {
        speaking = false
        refreshIdle()
    }

    /// Ends once the goodbye (or last reply) has finished playing; 6 s at most.
    private func endWhenQuiet(_ reason: String?) {
        Task { [weak self] in
            for _ in 0..<30 {
                try? await Task.sleep(for: .milliseconds(200))
                guard let self, self.state == .live else { return }
                if !(self.audio?.playing ?? false) { break }
            }
            self?.disconnect(reason)
        }
    }

    /// Ends after `idleTimeout` seconds of true silence: nobody talking, no reply on the way.
    private func refreshIdle() {
        idleTask?.cancel(); idleTask = nil
        guard state == .live, idleTimeout > 0, !speaking, !activeResponse, !userSpeaking, toolTasks.isEmpty else { return }
        let secs = idleTimeout
        idleTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(secs))
            guard !Task.isCancelled else { return }
            self?.disconnect("Ended after a while with no activity.")
        }
    }
}

/// The Realtime WebSocket (wss://api.openai.com/v1/realtime) authorised with the hub's ephemeral key.
@MainActor
final class RealtimeSocket: RealtimeTransport {
    var onEvent: (String) -> Void = { _ in }
    var onClose: (String?) -> Void = { _ in }
    private let task: URLSessionWebSocketTask

    init(model: String, secret: String) {
        var comps = URLComponents(string: "wss://api.openai.com/v1/realtime")!
        comps.queryItems = [URLQueryItem(name: "model", value: model)]
        var req = URLRequest(url: comps.url!)
        req.setValue("Bearer \(secret)", forHTTPHeaderField: "Authorization")
        task = URLSession.shared.webSocketTask(with: req)
        task.resume()
        receive()
    }

    private func receive() {
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self else { return }
                switch result {
                case .success(.string(let s)): self.onEvent(s); self.receive()
                case .success(.data(let d)): self.onEvent(String(decoding: d, as: UTF8.self)); self.receive()
                case .success: self.receive()
                case .failure(let e):
                    let code = self.task.closeCode
                    self.onClose(code == .normalClosure ? nil : "Voice connection closed: \(e.localizedDescription)")
                }
            }
        }
    }

    func send(_ text: String) { task.send(.string(text)) { _ in } }
    func close() { task.cancel(with: .normalClosure, reason: nil) }
}
