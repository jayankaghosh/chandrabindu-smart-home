package com.chandrabindu.home.data

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.min
import kotlin.math.sqrt

/** A Realtime connection the session talks through (the WebSocket in the app, a fake in tests). */
interface RealtimeTransport {
    var onEvent: (String) -> Unit
    var onClose: (String?) -> Unit
    fun send(text: String)
    fun close()
}

/** Microphone in and reply audio out (AudioIO in the app, a fake in tests). Callbacks arrive on the main thread. */
interface VoiceAudio {
    var onChunk: (String) -> Unit
    var onLevel: (Float) -> Unit
    var onPlaybackIdle: () -> Unit
    val playing: Boolean
    fun start()
    fun startPlaybackOnly()
    fun stop()
    fun play(base64: String)
    fun flush()
}

data class VoiceTurn(val id: String, val role: String, val text: String)

enum class VoiceState { IDLE, CONNECTING, LIVE, ERROR }

data class VoiceUi(
    val state: VoiceState = VoiceState.IDLE,
    val turns: List<VoiceTurn> = emptyList(),
    /** Every turn in the order it started, blanks included (speech still being transcribed). */
    val log: List<VoiceTurn> = emptyList(),
    val available: Boolean? = null,
    val speaking: Boolean = false,
    val level: Float = 0f,
    val error: String? = null,
    val notice: String? = null,
)

/**
 * Hands-free voice (SleekVoice.tsx) over the OpenAI Realtime WebSocket. The hub mints a
 * two-minute key with the persona, catalog and tools already set; device actions go back
 * through the hub, which re-checks protected controls and locked rooms. Main thread only.
 */
class VoiceSession(
    private val scope: CoroutineScope,
    private val hub: suspend (path: String, method: String, body: JSONObject?, timeoutSec: Long) -> Result<JSONObject>,
    private val audio: VoiceAudio?,
    private val open: (model: String, secret: String) -> RealtimeTransport,
    private val afterAction: suspend () -> Unit = {},
) {
    private val _ui = MutableStateFlow(VoiceUi())
    val ui: StateFlow<VoiceUi> = _ui.asStateFlow()

    /** Includes a blank slot for speech still being transcribed, so your words keep their
     *  place above the reply even though their text arrives after the reply starts. */
    private val log = mutableListOf<VoiceTurn>()
    private val assistantTurn = mutableMapOf<String, Int>()
    private var transport: RealtimeTransport? = null
    private var idleTimeout = 10
    private var activeResponse = false
    private var userSpeaking = false
    private var toolHandled = false
    private var endRequested = false
    private var toolJobs = mutableListOf<Job>()
    private var followUp: Job? = null
    private var idleJob: Job? = null
    private var endJob: Job? = null

    private val state get() = _ui.value.state

    private fun publish() = _ui.update { it.copy(turns = log.filter { t -> t.text.isNotEmpty() }, log = log.toList()) }

    suspend fun checkAvailable() {
        hub("/api/voice/session", "GET", null, 25).getOrNull()?.let { r ->
            if (r.has("available")) _ui.update { it.copy(available = r.optBoolean("available")) }
        }
    }

    /** [micAllowed]: the screen asked for RECORD_AUDIO first, so a slow prompt never eats the two-minute key. */
    suspend fun connect(micAllowed: Boolean) {
        if (state == VoiceState.LIVE || state == VoiceState.CONNECTING) return
        log.clear(); assistantTurn.clear()
        endRequested = false; activeResponse = false; toolHandled = false; userSpeaking = false
        _ui.update { it.copy(state = VoiceState.CONNECTING, error = null, notice = null, turns = emptyList()) }
        val r = hub("/api/voice/session", "POST", null, 30)
        if (state != VoiceState.CONNECTING) return // disconnected while waiting
        val s = r.getOrElse { e ->
            _ui.update { it.copy(state = VoiceState.ERROR, error = e.message ?: "Voice couldn't start.") }
            return
        }
        val secret = s.optString("clientSecret")
        if (secret.isEmpty()) {
            _ui.update { it.copy(state = VoiceState.ERROR, error = "Unexpected response from the hub.") }
            return
        }
        idleTimeout = s.optInt("idleTimeoutSec", 10)
        val t = open(s.optString("model", "gpt-realtime-2.1"), secret)
        t.onEvent = { handle(it) }
        t.onClose = { reason ->
            if (state == VoiceState.LIVE) {
                teardown()
                _ui.update { if (reason != null) it.copy(state = VoiceState.ERROR, error = reason) else it.copy(state = VoiceState.IDLE) }
            }
        }
        transport = t
        _ui.update { it.copy(state = VoiceState.LIVE) }
        audio?.let { a ->
            a.onChunk = { send(JSONObject().put("type", "input_audio_buffer.append").put("audio", it)) }
            a.onLevel = { l -> _ui.update { it.copy(level = l) } }
            a.onPlaybackIdle = { playbackFinished() }
            val notice = if (micAllowed) {
                try { a.start(); null } catch (_: Exception) { "Couldn't start the microphone. You can type instead." }
            } else {
                runCatching { a.startPlaybackOnly() }
                "The microphone is off. Allow it in the phone's Settings, or type instead."
            }
            if (notice != null) _ui.update { it.copy(notice = notice) }
        }
        refreshIdle()
    }

    fun disconnect(reason: String? = null) {
        teardown()
        _ui.update { it.copy(state = VoiceState.IDLE, notice = reason ?: it.notice) }
    }

    private fun teardown() {
        idleJob?.cancel(); idleJob = null
        endJob?.cancel(); endJob = null
        followUp?.cancel(); followUp = null
        toolJobs.forEach { it.cancel() }; toolJobs = mutableListOf()
        audio?.stop()
        transport?.close(); transport = null
        _ui.update { it.copy(speaking = false, level = 0f) }
    }

    /** Typed turn: same conversation, answered out loud. */
    fun sendText(text: String) {
        val t = text.trim()
        if (t.isEmpty() || state != VoiceState.LIVE) return
        log += VoiceTurn(UUID.randomUUID().toString(), "user", t)
        publish()
        val content = JSONArray().put(JSONObject().put("type", "input_text").put("text", t))
        send(JSONObject().put("type", "conversation.item.create").put("item", JSONObject().put("type", "message").put("role", "user").put("content", content)))
        if (!activeResponse) send(JSONObject().put("type", "response.create"))
    }

    private fun send(obj: JSONObject) { transport?.send(obj.toString()) }

    // Events

    private fun handle(raw: String) {
        val ev = try { JSONObject(raw) } catch (_: Exception) { return }
        val type = ev.optString("type")
        when (type) {
            "input_audio_buffer.speech_started" -> {
                userSpeaking = true
                audio?.flush() // barge-in: stop the reply that's playing
            }
            "input_audio_buffer.speech_stopped" -> userSpeaking = false
            "response.created" -> { activeResponse = true; toolHandled = false }
            "response.output_audio.delta", "response.audio.delta" -> ev.optString("delta").takeIf { it.isNotEmpty() }?.let {
                audio?.play(it)
                _ui.update { u -> u.copy(speaking = true) }
            }
            "response.done" -> { activeResponse = false; responseDone() }
            "response.function_call_arguments.done" ->
                toolCall(ev.optString("name"), ev.optString("call_id"), ev.optString("arguments").ifEmpty { "{}" })
            "error" -> _ui.update { it.copy(error = ev.optJSONObject("error")?.optString("message")?.takeIf { m -> m.isNotEmpty() } ?: "Voice error") }
            "input_audio_buffer.committed" -> ev.optString("item_id").takeIf { it.isNotEmpty() }?.let { log += VoiceTurn(it, "user", "") }
            else -> {
                val text = ev.optString("transcript").ifEmpty { ev.optString("text") }
                if (type.contains("input_audio_transcription") && (type.endsWith(".completed") || type.endsWith(".done")) && text.isNotEmpty()) {
                    val i = log.indexOfFirst { it.id == ev.optString("item_id") && it.role == "user" }
                    if (i >= 0) log[i] = log[i].copy(text = text) else log += VoiceTurn(UUID.randomUUID().toString(), "user", text)
                } else if ((type.endsWith("audio_transcript.delta") || type == "response.output_text.delta") && ev.has("delta")) {
                    val delta = ev.optString("delta")
                    val id = ev.optString("response_id").ifEmpty { ev.optString("item_id") }.ifEmpty { "cur" }
                    val i = assistantTurn[id]
                    if (i != null) log[i] = log[i].copy(text = log[i].text + delta) else {
                        assistantTurn[id] = log.size
                        log += VoiceTurn(id, "assistant", delta)
                    }
                }
            }
        }
        publish()
        refreshIdle()
    }

    private fun responseDone() {
        if (toolHandled) {
            // Reply once, after this response ended and every tool output was sent.
            toolHandled = false
            val pending = toolJobs
            toolJobs = mutableListOf()
            followUp = scope.launch {
                pending.joinAll()
                if (!activeResponse) send(JSONObject().put("type", "response.create"))
            }
        } else if (endRequested || idleTimeout <= 0) {
            endWhenQuiet(if (endRequested) null else "Ended after the reply.")
        }
    }

    private fun toolCall(name: String, callId: String, args: String) {
        fun output(out: String) = send(
            JSONObject().put("type", "conversation.item.create")
                .put("item", JSONObject().put("type", "function_call_output").put("call_id", callId).put("output", out)),
        )
        if (name == "end_conversation") {
            endRequested = true
            output("""{"ok":true}""")
            return
        }
        toolHandled = true
        toolJobs += scope.launch { output(runTool(name, args)) }
    }

    private suspend fun runTool(name: String, args: String): String {
        val a = try { JSONObject(args) } catch (_: Exception) { JSONObject() }
        val r = when (name) {
            "set_controls" -> hub("/api/voice/execute", "POST", JSONObject().put("actions", a.optJSONArray("actions") ?: JSONArray()), 60)
            "get_status" -> hub("/api/voice/status", "POST", JSONObject().put("deviceIds", a.optJSONArray("deviceIds") ?: JSONArray()), 60)
            "get_power_data" -> {
                val b = JSONObject().put("topic", a.optString("topic"))
                if (a.has("hours")) b.put("hours", a.get("hours"))
                hub("/api/voice/data", "POST", b, 60)
            }
            // The id comes from the model: encode it so it can't reach another hub path.
            "run_routine" -> hub("/api/routines/${URLEncoder.encode(a.optString("routineId"), "UTF-8")}/run", "POST", null, 120)
            "remember" -> {
                val b = JSONObject()
                for (k in listOf("add", "remove", "scope")) if (a.has(k)) b.put(k, a.get(k))
                hub("/api/voice/memory", "POST", b, 25)
            }
            else -> return """{"error":"unknown tool"}"""
        }
        return r.fold(
            { if (name == "set_controls" || name == "run_routine") afterAction(); it.toString() },
            { JSONObject().put("error", it.message ?: "failed").toString() },
        )
    }

    // Ending

    private fun playbackFinished() {
        _ui.update { it.copy(speaking = false) }
        refreshIdle()
    }

    /** Ends once the goodbye (or last reply) has finished playing; 6 s at most. */
    private fun endWhenQuiet(reason: String?) {
        endJob?.cancel()
        endJob = scope.launch {
            for (i in 0 until 30) {
                delay(200)
                if (state != VoiceState.LIVE) return@launch
                if (audio?.playing != true) break
            }
            disconnect(reason)
        }
    }

    /** Ends after `idleTimeout` seconds of true silence: nobody talking, no reply on the way. */
    private fun refreshIdle() {
        idleJob?.cancel(); idleJob = null
        val u = _ui.value
        if (u.state != VoiceState.LIVE || idleTimeout <= 0 || u.speaking || activeResponse || userSpeaking || toolJobs.isNotEmpty()) return
        val secs = idleTimeout
        idleJob = scope.launch {
            delay(secs * 1000L)
            disconnect("Ended after a while with no activity.")
        }
    }
}

/** The Realtime WebSocket (wss://api.openai.com/v1/realtime) authorised with the hub's ephemeral key. */
class RealtimeSocket(model: String, secret: String) : RealtimeTransport {
    override var onEvent: (String) -> Unit = {}
    override var onClose: (String?) -> Unit = {}
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var closedByUs = false

    private val ws: WebSocket = http.newWebSocket(
        Request.Builder().url("wss://api.openai.com/v1/realtime?model=${URLEncoder.encode(model, "UTF-8")}")
            .header("Authorization", "Bearer $secret").build(),
        object : WebSocketListener() {
            override fun onMessage(webSocket: WebSocket, text: String) { main.post { onEvent(text) } }
            override fun onMessage(webSocket: WebSocket, bytes: ByteString) { main.post { onEvent(bytes.utf8()) } }
            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) { webSocket.close(1000, null) }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                main.post { onClose(if (closedByUs || code == 1000) null else "Voice connection closed: ${reason.ifEmpty { "code $code" }}") }
            }
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (!closedByUs) main.post { onClose("Voice connection closed: ${t.message ?: "network error"}") }
            }
        },
    )

    override fun send(text: String) { ws.send(text) }
    override fun close() { closedByUs = true; ws.close(1000, null) }

    private companion object {
        val http: OkHttpClient by lazy { OkHttpClient.Builder().pingInterval(20, TimeUnit.SECONDS).readTimeout(0, TimeUnit.SECONDS).build() }
    }
}

/**
 * Microphone in (24 kHz mono PCM16, base64) and reply audio out, through the phone's
 * communication path so its echo canceller keeps the speaker out of the hub's voice detection.
 */
class AudioIO(context: Context) : VoiceAudio {
    override var onChunk: (String) -> Unit = {}
    override var onLevel: (Float) -> Unit = {}
    override var onPlaybackIdle: () -> Unit = {}
    @Volatile override var playing = false
        private set

    private val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val main = Handler(Looper.getMainLooper())
    private val queue = LinkedBlockingQueue<ByteArray>()
    @Volatile private var generation = 0
    @Volatile private var running = false
    private var record: AudioRecord? = null
    private var echo: AcousticEchoCanceler? = null
    private var track: AudioTrack? = null
    private var threads = listOf<Thread>()
    private var savedMode = AudioManager.MODE_NORMAL

    @SuppressLint("MissingPermission") // the voice screen only calls this once RECORD_AUDIO is granted
    override fun start() {
        startPlaybackOnly()
        val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, CHUNK * 4))
        if (rec.state != AudioRecord.STATE_INITIALIZED) { rec.release(); stop(); throw IllegalStateException("microphone unavailable") }
        record = rec
        if (AcousticEchoCanceler.isAvailable()) echo = AcousticEchoCanceler.create(rec.audioSessionId)?.apply { enabled = true }
        rec.startRecording()
        threads = threads + Thread({ capture(rec) }, "voice-mic").apply { start() }
    }

    override fun startPlaybackOnly() {
        savedMode = am.mode
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        speaker(true)
        val min = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val t = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
            .setBufferSizeInBytes(maxOf(min, PIECE * 4))
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
        track = t
        running = true
        t.play()
        threads = listOf(Thread({ playback(t) }, "voice-out").apply { start() })
    }

    override fun stop() {
        if (!running && track == null) return
        running = false
        runCatching { record?.stop() }
        threads.forEach { runCatching { it.join(500) } }
        threads = emptyList()
        echo?.release(); echo = null
        record?.release(); record = null
        runCatching { track?.stop() }
        track?.release(); track = null
        queue.clear()
        playing = false
        speaker(false)
        am.mode = savedMode
    }

    /** Replies come out of the loudspeaker, not the earpiece (iOS: defaultToSpeaker). */
    @Suppress("DEPRECATION")
    private fun speaker(on: Boolean) {
        if (Build.VERSION.SDK_INT >= 31) {
            if (on) am.availableCommunicationDevices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }?.let { am.setCommunicationDevice(it) }
            else am.clearCommunicationDevice()
        } else {
            am.isSpeakerphoneOn = on
        }
    }

    private fun capture(rec: AudioRecord) {
        val buf = ShortArray(CHUNK / 2)
        val bytes = ByteArray(CHUNK)
        while (running) {
            val n = rec.read(buf, 0, buf.size)
            if (n <= 0) { if (n < 0) break else continue }
            var sum = 0.0
            for (i in 0 until n) {
                val v = buf[i].toInt()
                bytes[2 * i] = (v and 0xFF).toByte()
                bytes[2 * i + 1] = (v shr 8 and 0xFF).toByte()
                val f = v / 32768.0
                sum += f * f
            }
            val b64 = Base64.encodeToString(bytes, 0, n * 2, Base64.NO_WRAP)
            val rms = min(1f, sqrt(sum / n).toFloat() * 4)
            main.post { if (running) { onChunk(b64); onLevel(rms) } }
        }
    }

    /** Writes queued reply audio in 20 ms pieces, so a barge-in cuts it off within one piece. */
    private fun playback(t: AudioTrack) {
        var written = 0L
        var gen = generation
        while (running) {
            if (gen != generation) {
                gen = generation
                runCatching { t.pause(); t.flush(); t.play() }
                written = 0
            }
            val chunk = queue.poll(50, TimeUnit.MILLISECONDS)
            if (chunk == null) {
                if (playing && gen == generation && t.playbackHeadPosition.toLong() >= written / 2) {
                    playing = false
                    main.post { if (gen == generation) onPlaybackIdle() }
                }
                continue
            }
            playing = true
            var off = 0
            while (off < chunk.size && running && gen == generation) {
                val n = t.write(chunk, off, min(PIECE, chunk.size - off))
                if (n <= 0) break
                off += n; written += n
            }
        }
    }

    /** Queue one reply chunk (base64 PCM16 24 kHz). */
    override fun play(base64: String) {
        val data = try { Base64.decode(base64, Base64.DEFAULT) } catch (_: IllegalArgumentException) { return }
        if (data.size < 2 || track == null) return
        playing = true
        queue.offer(data)
    }

    /** Drop whatever is queued (the person started talking over the reply). */
    override fun flush() {
        if (!playing) return
        generation++
        queue.clear()
        playing = false
        onPlaybackIdle()
    }

    private companion object {
        const val RATE = 24_000
        const val CHUNK = 4_800 // 100 ms of mic audio
        const val PIECE = 960 // 20 ms of reply audio
    }
}
