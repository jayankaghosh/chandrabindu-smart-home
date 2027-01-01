package com.chandrabindu.home.ui.tv.games

import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Typeface
import android.util.Base64
import android.util.LruCache
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.Cache
import okhttp3.CacheControl
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.TimeUnit
import kotlin.math.ceil
import kotlin.math.max

@OptIn(ExperimentalCoroutinesApi::class)
/** The hub's pictures, fonts and sounds for Game Nights: fetched once, and as big in memory as this TV shows them. */
class GamesFiles(private val context: Context, val base: String, val token: String, private val scope: CoroutineScope, private val onPicture: () -> Unit) {
    val http = client(context)
    // Few at a time: a cheap TV has little to unpack them with, and the page must keep moving meanwhile.
    private val few = Dispatchers.IO.limitedParallelism(3)
    private val fontDir = File(context.filesDir, "games-fonts")
    private val soundDir = File(context.cacheDir, "games-sounds")

    /** How many of the TV's pixels one of the page's is. */
    @Volatile var scale = 1.5f

    private val pics = object : LruCache<String, Pic>(memory()) {
        override fun sizeOf(key: String, value: Pic) = 1 + (value.bitmap?.allocationByteCount ?: 0) / 1024
    }
    private val short = object : ComponentCallbacks2 {
        // Those on the page are held by the page itself.
        override fun onTrimMemory(level: Int) = pics.evictAll()
        @Deprecated("Deprecated in Java") override fun onLowMemory() = pics.evictAll()
        override fun onConfigurationChanged(newConfig: Configuration) = Unit
    }

    init { context.registerComponentCallbacks(short) }

    fun close() = context.unregisterComponentCallbacks(short)

    private fun memory(): Int = (context.getSystemService(android.app.ActivityManager::class.java).memoryClass / 8).coerceIn(48, 96) * 1024

    fun request(path: String): Request.Builder {
        // Added to the address as it is, so it must not be able to change the host.
        require(path.startsWith("/"))
        return Request.Builder().url(base + path).header("Authorization", "Bearer $token")
    }

    /** null when the hub doesn't have it, or doesn't answer. */
    private fun bytes(path: String): ByteArray? = runCatching {
        val r = request(path)
        // A made picture is named by what is in it, and those that came with the hub don't change either.
        if (path.startsWith("/api/games/made/") || path.startsWith("/games/")) r.cacheControl(CacheControl.Builder().maxStale(365, TimeUnit.DAYS).build())
        http.newCall(r.build()).execute().use { if (it.isSuccessful) it.body.bytes() else null }
    }.getOrNull()

    // region pictures

    /** The picture at [src], [w] x [h] on the page. It may still be on its way. */
    fun picture(src: String, w: Float, h: Float): Pic {
        val size = max(w, h) * scale
        // One size for all that are nearly as big, so a photo isn't kept once for every place it is in.
        var need = 32
        while (need < size) need *= 2
        val key = "$need$src"
        synchronized(pics) {
            pics.get(key)?.let { return it }
            val pic = Pic()
            pics.put(key, pic)
            scope.launch(few) {
                for (turn in 0 until 4) {
                    if (turn > 0) delay(700L * turn)
                    val body = if (src.startsWith("data:")) runCatching { Base64.decode(src.substringAfter(','), Base64.DEFAULT) }.getOrNull() else bytes(src)
                    pic.bitmap = body?.let { decode(it, w * scale, h * scale) } ?: continue
                    break
                }
                pic.done.complete(Unit)
                synchronized(pics) {
                    // Now it is known how big it is. One that can't be had is asked for again the next time it is needed.
                    if (pics.remove(key) != null && pic.bitmap != null) pics.put(key, pic)
                }
                onPicture()
            }
            return pic
        }
    }

    private fun decode(b: ByteArray, w: Float, h: Float): Bitmap? = try {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, o)
        o.inJustDecodeBounds = false
        o.inSampleSize = 1
        while (o.outWidth / (o.inSampleSize * 2) >= ceil(w) && o.outHeight / (o.inSampleSize * 2) >= ceil(h)) o.inSampleSize *= 2
        // Straight to where the TV draws from, so the first frame with it isn't a slow one.
        o.inPreferredConfig = Bitmap.Config.HARDWARE
        BitmapFactory.decodeByteArray(b, 0, b.size, o) ?: BitmapFactory.decodeByteArray(b, 0, b.size, o.apply { inPreferredConfig = Bitmap.Config.ARGB_8888 })
    } catch (_: OutOfMemoryError) {
        pics.evictAll()
        null
    }

    // endregion

    // region fonts and sounds

    private val fonts = HashMap<String, Deferred<Typeface?>>()

    /** Goes up when a font has come, for what was measured with another. */
    @Volatile var fontsHere = 0
        private set

    fun font(name: String): Deferred<Typeface?>? {
        if (!name.matches(Regex("[a-z0-9-]+"))) return null
        return synchronized(fonts) {
            fonts[name]?.takeUnless { it.isCompleted && it.getCompleted() == null }
                ?: scope.async(Dispatchers.IO) {
                    val file = kept(fontDir, "$name.ttf", "/games/fonts/tv/$name.ttf")
                    // A font that can't be read is fetched afresh the next time.
                    val face = file?.let { f -> runCatching { Typeface.createFromFile(f) }.getOrNull().also { if (it == null) f.delete() } }
                    face.also { fontsHere++; onPicture() }
                }.also { fonts[name] = it }
        }
    }

    fun typeface(name: String): Typeface? = synchronized(fonts) { fonts[name] }?.takeIf { it.isCompleted && !it.isCancelled }?.getCompleted()

    fun sound(src: String): File? {
        val name = src.substringAfterLast('/')
        return if (name.matches(Regex("[\\w-]+\\.\\w+"))) kept(soundDir, name, src) else null
    }

    /** The file, from the hub the first time. Written under another name first, so half a file is never taken for one. */
    private fun kept(dir: File, name: String, src: String): File? {
        val f = File(dir, name)
        if (f.length() > 0) return f
        val b = bytes(src) ?: return null
        return runCatching {
            dir.mkdirs()
            val part = File.createTempFile("part", null, dir)
            part.writeBytes(b)
            f.takeIf { part.renameTo(it) }
        }.getOrNull()
    }

    // endregion

    private companion object {
        /** One for the app: two caches must not share a folder. */
        private var shared: OkHttpClient? = null
        @Synchronized fun client(context: Context) = shared ?: OkHttpClient.Builder()
            .cache(Cache(File(context.cacheDir, "games"), 64L * 1024 * 1024))
            .connectTimeout(5, TimeUnit.SECONDS).readTimeout(10, TimeUnit.SECONDS).callTimeout(20, TimeUnit.SECONDS)
            .build().also { shared = it }
    }
}
