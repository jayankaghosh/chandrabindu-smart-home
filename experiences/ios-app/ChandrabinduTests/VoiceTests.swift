import XCTest
@testable import Chandrabindu

/// Records what the session sends and lets a test feed server events.
@MainActor
final class FakeTransport: RealtimeTransport {
    var sent: [[String: Any]] = []
    var closed = false
    var onEvent: (String) -> Void = { _ in }
    var onClose: (String?) -> Void = { _ in }
    func send(_ text: String) { sent.append((try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]) ?? [:]) }
    func close() { closed = true }
    func feed(_ json: String) { onEvent(json) }
    func types() -> [String] { sent.compactMap { $0["type"] as? String } }
}

@MainActor
final class VoiceTests: XCTestCase {
    private var transport = FakeTransport()
    private var opened: (model: String, secret: String)?

    private func makeSession() async -> VoiceSession {
        StubProtocol.reset()
        StubProtocol.replies["/api/rooms"] = .init(status: 200, body: #"{"rooms":[],"superProtected":{"configured":true}}"#)
        StubProtocol.replies["/api/favourites"] = .init(status: 200, body: #"{"favourites":[]}"#)
        StubProtocol.replies["/api/voice/session"] = .init(status: 200, body: #"{"clientSecret":"ek_1","model":"gpt-realtime-mini","expiresAt":0,"idleTimeoutSec":30}"#)
        let home = HomeStore(live: false)
        home.attach(HubClient(base: "http://hub.test", configuration: StubProtocol.configuration),
                    session: StoredSession(token: "t", username: "admin", role: "admin"), onLost: {}, onUnauthorized: {})
        await home.refresh()
        transport = FakeTransport()
        let v = VoiceSession(home: home, audio: nil) { [unowned self] model, secret in
            self.opened = (model, secret)
            return self.transport
        }
        return v
    }

    func testConnectOpensSocketWithEphemeralKey() async {
        let v = await makeSession()
        await v.connect()
        XCTAssertEqual(opened?.model, "gpt-realtime-mini")
        XCTAssertEqual(opened?.secret, "ek_1")
        XCTAssertEqual(v.state, .live)
        XCTAssertEqual(v.idleTimeout, 30)
        XCTAssertEqual(StubProtocol.seen.last { $0.url?.path == "/api/voice/session" }?.httpMethod, "POST")
    }

    func testToolCallGoesToHubAndReplyFollowsResponseDone() async throws {
        let v = await makeSession()
        await v.connect()
        StubProtocol.replies["/api/voice/status"] = .init(status: 200, body: #"{"devices":[{"deviceId":"d1","reachable":true,"values":{"switch_1":false}}]}"#)
        transport.feed(#"{"type":"response.created","response":{"id":"r1"}}"#)
        transport.feed(#"{"type":"response.function_call_arguments.done","name":"get_status","call_id":"c1","arguments":"{\"deviceIds\":[\"d1\"]}"}"#)
        transport.feed(#"{"type":"response.done"}"#)
        await v.waitForTools()
        XCTAssertEqual(StubProtocol.lastBody("/api/voice/status")["deviceIds"] as? [String], ["d1"])
        let output = transport.sent.first { $0["type"] as? String == "conversation.item.create" }?["item"] as? [String: Any]
        XCTAssertEqual(output?["call_id"] as? String, "c1")
        XCTAssertEqual(output?["type"] as? String, "function_call_output")
        XCTAssertTrue((output?["output"] as? String)?.contains("\"reachable\":true") == true)
        XCTAssertEqual(transport.types().filter { $0 == "response.create" }.count, 1)
        XCTAssertEqual(transport.types().last, "response.create", "the reply is asked for after the tool output")
    }

    func testTranscriptsBuildTurns() async {
        let v = await makeSession()
        await v.connect()
        transport.feed(#"{"type":"conversation.item.input_audio_transcription.completed","transcript":"what's on?"}"#)
        transport.feed(#"{"type":"response.output_audio_transcript.delta","response_id":"r1","delta":"All "}"#)
        transport.feed(#"{"type":"response.output_audio_transcript.delta","response_id":"r1","delta":"off."}"#)
        XCTAssertEqual(v.turns.map(\.role), ["user", "assistant"])
        XCTAssertEqual(v.turns.last?.text, "All off.")
    }

    func testYourWordsStayAboveTheReplyEvenWhenTheirTextComesLater() async {
        let v = await makeSession()
        await v.connect()
        // What the Realtime API sends: the reply starts before your speech is transcribed.
        transport.feed(#"{"type":"input_audio_buffer.committed","item_id":"u1"}"#)
        transport.feed(#"{"type":"response.output_audio_transcript.delta","response_id":"r1","delta":"Sure."}"#)
        XCTAssertEqual(v.turns.map(\.role), ["assistant"], "no empty bubble while your words are pending")
        transport.feed(#"{"type":"conversation.item.input_audio_transcription.completed","item_id":"u1","transcript":"you tell me"}"#)
        XCTAssertEqual(v.turns.map(\.role), ["user", "assistant"])
        XCTAssertEqual(v.turns.first?.text, "you tell me")
    }

    func testEndConversationAcksAndCloses() async {
        let v = await makeSession()
        await v.connect()
        transport.feed(#"{"type":"response.function_call_arguments.done","name":"end_conversation","call_id":"c9","arguments":"{}"}"#)
        XCTAssertEqual((transport.sent.last?["item"] as? [String: Any])?["call_id"] as? String, "c9")
        transport.feed(#"{"type":"response.done"}"#)
        XCTAssertFalse(transport.types().contains("response.create"), "no follow-up reply after a goodbye")
        v.disconnect()
        XCTAssertTrue(transport.closed)
        XCTAssertEqual(v.state, .idle)
    }

    func testSendTextAddsUserItemAndAsksForReply() async {
        let v = await makeSession()
        await v.connect()
        v.sendText("what's on in the kitchen?")
        XCTAssertEqual(transport.types().suffix(2), ["conversation.item.create", "response.create"])
        let content = ((transport.sent.first?["item"] as? [String: Any])?["content"] as? [[String: Any]])?.first
        XCTAssertEqual(content?["type"] as? String, "input_text")
    }
}
