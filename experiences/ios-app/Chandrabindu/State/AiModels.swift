import Foundation
import Observation

// MARK: - Insights (GET/POST /api/insights, GET /api/insights/[key])

struct InsightMeta: Decodable, Hashable, Identifiable {
    var key: String
    var days: Int
    var date: String
    var id: String { key }
}

struct InsightsIndex: Decodable {
    var hasKey: Bool?
    var available: Bool?
    var today: String?
    var analyses: [InsightMeta]?
}

struct InsightSection: Decodable, Hashable {
    var icon: String
    var title: String
    var bullets: [String]
    private enum K: String, CodingKey { case icon, title, bullets }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        icon = try c.decodeIfPresent(String.self, forKey: .icon) ?? "info"
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        bullets = try c.decodeIfPresent([String].self, forKey: .bullets) ?? []
    }
}

struct RecommendedAction: Decodable, Hashable {
    var deviceId: String
    var code: String
    var value: JSONValue
    var deviceName: String?
    var controlName: String?
    var valueLabel: String?
}

struct RecommendedRoutine: Decodable, Hashable {
    var name: String
    var description: String?
    var actions: [RecommendedAction]
}

struct InsightReport: Decodable, Hashable {
    var headline: String
    var sections: [InsightSection]
    var recommended: [RecommendedRoutine]
    private enum K: String, CodingKey { case headline, sections, recommendedRoutines }
    init(from d: Decoder) throws {
        let c = try d.container(keyedBy: K.self)
        headline = try c.decodeIfPresent(String.self, forKey: .headline) ?? ""
        sections = try c.decodeIfPresent([InsightSection].self, forKey: .sections) ?? []
        recommended = try c.decodeIfPresent([RecommendedRoutine].self, forKey: .recommendedRoutines) ?? []
    }
}

struct InsightResult: Decodable, Hashable {
    var key: String
    var days: Int
    var date: String
    var model: String?
    var logLines: Int?
    var text: String?
    var report: InsightReport?
}

@MainActor
@Observable
final class InsightsModel {
    static let dayOptions = [1, 2, 3, 7, 14, 30, 60, 90]
    let home: HomeStore
    private(set) var index: InsightsIndex?
    private(set) var current: InsightResult?
    var days = 7
    private(set) var analyzing = false
    private(set) var viewing = false
    var error: String?

    init(home: HomeStore) { self.home = home }

    var analyses: [InsightMeta] { index?.analyses ?? [] }
    var today: String { index?.today ?? "" }
    var freshForSelected: Bool { analyses.contains { $0.days == days && $0.date == today } }

    /// The list, then the newest analysis (like the web).
    func load() async {
        await fetchList()
        if let first = analyses.first, current == nil { await view(first.key) }
    }

    private func fetchList() async {
        if let i: InsightsIndex = await home.load("/api/insights") { index = i }
    }

    func view(_ key: String) async {
        viewing = true; error = nil
        defer { viewing = false }
        guard let client = home.client else { return }
        do {
            let r: InsightResult = try await client.get("/api/insights/\(key)")
            current = r; days = r.days
        } catch {
            home.handleTransport(error)
            self.error = "Could not load that analysis"
        }
    }

    /// Picking a timeframe shows today's analysis of it, if there is one.
    func select(days d: Int) async {
        days = d
        if let match = analyses.first(where: { $0.days == d && $0.date == today }) { await view(match.key) } else { current = nil }
    }

    func analyze() async {
        guard let client = home.client else { return }
        analyzing = true; error = nil
        defer { analyzing = false }
        do {
            current = try await client.call("/api/insights", body: ["days": days], timeout: 180)
            await fetchList()
        } catch {
            home.handleTransport(error)
            self.error = error.localizedDescription
        }
    }

    func createRoutine(_ r: RecommendedRoutine) async -> String? {
        let actions = r.actions.map { ["deviceId": $0.deviceId, "code": $0.code, "value": $0.value.any] as [String: Any] }
        return await home.edit { try await $0.send("/api/routines", body: ["name": r.name, "actions": actions]) }
    }
}

// MARK: - Assistant (POST /api/ai/chat, /api/ai/execute)

struct ChatAction: Decodable, Hashable {
    var deviceId: String
    var code: String
    var value: JSONValue
    var deviceName: String?
    var roomName: String?
    var controlName: String?
    var valueLabel: String?
    var locked: Bool?
}

struct ChatRoutine: Decodable, Hashable {
    var routineId: String
    var name: String
    var actionCount: Int?
}

private struct ChatReply: Decodable {
    var reply: String?
    var actions: [ChatAction]?
    var routines: [ChatRoutine]?
}

private struct RunResult: Decodable { var ok: Int?; var failed: Int?; var ignoredLocked: Int? }

struct ChatMessage: Identifiable, Hashable {
    let id = UUID()
    let role: String
    var content: String
    /// Set for what was said or answered out loud, so a transcript that grows updates in place.
    var voiceId: String?
}

@MainActor
@Observable
final class AssistantModel {
    struct Pending: Hashable { var actions: [ChatAction]; var routines: [ChatRoutine] }
    let home: HomeStore
    private(set) var messages: [ChatMessage] = []
    var pending: Pending?
    private(set) var sending = false
    private(set) var running = false
    var error: String?

    init(home: HomeStore) { self.home = home }

    func send(_ text: String) async {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, !sending, let client = home.client else { return }
        messages.append(ChatMessage(role: "user", content: t))
        sending = true; error = nil
        defer { sending = false }
        do {
            let history = messages.filter { !$0.content.isEmpty }.map { ["role": $0.role, "content": $0.content] }
            let r: ChatReply = try await client.call("/api/ai/chat", body: ["messages": history], timeout: 120)
            messages.append(ChatMessage(role: "assistant", content: r.reply?.isEmpty == false ? r.reply! : "…"))
            let actions = r.actions ?? [], routines = r.routines ?? []
            if !actions.isEmpty || !routines.isEmpty { pending = Pending(actions: actions, routines: routines) }
        } catch {
            home.handleTransport(error)
            self.error = error.localizedDescription
        }
    }

    /// Talking and typing share one thread: spoken turns land here in the order they started
    /// (a blank slot keeps your words above the reply while they're still being transcribed).
    func mergeVoice(_ turns: [VoiceTurn]) {
        for t in turns {
            if let i = messages.firstIndex(where: { $0.voiceId == t.id }) {
                if messages[i].content != t.text { messages[i].content = t.text }
            } else {
                messages.append(ChatMessage(role: t.role, content: t.text, voiceId: t.id))
            }
        }
    }

    /// Runs what the person confirmed: device actions in one batch, routines through their own endpoint.
    func runConfirmed() async {
        guard let p = pending, let client = home.client else { return }
        running = true; error = nil
        defer { running = false }
        var ok = 0, failed = 0, skipped = 0
        do {
            if !p.actions.isEmpty {
                let body = p.actions.map { ["deviceId": $0.deviceId, "code": $0.code, "value": $0.value.any] as [String: Any] }
                let r: RunResult = try await client.call("/api/ai/execute", body: ["actions": body], timeout: 300)
                ok += r.ok ?? 0; failed += r.failed ?? 0; skipped += r.ignoredLocked ?? 0
            }
            for rt in p.routines {
                do {
                    let r: RunResult = try await client.call("/api/routines/\(rt.routineId)/run", timeout: 180)
                    ok += r.ok ?? 0; failed += r.failed ?? 0; skipped += r.ignoredLocked ?? 0
                } catch HubError.unauthorized { throw HubError.unauthorized }
                catch { failed += rt.actionCount ?? 0 }
            }
        } catch {
            home.handleTransport(error)
            self.error = error.localizedDescription
            return
        }
        var bits = ["\(ok) done"]
        if failed > 0 { bits.append("\(failed) failed") }
        if skipped > 0 { bits.append("\(skipped) skipped (locked)") }
        messages.append(ChatMessage(role: "assistant", content: "✓ \(bits.joined(separator: " · "))."))
        pending = nil
        if !home.live { await home.refreshStatuses() }
    }
}
