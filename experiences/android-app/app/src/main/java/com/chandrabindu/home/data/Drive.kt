package com.chandrabindu.home.data

import android.content.ContentResolver
import android.net.Uri
import android.provider.OpenableColumns
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import org.json.JSONObject
import java.io.IOException
import java.io.InputStream

enum class DriveKind { FOLDER, IMAGE, VIDEO, AUDIO, PDF, TEXT, OTHER }

data class DriveEntry(val path: String, val name: String, val parent: String, val owner: String, val kind: DriveKind, val size: Long, val mtime: Long,
    /** Visible to the whole house: shared itself or by a folder above ([sharedVia] is that folder's path). */
    val shared: Boolean = false, val sharedVia: String? = null,
    /** The rest is from the library, on the TV only (DriveLibrary). */
    val title: String? = null, val year: Int? = null, val description: String? = null,
    val genres: List<String> = emptyList(), val keywords: List<String> = emptyList(), val found: List<String> = emptyList(), val poster: String? = null, val backdrop: String? = null,
)

data class DriveStatus(val enabled: Boolean, val connected: Boolean, val lanUrl: String?)

/** What the Drive screen works out from a path. */
object DriveRules {
    /** The folders above and at [path] with their paths, without those where [scope] starts: Drive/<person>, Drive, Theatre. */
    fun crumbs(path: String, scope: String): List<Pair<String, String>> {
        val segs = path.split('/').filter { it.isNotEmpty() }
        val skip = if (scope == "mine") 2 else 1
        return segs.drop(skip).mapIndexed { i, name -> name to segs.take(skip + i + 1).joinToString("/") }
    }
}

data class DriveList(val entries: List<DriveEntry>, val path: String, val canWrite: Boolean)

/**
 * status 0 = no answer from the hub. [lanUrl] is set only for a 403 "lanOnly". [local] means the
 * app raised it itself without asking the hub (no LAN address right now), so it can pass.
 */
class DriveException(message: String, val status: Int, val lanUrl: String? = null, val offset: Long? = null, val lanOnly: Boolean = false, val local: Boolean = false) : Exception(message) {
    val notConnected get() = status == 503

    /** A refusal from the hub (4xx other than 409/413): sending again won't help. */
    val refused get() = !local && status in 400..499 && status != 409 && status != 413
}

private val KINDS = mapOf(
    DriveKind.IMAGE to "jpg jpeg png gif webp heic heif bmp",
    DriveKind.VIDEO to "mp4 m4v mov webm mkv",
    DriveKind.AUDIO to "mp3 m4a aac wav flac ogg opus",
    DriveKind.PDF to "pdf",
    DriveKind.TEXT to "txt md csv json log",
).mapValues { it.value.split(' ').toSet() }

/** Same table as the hub's lib/drivePaths.ts. */
fun kindOf(name: String, isDir: Boolean): DriveKind {
    if (isDir) return DriveKind.FOLDER
    // Like extname: a leading dot alone is not an extension.
    val ext = name.lastIndexOf('.').takeIf { it > 0 }?.let { name.substring(it + 1).lowercase() } ?: ""
    return KINDS.entries.firstOrNull { ext in it.value }?.key ?: DriveKind.OTHER
}

/** A long list from the hub, [part] by part: the entries from an offset, and how many there are in all (0 from an older hub, which gives only the first part). */
suspend fun allParts(part: suspend (Int) -> Pair<List<DriveEntry>, Int>): List<DriveEntry> {
    // By path: a file added meanwhile moves the rest along, and one can come twice.
    val all = LinkedHashMap<String, DriveEntry>()
    var offset = 0
    while (true) {
        val (entries, total) = part(offset)
        entries.forEach { all[it.path] = it }
        offset += entries.size
        if (entries.isEmpty() || offset >= total) return all.values.toList()
    }
}

object DriveParse {
    fun entry(o: JSONObject) = DriveEntry(
        o.getString("path"), o.getString("name"), o.optString("parent"), o.optString("owner"),
        runCatching { DriveKind.valueOf(o.optString("kind").uppercase()) }.getOrDefault(DriveKind.OTHER),
        o.optLong("size"), o.optLong("mtime"),
        o.optBoolean("shared"), o.optString("sharedVia").ifEmpty { null },
    )

    fun entries(o: JSONObject): List<DriveEntry> = o.optJSONArray("entries")?.let { a -> (0 until a.length()).map { entry(a.getJSONObject(it)) } } ?: emptyList()

    fun list(o: JSONObject) = DriveList(entries(o), o.optString("path"), o.optBoolean("canWrite"))
}

const val DRIVE_UNCONFIRMED = "Couldn't confirm the upload. Check the folder before trying again."

/**
 * The hub's /api/drive routes. [baseUrl] is the LAN address (null when off the home Wi-Fi) and
 * [http] should carry no cookie jar: the Bearer [token] is all the drive needs.
 */
class DriveApi(
    private val http: OkHttpClient,
    private val baseUrl: () -> String?,
    private val token: () -> String?,
    // Uploads call this before each request: the LAN address is briefly null while it is re-checked.
    private val awaitBase: suspend () -> Unit = {},
) {
    private fun url(path: String, vararg q: Pair<String, String?>): okhttp3.HttpUrl {
        val base = baseUrl() ?: throw DriveException("Connect to your home Wi-Fi to use the drive.", 403, lanOnly = true, local = true)
        val root = try { base.toHttpUrl() } catch (_: IllegalArgumentException) { throw DriveException("Can't reach your home hub.", 0) }
        return root.newBuilder().encodedPath(path).apply { q.forEach { (k, v) -> if (v != null) addQueryParameter(k, v) } }.build()
    }

    private fun req(u: okhttp3.HttpUrl) = Request.Builder().url(u).header("Accept", "application/json").apply { token()?.let { header("Authorization", "Bearer $it") } }

    private suspend fun run(r: Request.Builder, body: RequestBody? = null, method: String = "GET"): JSONObject {
        val request = r.method(method, body).build()
        val res = try {
            http.newCall(request).awaitText()
        } catch (e: IOException) {
            throw DriveException("Can't reach your home hub.", 0)
        }
        val o = try { JSONObject(res.text.ifBlank { "{}" }) } catch (_: Exception) { JSONObject() }
        if (res.code in 200..299) return o
        val lanOnly = res.code == 403 && o.optString("error") == "lanOnly"
        throw DriveException(
            o.optString("error").ifEmpty { "Something went wrong" }, res.code,
            if (lanOnly) o.optString("lanUrl").ifEmpty { null } else null, if (o.has("offset")) o.optLong("offset") else null, lanOnly,
        )
    }

    private fun json(o: JSONObject) = o.toString().toRequestBody(JSON)

    suspend fun status(): DriveStatus = run(req(url("/api/drive/status"))).let {
        DriveStatus(it.optBoolean("enabled"), it.optBoolean("connected"), it.optString("lanUrl").ifEmpty { null })
    }

    /** [scope]: "mine", "others" (what other people share), "theatre", or "shared", everything one may see. */
    suspend fun list(scope: String, path: String, kind: String? = null, sort: String = "name", order: String = "asc"): DriveList =
        DriveParse.list(run(req(url("/api/drive/list", "scope" to scope, "path" to path.ifEmpty { null }, "kind" to kind?.takeIf { it != "all" }, "sort" to sort, "order" to order))))

    /** An empty [q] lists every entry (of [kind]), newest first; the hub caps [limit] at 1000. */
    suspend fun search(q: String, scope: String, kind: String? = null): List<DriveEntry> =
        DriveParse.entries(run(req(url("/api/drive/search", "scope" to scope, "q" to q, "kind" to kind?.takeIf { it != "all" }))))

    /** Every video in Theatre, part by part. */
    suspend fun videos(): List<DriveEntry> = allParts { offset ->
        run(req(url("/api/drive/search", "scope" to "theatre", "own" to "1", "q" to "", "kind" to "video", "limit" to "1000", "offset" to "$offset")))
            .let { DriveParse.entries(it) to it.optInt("total") }
    }

    /** Likes, dislikes and what they suggest. [wait] gives the hub time to look for new titles (up to a minute). */
    suspend fun taste(wait: Boolean = false): Taste = Taste.parse(run(req(url("/api/drive/taste", "wait" to if (wait) "1" else null))))

    /** 1 likes it, -1 dislikes it, 0 takes that back. */
    suspend fun rate(id: String, rating: Int): Taste = Taste.parse(run(req(url("/api/drive/taste")), json(JSONObject().put("id", id).put("rating", rating)), "PUT"))

    /** The hub's AI says which films and series fit what was typed, and keeps [q] on them in the library. */
    suspend fun aiSearch(q: String): Found = Found.parse(run(req(url("/api/drive/ai-search")), json(JSONObject().put("q", q)), "POST"))

    /** What this person still has to agree to before the video at [path] starts. A hub from before this (404) asks nothing. */
    suspend fun confirmations(path: String): List<Confirmation> = try {
        Confirmation.parse(run(req(url("/api/drive/confirm", "path" to path))))
    } catch (e: DriveException) {
        if (e.status == 404) emptyList() else throw e
    }

    /** What the player's About shows; null when the library doesn't list the video, or the hub is from before this. */
    suspend fun about(path: String): About? = try {
        About.parse(run(req(url("/api/drive/about", "path" to path))))
    } catch (e: DriveException) {
        if (e.status == 404) null else throw e
    }

    suspend fun confirm(path: String, id: String) {
        run(req(url("/api/drive/confirm")), json(JSONObject().put("path", path).put("id", id)), "POST")
    }

    /** A picture of the hub's own, by its path there. */
    fun pictureUrl(src: String): String? = runCatching { url(src).toString() }.getOrNull()

    /** This TV's places in, this person's latest from every device out. */
    suspend fun places(mine: Places): Places = DrivePlaces.parse(run(req(url("/api/drive/places")), json(DrivePlaces.json(mine)), "PUT"))

    /** Null off the home Wi-Fi. Fetch with the Bearer token (the hub has no signed links). */
    fun fileUrl(path: String, download: Boolean = false): String? =
        runCatching { url("/api/drive/file", "path" to path, "download" to if (download) "1" else null).toString() }.getOrNull()

    /** 320 px, or a 1280 px frame for a backdrop. Cover art for music; 404 when there's none (or no ffmpeg on the hub). */
    fun thumbUrl(path: String, backdrop: Boolean = false): String? =
        runCatching { url("/api/drive/thumb", "path" to path, "size" to if (backdrop) "backdrop" else null).toString() }.getOrNull()

    /** The picture at [sec] seconds into a film, 320 px. */
    fun frameUrl(path: String, sec: Long): String? =
        runCatching { url("/api/drive/frame", "path" to path, "t" to "$sec").toString() }.getOrNull()

    suspend fun folder(path: String, name: String): String =
        run(req(url("/api/drive/folder")), json(JSONObject().put("path", path).put("name", name)), "POST").getString("path")

    suspend fun rename(path: String, name: String): String =
        run(req(url("/api/drive/entry")), json(JSONObject().put("path", path).put("name", name)), "PATCH").getString("path")

    suspend fun move(path: String, to: String): String =
        run(req(url("/api/drive/entry")), json(JSONObject().put("path", path).put("to", to)), "PATCH").getString("path")

    /** Owner or admin, inside a user's folder. 409 "Shared by folder X" when a folder above is shared. */
    suspend fun setShared(path: String, on: Boolean) {
        run(req(url("/api/drive/share")), json(JSONObject().put("path", path).put("shared", on)), "PUT")
    }

    suspend fun delete(path: String) {
        run(req(url("/api/drive/entry")), json(JSONObject().put("path", path)), "DELETE")
    }

    /**
     * Streams one slice of the file, so nothing bigger than a buffer is ever in memory. OkHttp runs
     * this on its own thread, where anything but an IOException (a revoked Uri grant throws
     * SecurityException) would crash the app, so everything else is turned into one.
     */
    internal class Slice(val open: () -> InputStream, val offset: Long, val length: Long, val onSent: (Long) -> Unit) : RequestBody() {
        override fun contentType() = "application/octet-stream".toMediaType()
        override fun contentLength() = length
        override fun writeTo(sink: BufferedSink) {
            try {
                send(sink)
            } catch (e: IOException) {
                throw e
            } catch (e: Exception) {
                throw IOException("Can't read the file", e)
            }
        }

        private fun send(sink: BufferedSink) {
            open().use { ins ->
                var skip = offset
                while (skip > 0) {
                    val n = ins.skip(skip)
                    if (n <= 0) throw IOException("File ended early")
                    skip -= n
                }
                val buf = ByteArray(64 * 1024)
                var left = length
                var sent = 0L
                while (left > 0) {
                    val n = ins.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
                    if (n < 0) throw IOException("File ended early")
                    sink.write(buf, 0, n)
                    left -= n
                    sent += n
                    onSent(sent)
                }
            }
        }
    }

    /**
     * Upload a content Uri into [dir] in the hub's chunk size. A failed chunk is retried 3 times,
     * first asking the hub where its copy ends. A 404 after a failure means the hub may have
     * finished the file, so we stop and say we couldn't confirm.
     */
    suspend fun upload(resolver: ContentResolver, uri: Uri, dir: String, onProgress: (Long) -> Unit) {
        val (name, size) = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst() && !c.isNull(1)) c.getString(0).orEmpty() to c.getLong(1) else null
        }?.takeIf { it.first.isNotBlank() && it.second >= 0 } ?: throw DriveException("Can't read that file.", 0)
        uploadSlices(name, size, dir, { resolver.openInputStream(uri) ?: throw IOException("Can't open file") }, onProgress)
    }

    internal suspend fun uploadSlices(name: String, size: Long, dir: String, open: () -> InputStream, onProgress: (Long) -> Unit, pause: suspend (Long) -> Unit = { delay(it) }) {
        suspend fun call(path: String, body: RequestBody? = null, method: String = "GET", vararg q: Pair<String, String?>): JSONObject {
            awaitBase()
            return run(req(url(path, *q)), body, method)
        }
        val start = call("/api/drive/upload", json(JSONObject().put("dir", dir).put("name", name).put("size", size)), "POST")
        val id = start.getString("uploadId")
        val chunk = start.getLong("chunkSize")
        var offset = start.optLong("offset")
        var failures = 0
        // An empty file still needs one (empty) PUT to finish.
        while (true) {
            val end = minOf(size, offset + chunk)
            try {
                val base = offset
                val res = call("/api/drive/upload/$id", Slice(open, offset, end - offset) { onProgress(base + it) }, "PUT", "offset" to offset.toString())
                failures = 0
                if (res.optBoolean("done")) break
                offset = if (res.has("offset")) res.getLong("offset") else end
            } catch (e: CancellationException) {
                throw e
            } catch (e: DriveException) {
                if (e.refused || ++failures > 3) throw e
                pause(500L shl (failures - 1))
                offset = try {
                    call("/api/drive/upload/$id").getLong("offset")
                } catch (s: DriveException) {
                    if (s.status == 404) throw DriveException(DRIVE_UNCONFIRMED, 404)
                    throw s
                }
            }
        }
        onProgress(size)
    }

    companion object {
        private val JSON = "application/json".toMediaType()

        /** The byte ranges still to send, each at most [chunk] long. */
        fun plan(size: Long, chunk: Long, from: Long = 0): List<LongRange> =
            generateSequence(from) { it + chunk }.takeWhile { it < size }.map { it..minOf(it + chunk, size) - 1 }.toList()
    }
}
