package com.chandrabindu.home.ui.tv.games

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

@OptIn(ExperimentalCoroutinesApi::class)
/** What Game Nights sounds like: short sounds at their moment, one tune under them, and words read aloud. All on the main thread. */
class GamesSound(private val context: Context, private val files: GamesFiles, private val scope: CoroutineScope) {
    private val loading = ConcurrentHashMap<Int, CompletableDeferred<Boolean>>()
    private val pool = SoundPool.Builder().setMaxStreams(12)
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        .build().apply { setOnLoadCompleteListener { _, id, status -> loading.getOrPut(id) { CompletableDeferred() }.complete(status == 0) } }
    private val loaded = HashMap<String, Deferred<Int?>>()
    private val waiting = HashSet<Job>()
    private val playing = ArrayDeque<Int>()
    private var here = true

    /** Plays it at [at] on SystemClock.uptimeMillis. */
    fun play(src: String, at: Long) {
        if (!here) return
        val sound = loaded[src]?.takeUnless { it.isCompleted && it.getCompleted() == null } ?: scope.async {
            val f = withContext(Dispatchers.IO) { files.sound(src) } ?: return@async null
            val id = pool.load(f.path, 1)
            id.takeIf { loading.getOrPut(id) { CompletableDeferred() }.await() }
        }.also { loaded[src] = it }
        val job = scope.launch {
            val id = sound.await() ?: return@launch
            delay(at - SystemClock.uptimeMillis())
            // A cheer long after the goal is worse than none.
            if (SystemClock.uptimeMillis() - at > LATE_MS) return@launch
            playing += pool.play(id, 1f, 1f, 1, 0, 1f)
            if (playing.size > 12) playing.removeFirst()
        }
        waiting += job
        job.invokeOnCompletion { scope.launch { waiting -= job } }
    }

    fun quiet() {
        waiting.toList().forEach { it.cancel() }
        playing.forEach(pool::stop)
        playing.clear()
        voice?.stop()
        toSay = null
    }

    // region the tune

    private var player: ExoPlayer? = null
    private var tune: Music? = null
    private var fade: Job? = null

    fun music(m: Music?) {
        val old = tune
        tune = m
        if (m == null && player == null) return
        val p = player ?: ExoPlayer.Builder(context)
            .setMediaSourceFactory(DefaultMediaSourceFactory(DefaultHttpDataSource.Factory().setDefaultRequestProperties(mapOf("Authorization" to "Bearer ${files.token}"))))
            .setAudioAttributes(androidx.media3.common.AudioAttributes.Builder().setUsage(C.USAGE_GAME).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            .build().also {
                it.repeatMode = Player.REPEAT_MODE_ONE
                it.volume = 0f
                it.addListener(object : Player.Listener {
                    // The hub was away for a moment.
                    override fun onPlayerError(error: PlaybackException) { scope.launch { delay(5_000); if (player === it && tune != null) it.prepare() } }
                })
                player = it
            }
        if (m != null && m.src != old?.src && m.src.startsWith("/")) {
            p.volume = 0f
            p.setMediaItem(MediaItem.fromUri(files.base + m.src))
            p.prepare()
            p.playWhenReady = here
        }
        fade?.cancel()
        fade = scope.launch {
            val from = p.volume
            val to = m?.loud ?: 0f
            for (i in 1..STEPS) {
                p.volume = from + (to - from) * i / STEPS
                delay(FADE_MS / STEPS)
            }
            if (m == null) stopTune()
        }
    }

    private fun stopTune() {
        player?.release()
        player = null
    }

    // endregion

    // region words read aloud

    private var voice: TextToSpeech? = null
    private var ready = false
    private var toSay: String? = null

    fun say(words: String) {
        if (!here) return
        toSay = words
        if (voice == null) voice = TextToSpeech(context) { status -> scope.launch { spoken(status == TextToSpeech.SUCCESS) } } else if (ready) speak()
    }

    private fun spoken(can: Boolean) {
        val v = voice ?: return
        if (!can) return
        val indian = Locale.forLanguageTag("en-IN")
        v.language = if (v.isLanguageAvailable(indian) >= TextToSpeech.LANG_COUNTRY_AVAILABLE) indian else Locale.ENGLISH
        ready = true
        speak()
    }

    private fun speak() {
        toSay?.let { voice?.speak(it, TextToSpeech.QUEUE_FLUSH, null, "games") }
        toSay = null
    }

    // endregion

    /** The app is in front of the TV, or behind something else: then nothing sounds. */
    fun inFront(yes: Boolean) {
        here = yes
        if (!yes) quiet()
        player?.playWhenReady = yes
    }

    fun close() {
        quiet()
        fade?.cancel()
        stopTune()
        pool.release()
        voice?.shutdown()
        voice = null
    }

    private companion object { const val LATE_MS = 1_200L; const val FADE_MS = 400L; const val STEPS = 16 }
}
