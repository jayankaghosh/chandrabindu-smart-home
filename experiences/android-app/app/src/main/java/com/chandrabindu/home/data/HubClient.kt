package com.chandrabindu.home.data

import kotlinx.coroutines.suspendCancellableCoroutine
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

sealed class HubException(message: String) : Exception(message) {
    class Unreachable : HubException("Can't reach your home hub.")
    class Unauthorized : HubException("Your session has expired. Please sign in again.")
    class Server(val code: Int, message: String) : HubException(message)
    class BadResponse : HubException("Unexpected response from the hub.")
}

enum class Reachability { OK, UNREACHABLE, NOT_HUB }

/** What /api/metadata says. Old hubs have no hubId (sessions then key by address) and no onboarded flag. */
data class HubMeta(val name: String, val hubId: String?, val onboarded: Boolean, val lanUrl: String? = null)

/** Did our own hub (same id) answer? Anything else counts as the hub being gone. */
fun sameHub(probe: Probe, hubId: String?) = probe is Probe.Hub && probe.meta.hubId == hubId

sealed class Probe {
    data class Hub(val meta: HubMeta) : Probe()
    data object NotHub : Probe()
    data object Unreachable : Probe()
}

/**
 * Talks to the hub's REST API with the Bearer token native clients get from
 * /api/auth/login. Cookies stay on (persisted jar) because a room unlock is
 * recorded in the `shc_unlocks` cookie, which later commands must carry.
 */
class HubClient(base: String, val cookieJar: PersistentCookieJar) {
    @Volatile var base: String = normalize(base)
        private set
    @Volatile var token: String? = null

    private val http = OkHttpClient.Builder()
        .cookieJar(cookieJar)
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()

    // "Who are you?" is asked before the answer decides whether this server may see our
    // credentials, so the probe carries no cookies and no token at all.
    private val pingClient = OkHttpClient.Builder()
        .connectTimeout(3, TimeUnit.SECONDS)
        .readTimeout(3, TimeUnit.SECONDS)
        .callTimeout(4, TimeUnit.SECONDS)
        .build()

    // The event stream idles between messages; the gateway pings every 20s.
    private val streamClient = http.newBuilder()
        .readTimeout(90, TimeUnit.SECONDS)
        .callTimeout(0, TimeUnit.SECONDS)
        .build()

    val host: String get() = base.toHttpUrlOrNull()?.host ?: base

    fun setBase(raw: String) {
        base = normalize(raw)
    }

    private fun request(path: String, method: String, body: JSONObject?): Request {
        val b = Request.Builder().url(base + path).header("Accept", "application/json")
        token?.let { b.header("Authorization", "Bearer $it") }
        val rb = body?.toString()?.toRequestBody(JSON)
        when (method) {
            "GET" -> b.get()
            else -> b.method(method, rb ?: "{}".toRequestBody(JSON))
        }
        return b.build()
    }

    suspend fun send(
        path: String,
        method: String = "POST",
        body: JSONObject? = null,
        timeoutSec: Long = 25,
    ): JSONObject {
        val req = try {
            request(path, method, body)
        } catch (_: IllegalArgumentException) {
            throw HubException.Unreachable() // malformed address
        }
        return exec(req, timeoutSec)
    }

    /** Sends raw bytes (a .cnbdu import or restore, a multipart upload). */
    suspend fun sendBody(path: String, body: RequestBody, method: String = "POST", timeoutSec: Long = 60): JSONObject {
        val req = try {
            request(path, method, null).newBuilder().method(method, body).build()
        } catch (_: IllegalArgumentException) {
            throw HubException.Unreachable()
        }
        return exec(req, timeoutSec)
    }

    /** A file the hub hands out (an export or a backup): its bytes and suggested name. */
    suspend fun download(path: String, timeoutSec: Long = 60): Pair<ByteArray, String?> {
        val req = try {
            request(path, "GET", null)
        } catch (_: IllegalArgumentException) {
            throw HubException.Unreachable()
        }
        val call = http.newBuilder().readTimeout(timeoutSec, TimeUnit.SECONDS).build().newCall(req)
        return suspendCancellableCoroutine { cont ->
            call.enqueue(object : Callback {
                override fun onResponse(call: Call, response: Response) {
                    response.use { r ->
                        val outcome = runCatching {
                            if (r.code == 401) throw HubException.Unauthorized()
                            if (r.code !in 200..299) throw HubException.Server(r.code, errorOf(r.body.string()) ?: "Request failed (${r.code})")
                            val name = r.header("Content-Disposition")?.let { Regex("filename=\"?([^\";]+)").find(it)?.groupValues?.get(1) }
                            r.body.bytes() to name
                        }
                        if (cont.isActive) cont.resumeWith(outcome)
                    }
                }

                override fun onFailure(call: Call, e: IOException) {
                    if (cont.isActive) cont.resumeWithException(HubException.Unreachable())
                }
            })
            cont.invokeOnCancellation { runCatching { call.cancel() } }
        }
    }

    private suspend fun exec(req: Request, timeoutSec: Long): JSONObject {
        val client = if (timeoutSec == 25L) http else http.newBuilder().readTimeout(timeoutSec, TimeUnit.SECONDS).build()
        val r = try {
            client.newCall(req).awaitText()
        } catch (e: IOException) {
            throw HubException.Unreachable()
        }
        val text = r.text
        if (r.code == 401) throw HubException.Unauthorized()
        if (r.code !in 200..299) throw HubException.Server(r.code, errorOf(text) ?: "Request failed (${r.code})")
        if (text.isBlank()) return JSONObject()
        return try {
            JSONObject(text)
        } catch (_: Exception) {
            throw HubException.BadResponse()
        }
    }

    private fun errorOf(text: String): String? = try {
        JSONObject(text).optString("error").takeIf { it.isNotEmpty() }
    } catch (_: Exception) {
        null
    }

    suspend fun get(path: String, timeoutSec: Long = 25) = send(path, "GET", null, timeoutSec)

    /** Changes our own password; the hub hands back this device's new session token (or null). */
    suspend fun changePassword(current: String, new: String): String? {
        val req = request("/api/auth/password", "POST", JSONObject().put("currentPassword", current).put("newPassword", new))
        val r = try {
            http.newCall(req).awaitText()
        } catch (_: IOException) {
            throw HubException.Unreachable()
        }
        if (r.code == 401) throw HubException.Unauthorized()
        if (r.code !in 200..299) throw HubException.Server(r.code, errorOf(r.text) ?: "Request failed (${r.code})")
        return r.sessionCookie
    }

    /** Is the hub there, and is it really a hub (not some other box at that address)? */
    suspend fun probe(address: String = base): Probe {
        val req = try {
            Request.Builder().url("${normalize(address)}/api/metadata").header("Cache-Control", "no-cache").build()
        } catch (_: IllegalArgumentException) {
            return Probe.Unreachable
        }
        return try {
            pingClient.newCall(req).awaitText().let { r ->
                if (r.code != 200) return Probe.NotHub
                val meta = try {
                    Parse.meta(JSONObject(r.text))
                } catch (_: Exception) {
                    null
                }
                meta?.let { Probe.Hub(it) } ?: Probe.NotHub
            }
        } catch (_: IOException) {
            Probe.Unreachable
        }
    }

    suspend fun ping(): Reachability = when (probe()) {
        is Probe.Hub -> Reachability.OK
        Probe.NotHub -> Reachability.NOT_HUB
        Probe.Unreachable -> Reachability.UNREACHABLE
    }

    interface StreamHandler {
        fun onOpen()
        fun onEvent(name: String, data: String)
        /** code: 204 = hub has no live stream; 401 = session gone; else dropped. */
        fun onClosed(code: Int?)
    }

    /** Opens /api/events. The gateway writes `event: <name>` then a one-line `data: <json>`. */
    fun openEvents(handler: StreamHandler): EventSource {
        val req = request("/api/events", "GET", null).newBuilder()
            .header("Accept", "text/event-stream")
            .build()
        return EventSources.createFactory(streamClient).newEventSource(req, object : EventSourceListener() {
            override fun onOpen(eventSource: EventSource, response: Response) = handler.onOpen()

            override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) =
                handler.onEvent(type ?: "message", data)

            override fun onClosed(eventSource: EventSource) = handler.onClosed(null)

            override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                handler.onClosed(response?.code)
            }
        })
    }

    companion object {
        const val EXPECTED_NAME = "Chandrabindu Smart Home"
        private val JSON = "application/json".toMediaType()

        /** `Hub.Local:80/` -> `http://hub.local`: one spelling per address, so history and sessions don't split. */
        fun normalize(raw: String): String {
            var s = raw.trim()
            if (!s.lowercase().startsWith("http://") && !s.lowercase().startsWith("https://")) s = "http://$s"
            while (s.endsWith("/")) s = s.dropLast(1)
            val url = s.toHttpUrlOrNull() ?: return s
            val port = if (url.port == okhttp3.HttpUrl.defaultPort(url.scheme)) "" else ":${url.port}"
            val path = url.encodedPath.trimEnd('/')
            return "${url.scheme}://${url.host}$port$path"
        }
    }
}

data class TextResponse(val code: Int, val text: String, val sessionCookie: String? = null)

/**
 * Cancellable suspend wrapper for an OkHttp call. The body is read on OkHttp's
 * own thread, so callers on the main thread never touch the socket.
 */
suspend fun Call.awaitText(): TextResponse = suspendCancellableCoroutine { cont ->
    enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) {
            val result = try {
                response.use { r ->
                    // A password change re-issues this device's session only as a cookie.
                    val session = r.headers("Set-Cookie").firstNotNullOfOrNull { c ->
                        c.substringBefore(';').split('=', limit = 2).takeIf { it.size == 2 && it[0].trim() == "shc_session" }?.get(1)?.takeIf { it.isNotBlank() }
                    }
                    TextResponse(r.code, r.body.string(), session)
                }
            } catch (e: IOException) {
                if (cont.isActive) cont.resumeWithException(e)
                return
            }
            if (cont.isActive) cont.resume(result)
        }

        override fun onFailure(call: Call, e: IOException) {
            if (cont.isActive) cont.resumeWithException(e)
        }
    })
    cont.invokeOnCancellation { runCatching { cancel() } }
}
