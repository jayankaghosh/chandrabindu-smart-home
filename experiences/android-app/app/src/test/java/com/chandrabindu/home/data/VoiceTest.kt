package com.chandrabindu.home.data

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class VoiceTest {
    private class FakeTransport : RealtimeTransport {
        override var onEvent: (String) -> Unit = {}
        override var onClose: (String?) -> Unit = {}
        val sent = mutableListOf<JSONObject>()
        var closed = false
        override fun send(text: String) { sent += JSONObject(text) }
        override fun close() { closed = true }
        fun emit(json: String) = onEvent(json)
        fun types() = sent.map { it.getString("type") }
    }

    private class FakeAudio : VoiceAudio {
        override var onChunk: (String) -> Unit = {}
        override var onLevel: (Float) -> Unit = {}
        override var onPlaybackIdle: () -> Unit = {}
        override var playing = false
        val played = mutableListOf<String>()
        var flushed = 0
        var started = ""
        override fun start() { started = "mic" }
        override fun startPlaybackOnly() { started = "playback" }
        override fun stop() { started = "stopped" }
        override fun play(base64: String) { played += base64; playing = true }
        override fun flush() { flushed++; playing = false }
    }

    private data class HubCall(val method: String, val path: String, val body: JSONObject?)

    private class Rig(scope: TestScope, available: Boolean = true) {
        val calls = mutableListOf<HubCall>()
        val transport = FakeTransport()
        val audio = FakeAudio()
        var opened: Pair<String, String>? = null
        val session = VoiceSession(
            scope.backgroundScope,
            hub = { path, method, body, _ ->
                calls += HubCall(method, path, body)
                when {
                    path == "/api/voice/session" && method == "GET" -> Result.success(JSONObject().put("available", available))
                    path == "/api/voice/session" && !available -> Result.failure(HubException.Server(503, "Voice is not set up."))
                    path == "/api/voice/session" -> Result.success(JSONObject("""{"clientSecret":"ek_1","model":"gpt-realtime","idleTimeoutSec":10}"""))
                    else -> Result.success(JSONObject().put("ok", true).put("path", path))
                }
            },
            audio = audio,
            open = { model, secret -> opened = model to secret; transport },
        )
        fun toolCalls() = calls.filter { it.path != "/api/voice/session" }
    }

    @Test fun connectsWithTheHubsEphemeralKey() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = true)
        assertEquals(VoiceState.LIVE, r.session.ui.value.state)
        assertEquals("gpt-realtime" to "ek_1", r.opened)
        assertEquals(HubCall("POST", "/api/voice/session", null), r.calls.single())
        assertEquals("mic", r.audio.started)
        // Mic chunks go out as input_audio_buffer.append.
        r.audio.onChunk("AAAA")
        assertEquals("input_audio_buffer.append", r.transport.sent.last().getString("type"))
        assertEquals("AAAA", r.transport.sent.last().getString("audio"))
        r.session.disconnect()
        assertTrue(r.transport.closed)
        assertEquals("stopped", r.audio.started)
        assertEquals(VoiceState.IDLE, r.session.ui.value.state)
    }

    @Test fun deniedMicStillPlaysReplies() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = false)
        assertEquals("playback", r.audio.started)
        assertTrue(r.session.ui.value.notice!!.contains("microphone"))
    }

    @Test fun notConfiguredShowsTheHubsAnswer() = runTest {
        val r = Rig(this, available = false)
        r.session.checkAvailable()
        assertEquals(false, r.session.ui.value.available)
        r.session.connect(micAllowed = true)
        assertEquals(VoiceState.ERROR, r.session.ui.value.state)
        assertEquals("Voice is not set up.", r.session.ui.value.error)
        assertNull(r.opened)
    }

    @Test fun yourWordsStayAboveTheReplyEvenWhenTheirTextArrivesLater() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = true)
        val t = r.transport
        t.emit("""{"type":"input_audio_buffer.committed","item_id":"item_1"}""")
        t.emit("""{"type":"response.output_audio_transcript.delta","response_id":"resp_1","delta":"Sure,"}""")
        t.emit("""{"type":"response.output_audio_transcript.delta","response_id":"resp_1","delta":" done."}""")
        // The blank placeholder isn't shown yet.
        assertEquals(listOf(VoiceTurn("resp_1", "assistant", "Sure, done.")), r.session.ui.value.turns)
        t.emit("""{"type":"conversation.item.input_audio_transcription.completed","item_id":"item_1","transcript":"Turn on the hall light"}""")
        assertEquals(
            listOf(VoiceTurn("item_1", "user", "Turn on the hall light"), VoiceTurn("resp_1", "assistant", "Sure, done.")),
            r.session.ui.value.turns,
        )
        // A transcript with no committed slot is added at the end.
        t.emit("""{"type":"conversation.item.input_audio_transcription.completed","item_id":"other","transcript":"Thanks"}""")
        assertEquals("Thanks", r.session.ui.value.turns.last().text)
        assertEquals("user", r.session.ui.value.turns.last().role)
    }

    @Test fun typedTextJoinsTheConversation() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = true)
        r.session.sendText("  Is the fan on?  ")
        assertEquals(VoiceTurn(r.session.ui.value.turns.single().id, "user", "Is the fan on?"), r.session.ui.value.turns.single())
        assertEquals(listOf("conversation.item.create", "response.create"), r.transport.types())
        val item = r.transport.sent[0].getJSONObject("item")
        assertEquals("input_text", item.getJSONArray("content").getJSONObject(0).getString("type"))
        assertEquals("Is the fan on?", item.getJSONArray("content").getJSONObject(0).getString("text"))
    }

    @Test fun toolsRunThroughTheHubWithTheModelsArguments() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = true)
        val t = r.transport
        t.emit("""{"type":"response.created"}""")
        fun call(name: String, id: String, args: String) = t.emit(
            JSONObject().put("type", "response.function_call_arguments.done").put("name", name).put("call_id", id).put("arguments", args).toString(),
        )
        call("set_controls", "c1", """{"actions":[{"deviceId":"d1","code":"switch_1","value":true}]}""")
        call("get_status", "c2", """{"deviceIds":["d1","d2"]}""")
        call("run_routine", "c3", """{"routineId":"r9"}""")
        call("remember", "c4", """{"add":["likes it warm"],"scope":"personal","junk":1}""")
        call("fly", "c5", "{}")
        runCurrent()

        val calls = r.toolCalls()
        assertEquals(listOf("/api/voice/execute", "/api/voice/status", "/api/routines/r9/run", "/api/voice/memory"), calls.map { it.path })
        assertTrue(calls.all { it.method == "POST" })
        assertEquals("d1", calls[0].body!!.getJSONArray("actions").getJSONObject(0).getString("deviceId"))
        assertEquals("d2", calls[1].body!!.getJSONArray("deviceIds").getString(1))
        assertNull(calls[2].body)
        assertEquals(setOf("add", "scope"), calls[3].body!!.keys().asSequence().toSet())

        val outputs = t.sent.filter { it.optJSONObject("item")?.optString("type") == "function_call_output" }.associate {
            it.getJSONObject("item").getString("call_id") to JSONObject(it.getJSONObject("item").getString("output"))
        }
        assertEquals("/api/voice/execute", outputs["c1"]!!.getString("path"))
        assertEquals("/api/routines/r9/run", outputs["c3"]!!.getString("path"))
        assertEquals("unknown tool", outputs["c5"]!!.getString("error"))

        // One follow-up reply, asked for only after the response ended and every output was sent.
        assertFalse(t.types().contains("response.create"))
        t.emit("""{"type":"response.done"}""")
        runCurrent()
        assertEquals("response.create", t.types().last())
        assertEquals(1, t.types().count { it == "response.create" })
    }

    @Test fun audioBargeInAndErrors() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = true)
        val t = r.transport
        t.emit("not json")
        t.emit("""{"type":"response.output_audio.delta","delta":"UklGRg=="}""")
        t.emit("""{"type":"response.audio.delta","delta":"AAAA"}""")
        assertEquals(listOf("UklGRg==", "AAAA"), r.audio.played)
        assertTrue(r.session.ui.value.speaking)
        t.emit("""{"type":"input_audio_buffer.speech_started"}""")
        assertEquals(1, r.audio.flushed)
        t.emit("""{"type":"error","error":{"message":"Rate limited"}}""")
        assertEquals("Rate limited", r.session.ui.value.error)
        assertEquals(VoiceState.LIVE, r.session.ui.value.state)
    }

    @Test fun goodbyeEndsOnceTheReplyHasPlayed() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = true)
        val t = r.transport
        t.emit("""{"type":"response.created"}""")
        t.emit("""{"type":"response.output_audio.delta","delta":"AAAA"}""")
        t.emit(JSONObject().put("type", "response.function_call_arguments.done").put("name", "end_conversation").put("call_id", "e1").put("arguments", "{}").toString())
        assertEquals("""{"ok":true}""", t.sent.last().getJSONObject("item").getString("output"))
        t.emit("""{"type":"response.done"}""")
        advanceTimeBy(1_000)
        assertEquals(VoiceState.LIVE, r.session.ui.value.state) // still playing the goodbye
        r.audio.playing = false
        advanceTimeBy(500)
        assertEquals(VoiceState.IDLE, r.session.ui.value.state)
        assertTrue(t.closed)
    }

    @Test fun silenceEndsTheSession() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = true)
        advanceTimeBy(9_000)
        assertEquals(VoiceState.LIVE, r.session.ui.value.state)
        advanceTimeBy(2_000)
        assertEquals(VoiceState.IDLE, r.session.ui.value.state)
        assertEquals("Ended after a while with no activity.", r.session.ui.value.notice)
    }

    @Test fun aDroppedSocketShowsWhy() = runTest {
        val r = Rig(this)
        r.session.connect(micAllowed = true)
        r.transport.onClose("Voice connection closed: reset")
        assertEquals(VoiceState.ERROR, r.session.ui.value.state)
        assertEquals("Voice connection closed: reset", r.session.ui.value.error)
    }
}
