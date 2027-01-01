package com.chandrabindu.home.ui.tv.games

import android.os.SystemClock
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.Callback
import okhttp3.Call
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/** The least "clock here minus the hub's clock" seen: the message that was on its way the shortest is the nearest to the truth. */
class Clocks {
    @Volatile private var skew = Double.MAX_VALUE

    /** [fresh]: the first one of a stream. */
    fun heard(local: Long, hub: Double, fresh: Boolean) {
        val d = local - hub
        // Much more than before can only be that the hub's clock was set back.
        if (d < skew || (fresh && d - skew > 5_000)) skew = d
    }
    fun hub(local: Long) = local - (if (skew == Double.MAX_VALUE) 0.0 else skew)
    fun local(hub: Double) = (hub + (if (skew == Double.MAX_VALUE) 0.0 else skew)).toLong()
}

/** One message with what the app knows about when it came. */
class Heard(val m: Message, val at: Long)

/**
 * The line to the hub: its messages in order, and what the remote does back. A line that drops is opened again with the
 * same [sid], and the hub sends the page as it is.
 */
class GamesLink(private val files: GamesFiles, private val sid: String, private val clocks: Clocks, private val scope: CoroutineScope, private val keep: () -> String?, private val on: On) {
    interface On {
        /** On another thread, the moment it comes: whatever it needs can be asked for already. */
        fun coming(m: Message)
        fun open(yes: Boolean)
        /** The hub says no: [code] 403 is away from home, 404 a hub older than this app, 429 one with too many TVs. */
        fun refused(code: Int)
        /** Back was pressed, and there was no hub to say what it does. */
        fun backAlone()
    }

    val messages = Channel<Heard>(Channel.UNLIMITED)
    private val todo = Channel<JSONObject>(Channel.UNLIMITED)
    private var source: EventSource? = null
    private var line: Job? = null
    var isOpen = false
        private set

    // The hub says something every 10 s. Nothing for 25 s is a dead line.
    private val stream = files.http.newBuilder().readTimeout(25, TimeUnit.SECONDS).callTimeout(0, TimeUnit.SECONDS).cache(null).build()
    private val quick = files.http.newBuilder().callTimeout(6, TimeUnit.SECONDS).cache(null).build()

    init {
        // One after the other, in the order they were pressed.
        scope.launch {
            for (o in todo) {
                val code = withContext(Dispatchers.IO) { runCatching { quick.newCall(post(o)).execute().use { it.code } }.getOrNull() }
                // No hub there, whether it is silent or what stands before it answers in its place.
                val gone = code == null || code >= 500
                // The line that is open leads nowhere. After a 404 the hub is there again, with another page.
                if (gone || code == 404) source?.cancel()
                if (!gone) continue
                // What was pressed while nobody listened must not all happen later.
                val dropped = generateSequence(o) { todo.tryReceive().getOrNull() }.toList()
                if (dropped.any { it.has("back") }) on.backAlone()
            }
        }
    }

    fun start() {
        if (line?.isActive == true) return
        line = scope.launch {
            var wait = 1_000L
            while (true) {
                val began = SystemClock.uptimeMillis()
                val code = listen()
                if (code == 403 || code == 404 || code == 429) on.refused(code)
                if (SystemClock.uptimeMillis() - began > 10_000) wait = 1_000L
                delay(wait)
                wait = (wait + 1_000).coerceAtMost(5_000)
            }
        }
    }

    fun stop() {
        line?.cancel()
        line = null
        source?.cancel()
        source = null
        isOpen = false
    }

    /** Until the line drops. What the hub answered, when that was a no. */
    private suspend fun listen(): Int? {
        val over = CompletableDeferred<Int?>()
        val url = (files.base + "/api/games/screen").toHttpUrl().newBuilder().addQueryParameter("sid", sid).apply { keep()?.let { addQueryParameter("keep", it) } }.build()
        val req = files.request("/").url(url).header("Accept", "text/event-stream").build()
        source = EventSources.createFactory(stream).newEventSource(req, object : EventSourceListener() {
            private var fresh = true
            override fun onOpen(eventSource: EventSource, response: Response) { scope.launch { if (!over.isCompleted) { isOpen = true; on.open(true) } } }
            override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) {
                // Without an answer the hub takes this TV for gone, and holds the game.
                if (type == "beat") send("here", 1)
                if (type != null && type != "message") return
                val now = SystemClock.uptimeMillis()
                val m = Message.parse(data) ?: return
                m.now?.let { clocks.heard(now, it, fresh) }
                fresh = false
                on.coming(m)
                messages.trySend(Heard(m, now))
            }
            override fun onClosed(eventSource: EventSource) { over.complete(null) }
            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) { over.complete(response?.code) }
        })
        val code = over.await()
        isOpen = false
        on.open(false)
        return code
    }

    fun press(id: Int) = send("press", id)
    fun focus(id: Int) = send("focus", id)
    fun back() = send("back", 1)
    private fun send(what: String, v: Int) { todo.trySend(JSONObject().put("sid", sid).put(what, v)) }

    /** The last thing said, when the screen itself is already gone. */
    fun bye() = quick.newCall(post(JSONObject().put("sid", sid).put("bye", 1))).enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) = Unit
        override fun onResponse(call: Call, response: Response) = response.close()
    })

    private fun post(o: JSONObject) = files.request("/api/games/screen").post(o.toString().toRequestBody("application/json".toMediaType())).build()
}
