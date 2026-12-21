package com.chandrabindu.home.data

import android.app.DownloadManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** At most [limit] bytes (InputStream.readNBytes needs Android 13). */
internal fun InputStream.readUpTo(limit: Int): ByteArray {
    val out = ByteArrayOutputStream()
    val buf = ByteArray(8 * 1024)
    while (out.size() < limit) {
        val n = read(buf, 0, minOf(buf.size, limit - out.size()))
        if (n < 0) break
        out.write(buf, 0, n)
    }
    return out.toByteArray()
}

/**
 * Fetches drive files (thumbnails, images, PDFs, text). The hub has no signed links, so every
 * request carries the Bearer token; a request with no URL (off the home Wi-Fi) fails at once.
 */
object DriveMedia {
    // No cookie jar: the Bearer token is all the drive needs, and nothing else is sent.
    private val http = OkHttpClient.Builder().connectTimeout(5, TimeUnit.SECONDS).readTimeout(60, TimeUnit.SECONDS).build()

    private val cache = object : LruCache<String, Bitmap>(24 * 1024 * 1024) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }

    private suspend fun <T> Call.await(read: (Response) -> T): T = suspendCancellableCoroutine { cont ->
        cont.invokeOnCancellation { cancel() }
        enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { if (cont.isActive) cont.resumeWithException(e) }
            override fun onResponse(call: Call, response: Response) {
                // This is OkHttp's thread: nothing may escape it, not even an Error.
                val r = try { response.use(read) } catch (e: Throwable) { if (cont.isActive) cont.resumeWithException(e); return }
                if (cont.isActive) cont.resume(r)
            }
        })
    }

    private fun req(url: String, token: String?, range: String? = null) =
        Request.Builder().url(url).apply {
            token?.let { header("Authorization", "Bearer $it") }
            range?.let { header("Range", it) }
        }.build()

    /**
     * The image at [url] downsampled to at most [maxSide] pixels, or null if it can't be had.
     * [cache] false keeps it out of the shared cache (the TV holds only what's on screen).
     */
    suspend fun bitmap(url: String?, token: String?, maxSide: Int, cache: Boolean = true): Bitmap? {
        if (url == null) return null
        val key = "$maxSide|$url"
        if (cache) this.cache.get(key)?.let { return it }
        return try {
            val bytes = http.newCall(req(url, token)).await { r -> if (r.isSuccessful) r.body.bytes() else null } ?: return null
            withContext(Dispatchers.Default) {
                val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
                val longest = maxOf(o.outWidth, o.outHeight)
                var sample = 1
                while (longest / (sample * 2) >= maxSide) sample *= 2
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply {
                    inSampleSize = sample
                    // Sampling halves only, so scale the rest of the way while decoding: never more than maxSide.
                    if (longest / sample > maxSide) { inScaled = true; inDensity = longest / sample; inTargetDensity = maxSide }
                })
            }?.also { if (cache) this.cache.put(key, it) }
        } catch (e: IOException) {
            null
        } catch (e: OutOfMemoryError) {
            null // a huge photo on a small TV heap: no picture beats a crash
        }
    }

    /** The first [limit] bytes as text. */
    suspend fun text(url: String?, token: String?, limit: Int = 1024 * 1024): String? {
        if (url == null) return null
        return try {
            http.newCall(req(url, token, "bytes=0-${limit - 1}")).await { r -> if (r.isSuccessful) r.body.byteStream().use { it.readUpTo(limit).decodeToString() } else null }
        } catch (e: IOException) {
            null
        }
    }

    /** Saves the file to the cache folder (for the PDF renderer) and returns it. */
    suspend fun toCache(context: Context, url: String?, token: String?, name: String): File? {
        if (url == null) return null
        val dir = File(context.cacheDir, "drive").apply { mkdirs() }
        val out = File(dir, "view-" + name.replace(Regex("[^A-Za-z0-9._-]"), "_"))
        return try {
            http.newCall(req(url, token)).await { r ->
                if (!r.isSuccessful) return@await null
                out.outputStream().use { o -> r.body.byteStream().use { it.copyTo(o) } }
                out
            }
        } catch (e: Exception) {
            out.delete() // a half-written copy is no use to anyone
            if (e is IOException) null else throw e
        }
    }

    /** Hands the file to the system downloader (shows its own notification). False when it can't start. */
    fun download(context: Context, url: String?, token: String?, name: String): Boolean {
        if (url == null) return false
        val safe = name.replace('/', '_').ifBlank { "download" }
        return runCatching {
            val r = DownloadManager.Request(Uri.parse(url))
                .setTitle(safe)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            token?.let { r.addRequestHeader("Authorization", "Bearer $it") }
            // Public Downloads needs no permission from Android 10; older versions keep it app-private.
            if (Build.VERSION.SDK_INT >= 29) r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safe)
            else r.setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, safe)
            context.getSystemService(DownloadManager::class.java).enqueue(r)
        }.isSuccess
    }
}
