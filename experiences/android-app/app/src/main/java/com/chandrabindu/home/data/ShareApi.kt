package com.chandrabindu.home.data

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/** A refusal or failure from /api/share. status 0 = no answer; [lanOnly] = off the home Wi-Fi (or no LAN address). */
class ShareException(val status: Int, val code: String? = null) : Exception(code ?: "network") {
    val lanOnly get() = status == 403 && code == "lanOnly"
}

data class ShareHello(val peerId: String, val peerToken: String, val name: String, val guest: Boolean)

/**
 * The hub's /api/share routes, always on the verified LAN address ([base] waits briefly while it is
 * re-checked and gives null off the home Wi-Fi). [http] carries no cookie jar; the Bearer token only
 * names the peer on hello.
 */
class ShareApi(private val http: OkHttpClient, private val base: suspend () -> String?, private val token: () -> String?) {
    @Volatile var peerId = ""
        private set
    @Volatile var peerToken = ""
        private set

    private val stream = http.newBuilder().readTimeout(90, TimeUnit.SECONDS).callTimeout(0, TimeUnit.SECONDS).build()
    // The hub holds a relay GET (or a full queue's PUT) for up to 25 s.
    private val relayHttp = http.newBuilder().readTimeout(40, TimeUnit.SECONDS).writeTimeout(40, TimeUnit.SECONDS).build()

    private suspend fun url(path: String, vararg q: Pair<String, String>): HttpUrl {
        val b = base()?.toHttpUrlOrNull() ?: throw ShareException(403, "lanOnly")
        return b.newBuilder().encodedPath(path).apply { q.forEach { (k, v) -> addQueryParameter(k, v) } }.build()
    }

    private fun auth() = arrayOf("peerId" to peerId, "peerToken" to peerToken)

    private suspend fun post(path: String, body: JSONObject, withToken: Boolean = false): JSONObject {
        val req = Request.Builder().url(url(path)).post(body.toString().toRequestBody(JSON))
            .apply { if (withToken) token()?.let { header("Authorization", "Bearer $it") } }.build()
        val r = try { http.newCall(req).awaitText() } catch (_: IOException) { throw ShareException(0) }
        val o = try { JSONObject(r.text.ifBlank { "{}" }) } catch (_: Exception) { JSONObject() }
        if (r.code !in 200..299) throw ShareException(r.code, o.optString("error").ifEmpty { null })
        return o
    }

    suspend fun hello(role: String, device: String): ShareHello {
        val o = post("/api/share/hello", JSONObject().put("role", role).put("device", device), withToken = true)
        return ShareHello(o.getString("peerId"), o.getString("peerToken"), o.optString("name"), o.optBoolean("guest")).also {
            peerId = it.peerId
            peerToken = it.peerToken
        }
    }

    /** The HTTP status (0 = no answer). */
    suspend fun signal(to: String, type: String, data: JSONObject = JSONObject()): Int = try {
        post("/api/share/signal", JSONObject().put("peerId", peerId).put("peerToken", peerToken).put("to", to).put("type", type).put("data", data))
        200
    } catch (e: ShareException) {
        e.status
    }

    suspend fun bye(id: String = peerId, token: String = peerToken) {
        runCatching { post("/api/share/bye", JSONObject().put("peerId", id).put("peerToken", token)) }
    }

    interface Events {
        fun onEvent(type: String, data: JSONObject)
        /** The stream ended or failed (status 0 when the hub didn't answer). Also called after our own cancel. */
        fun onFailure(e: ShareException)
    }

    suspend fun events(listener: Events): EventSource {
        val req = Request.Builder().url(url("/api/share/events", *auth())).header("Accept", "text/event-stream").build()
        return EventSources.createFactory(stream).newEventSource(req, object : EventSourceListener() {
            override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) {
                val o = try { JSONObject(data) } catch (_: Exception) { return }
                listener.onEvent(type ?: "message", o)
            }

            override fun onClosed(eventSource: EventSource) = listener.onFailure(ShareException(0))

            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                val code = response?.code ?: 0
                val err = runCatching { JSONObject(response?.body?.string().orEmpty()).optString("error") }.getOrNull()?.ifEmpty { null }
                listener.onFailure(ShareException(code, err))
            }
        })
    }

    /** Status and the hub's JSON answer (`expected` on a 409). */
    suspend fun relayPut(to: String, file: String, seq: Int, bytes: ByteArray, len: Int): Pair<Int, JSONObject> {
        val req = Request.Builder().url(url("/api/share/relay", *auth(), "to" to to, "file" to file, "seq" to "$seq"))
            .put(bytes.toRequestBody(BYTES, 0, len)).build()
        val r = try { relayHttp.newCall(req).awaitText() } catch (_: IOException) { return 0 to JSONObject() }
        return r.code to (try { JSONObject(r.text.ifBlank { "{}" }) } catch (_: Exception) { JSONObject() })
    }

    /** Status and the piece (200 only). */
    suspend fun relayGet(from: String, file: String, seq: Int): Pair<Int, ByteArray?> {
        val req = Request.Builder().url(url("/api/share/relay", *auth(), "from" to from, "file" to file, "seq" to "$seq")).build()
        return try {
            relayHttp.newCall(req).awaitBytes()
        } catch (_: IOException) {
            0 to null
        }
    }

    private companion object {
        val JSON = "application/json".toMediaType()
        val BYTES = "application/octet-stream".toMediaType()
    }
}

private suspend fun okhttp3.Call.awaitBytes(): Pair<Int, ByteArray?> = kotlinx.coroutines.suspendCancellableCoroutine { cont ->
    enqueue(object : okhttp3.Callback {
        override fun onResponse(call: okhttp3.Call, response: Response) {
            val r = try {
                response.use { it.code to (if (it.code == 200) it.body.bytes() else null) }
            } catch (e: IOException) {
                if (cont.isActive) cont.resumeWith(Result.failure(e))
                return
            }
            if (cont.isActive) cont.resumeWith(Result.success(r))
        }

        override fun onFailure(call: okhttp3.Call, e: IOException) {
            if (cont.isActive) cont.resumeWith(Result.failure(e))
        }
    })
    cont.invokeOnCancellation { runCatching { cancel() } }
}
