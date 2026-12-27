package com.chandrabindu.home.ui.theatre

import android.content.Context
import android.content.SharedPreferences
import android.os.SystemClock
import android.util.TypedValue
import android.view.View
import androidx.annotation.OptIn
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.ui.PlayerView
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.FilmTouch
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.SeekRun
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.Subtitles
import com.chandrabindu.home.data.TrackNames
import com.chandrabindu.home.data.Trouble
import com.chandrabindu.home.data.Tv
import com.chandrabindu.home.data.TvScan
import com.chandrabindu.home.data.TvSeek
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.sleek.Lucide
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withTimeoutOrNull

private const val SUBS_PREFS = "drive-subs"
private const val PUFF_MS = 800L
private const val REWIND_MS = 250L

/** Films in a row with nothing pressed before it asks whether anyone is there. */
internal const val UNWATCHED = 3

/** Keeps the app's screensaver away while something is actually playing. */
@Composable
internal fun IdleWhilePlaying(playing: Boolean) {
    LaunchedEffect(playing) {
        while (playing) {
            Idle.touched()
            delay(5_000)
        }
    }
}

/** An ExoPlayer that sends the Bearer token with every request (seeks ask for a byte range), released on leave. */
@OptIn(UnstableApi::class)
@Composable
internal fun rememberDrivePlayer(repo: HomeRepository): ExoPlayer {
    val context = LocalContext.current
    val player = remember {
        val http = DefaultHttpDataSource.Factory().setDefaultRequestProperties(repo.client.token?.let { mapOf("Authorization" to "Bearer $it") } ?: emptyMap())
        ExoPlayer.Builder(context)
            .setMediaSourceFactory(DefaultMediaSourceFactory(http))
            .setAudioAttributes(AudioAttributes.DEFAULT, true)
            // Headphones pulled out of a phone: pause, rather than play on aloud.
            .setHandleAudioBecomingNoisy(!Tv.isTv(context))
            .build()
    }
    // Declared before the callers' own effects, so it is disposed after them (they save first).
    DisposableEffect(player) { onDispose { player.release() } }
    return player
}

/** A sound or subtitle track the player can offer. */
internal class TrackPick(val group: Tracks.Group, val index: Int, val label: String, val lang: String?, val selected: Boolean)

// A subtitle file's id starts with this. The player puts its own number in front.
private const val SIDECAR = "sidecar:"

/** The tracks of one [type] this device can play, subtitle files before the ones inside the film. */
private fun picks(t: Tracks, type: Int): List<TrackPick> {
    val all = t.groups.filter { it.type == type }.flatMap { g -> (0 until g.length).filter { g.isTrackSupported(it) }.map { g to it } }
    fun format(p: Pair<Tracks.Group, Int>) = p.first.getTrackFormat(p.second)
    val (files, inside) = all.partition { format(it).id?.contains(SIDECAR) == true }
    val names = files.map { format(it).label ?: "Subtitles" } + TrackNames.of(inside.map { format(it).run { language to label } })
    return (files + inside).mapIndexed { i, p ->
        TrackPick(p.first, p.second, names[i], format(p).language?.takeIf { it != C.LANGUAGE_UNDETERMINED }, p.first.isTrackSelected(p.second))
    }
}

/** How big the subtitles are, in dp on a TV and on a phone. Remembered on this device. */
internal enum class CueSize(val label: String, val tv: Float, val phone: Float) { SMALL("Small", 24f, 15f), MEDIUM("Medium", 32f, 19f), LARGE("Large", 40f, 24f) }

/** What stays the same from one film to the next: the speed, the sound chosen (by name), and how many films ended since the last key. */
internal class Kept {
    var speed = 1f
    var audio: String? = null
    var unwatched = 0
}

/**
 * One film being played: where it is, its sounds and subtitles, what went wrong, and what can be asked of it. The TV and
 * the phone each draw their own controls over it. Made by [rememberFilm], which also runs its timers.
 */
@OptIn(UnstableApi::class)
@Stable
internal class Film(
    private val repo: HomeRepository, private val entry: DriveEntry, val next: DriveEntry?, private val series: Series?, startAt: Long?,
    private val kept: Kept, private val onProgress: (DriveEntry, Long, Long) -> Unit, val player: ExoPlayer, val subPrefs: SharedPreferences,
) : Player.Listener {
    fun titleOf(e: DriveEntry) = series?.episodes?.firstOrNull { it.entry.path == e.path }?.let { FilmTitle(series.title, it) } ?: FilmTitle(MediaTitles.titleOf(e), description = e.description)
    val title = titleOf(entry)
    // Taken once: a Wi-Fi re-check that blanks the address for a moment must not restart the film.
    val url = repo.drive.fileUrl(entry.path)
    val saved = startAt?.let { it to 0L } ?: Resume.parse(repo.places.read().films[entry.path])?.takeIf { Resume.shouldOffer(it.first, it.second) }

    /** The film ended or broke: whatever is open over it goes away. */
    var onStopped: () -> Unit = {}
    /** A panel, a scan or the like is open over it: the next episode waits. */
    var busy: () -> Boolean = { false }
    // The next episode was offered before the end of this one.
    private var offered = false
    // Resume on a series screen already chose the place: no question.
    var asking by mutableStateOf(saved != null && startAt == null)
    var trouble by mutableStateOf(if (url == null) Trouble.HUB else null)
        private set
    // The resume question waits for the film to be set up, so its answer can't be lost.
    var ready by mutableStateOf(false)
    // The picture is there: the opening screen can go.
    var opened by mutableStateOf(false)
        private set
    // Meant to be playing, though it may be waiting for the hub; [rolling] is when it really moves.
    var wanted by mutableStateOf(false)
        private set
    var rolling by mutableStateOf(false)
        private set
    var over by mutableStateOf(false)
        private set
    val playing get() = wanted && !over
    var buffering by mutableStateOf(true)
        private set
    var mending by mutableStateOf(false)
    var pos by mutableLongStateOf(0L)
    var dur by mutableLongStateOf(0L)
    var loaded by mutableLongStateOf(0L)
    var puff by mutableStateOf<Puff?>(null)
    private var taps: SeekRun? = null
    var speed by mutableStateOf(kept.speed)
        private set
    var audios by mutableStateOf(emptyList<TrackPick>())
        private set
    var subs by mutableStateOf(emptyList<TrackPick>())
        private set
    var cueSize by mutableStateOf(CueSize.entries.firstOrNull { it.name == subPrefs.getString("size", null) } ?: CueSize.MEDIUM)
        private set
    var upNext by mutableStateOf<DriveEntry?>(null)
    var still by mutableStateOf<DriveEntry?>(null)
    var left by mutableIntStateOf(Series.UP_NEXT_SECONDS)
    var noJump by mutableStateOf(false)
    // Where the film was asked to resume from; 0 once it starts over.
    private var resumed = saved?.first ?: 0L
    private val mended = mutableListOf<Long>()

    /** A finger held on the phone's picture: 1 plays at 2x, -1 goes back at 2x, 0 when there is none. */
    var held by mutableIntStateOf(0)
        private set
    private var playAfter = false

    private fun refusesJumps(): Boolean {
        val t = player.currentTimeline
        if (t.isEmpty) return false
        val w = t.getWindow(player.currentMediaItemIndex, Timeline.Window())
        return TvSeek.refuses(loaded = !w.isPlaceholder, seekable = w.isSeekable)
    }

    // Kept while the question is open, and only once the length is known, so a failed or unanswered open never wipes it.
    fun save() {
        val d = player.duration
        if (asking || trouble != null || d <= 0) return
        val p = player.currentPosition
        if (!Resume.counts(p, resumed, refusesJumps())) return
        val at = if (p >= offerAt(d)) d else p
        repo.places.saveFilm(entry.path, Resume.toKeep(at, d))
        onProgress(entry, at, d)
    }
    private fun offerAt(dur: Long) = series?.offerAt(entry.path, dur) ?: Long.MAX_VALUE
    /** The next episode, once this one's story is over. */
    fun offer() {
        if (pos < offerAt(dur)) { offered = false; return }
        // Whether anyone is still there is asked at the end.
        if (offered || next == null || over || !rolling || held != 0 || still != null || busy() || kept.unwatched + 1 >= UNWATCHED) return
        offered = true
        kept.unwatched++
        left = Series.countFrom(pos, dur)
        upNext = next
    }
    private fun fail(why: Trouble) {
        if (trouble != null) return
        letGo()
        save()
        trouble = why
        player.pause()
        onStopped()
        upNext = null
    }

    override fun onPlayerError(error: PlaybackException) {
        val now = SystemClock.elapsedRealtime()
        mended.removeAll { now - it > 60_000 }
        if (Trouble.mends(error.errorCode, opened, mended.size)) {
            mended += now
            mending = true
        } else {
            fail(Trouble.of(error.errorCode, opened))
        }
    }
    override fun onRenderedFirstFrame() { opened = true }
    override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
        wanted = playWhenReady
        // A call, or headphones pulled out, during a hold: it stays paused after it.
        if (!playWhenReady && reason != Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST) playAfter = false
    }
    override fun onIsPlayingChanged(isPlaying: Boolean) {
        rolling = isPlaying
        if (isPlaying) opened = true else save()
    }
    override fun onPlaybackStateChanged(state: Int) {
        buffering = state == Player.STATE_BUFFERING
        over = state == Player.STATE_ENDED
        if (!over) return
        letGo()
        onStopped()
        save()
        val d = player.duration.coerceAtLeast(0)
        if (upNext != null || (offered && !Series.offersAgain(offerAt(d), d))) return
        left = Series.UP_NEXT_SECONDS
        if (next != null && ++kept.unwatched >= UNWATCHED) still = next else upNext = next
    }
    override fun onTracksChanged(t: Tracks) {
        val first = audios.isEmpty()
        audios = picks(t, C.TRACK_TYPE_AUDIO)
        subs = picks(t, C.TRACK_TYPE_TEXT)
        // The sound chosen for the last film, when this one has it too.
        if (first) audios.firstOrNull { it.label == kept.audio && !it.selected }?.let(::pick)
        if (t.containsType(C.TRACK_TYPE_VIDEO) && !t.isTypeSupported(C.TRACK_TYPE_VIDEO, true)) fail(Trouble.FORMAT)
    }

    private fun pick(t: TrackPick) {
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(t.group.type, false).setOverrideForType(TrackSelectionOverride(t.group.mediaTrackGroup, t.index)).build()
    }
    fun pickAudio(t: TrackPick) {
        kept.audio = t.label
        pick(t)
    }
    /** Null turns them off. */
    fun pickSubs(t: TrackPick?) {
        if (t != null) pick(t)
        else player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().clearOverridesOfType(C.TRACK_TYPE_TEXT).setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true).build()
        subPrefs.edit { putString("choice", if (t == null) "off" else t.lang ?: "on") }
    }
    fun changeSize(size: CueSize) {
        cueSize = size
        subPrefs.edit { putString("size", size.name) }
    }
    fun changeSpeed(v: Float) {
        kept.speed = v
        speed = v
        player.setPlaybackSpeed(v)
    }

    fun startAgain() {
        player.seekTo(0)
        pos = 0
        resumed = 0
        player.play()
    }
    fun toggle() {
        if (over) return startAgain()
        puff = Puff(if (player.playWhenReady) Lucide.Pause else Lucide.Play, null, 0, SystemClock.uptimeMillis())
        player.playWhenReady = !player.playWhenReady
    }
    fun jumpTo(ms: Long) {
        noJump = refusesJumps()
        if (noJump) return
        player.seekTo(ms)
        pos = ms
    }
    /** Until [letGo]: 2x forward (1), or back (-1), which [rewind] does as the player can't. */
    fun hold(dir: Int) {
        noJump = dir < 0 && refusesJumps()
        if (noJump) return
        playAfter = player.playWhenReady
        held = dir
        if (dir > 0) player.setPlaybackSpeed(2f)
        player.playWhenReady = dir > 0
    }
    /** Back to the speed chosen, and paused if it was. */
    fun letGo() {
        if (held == 0) return
        held = 0
        player.setPlaybackSpeed(speed)
        player.playWhenReady = playAfter
    }
    /** Steps back while held, the next only once the last one's picture is there. The player's seeks are exact unless told otherwise, so every step moves. */
    suspend fun rewind() {
        val from = player.currentPosition
        val since = SystemClock.elapsedRealtime()
        while (held < 0) {
            val to = FilmTouch.rewindTo(from, SystemClock.elapsedRealtime() - since)
            if (to != player.currentPosition) player.seekTo(to)
            pos = to
            delay(REWIND_MS)
            while (held < 0 && player.playbackState == Player.STATE_BUFFERING) delay(50)
        }
    }
    /** 10 seconds back (-1) or forward (1); presses in a row add up. */
    fun skip(dir: Int) {
        val by = dir * TvScan.TAP_MS
        jumpTo(TvSeek.target(player.currentPosition, player.duration.coerceAtLeast(0), by))
        if (noJump) return
        val now = SystemClock.uptimeMillis()
        val run = SeekRun.after(taps, by, now)
        taps = run
        puff = Puff(if (dir < 0) Lucide.Rewind else Lucide.FastForward, run.text, dir, now)
    }
}

/** Starts [entry] and keeps its place. [startAt] skips the resume question, and [onPlay] gets the next film once its countdown ends. */
@OptIn(UnstableApi::class)
@Composable
internal fun rememberFilm(
    repo: HomeRepository, folders: DriveFolders, entry: DriveEntry, next: DriveEntry?, series: Series?, startAt: Long?, kept: Kept,
    onProgress: (DriveEntry, Long, Long) -> Unit, onPlay: (DriveEntry) -> Unit,
): Film {
    val context = LocalContext.current
    val player = rememberDrivePlayer(repo)
    val film = remember { Film(repo, entry, next, series, startAt, kept, onProgress, player, context.getSharedPreferences(SUBS_PREFS, Context.MODE_PRIVATE)) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(player) {
        player.addListener(film)
        onDispose {
            film.letGo()
            film.save()
            player.removeListener(film)
        }
    }
    LaunchedEffect(Unit) {
        val url = film.url ?: return@LaunchedEffect
        // Subtitle files in the film's folder, fetched with the same token. A slow or failed
        // listing costs at most 2 s and never stops the film.
        val folder = withTimeoutOrNull(2_000) { folders.get(entry.path.substringBeforeLast('/', "")) }
        val sidecars = Subtitles.sidecars(entry.name, folder.orEmpty())
        val item = MediaItem.Builder().setUri(url).setSubtitleConfigurations(
            sidecars.mapNotNull { s ->
                repo.drive.fileUrl(s.path)?.let { u -> MediaItem.SubtitleConfiguration.Builder(u.toUri()).setId(SIDECAR + s.path).setMimeType(s.mime).setLanguage(s.lang).setLabel(s.label).build() }
            },
        ).build()
        // The last choice carries over: off, a language, or "on" for a track with none.
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().apply {
            when (val choice = film.subPrefs.getString("choice", null)) {
                null -> {}
                "off" -> setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                "on" -> setSelectUndeterminedTextLanguage(true)
                else -> setPreferredTextLanguage(choice)
            }
        }.build()
        player.setPlaybackSpeed(kept.speed)
        // Starts buffering at the saved place, the likely answer; Start over seeks back.
        player.setMediaItem(item, film.saved?.first ?: 0L)
        player.prepare()
        // Home may have been pressed during the wait: then it stays paused, not playing behind the launcher.
        player.playWhenReady = !film.asking && lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
        film.ready = true
    }
    // Leaving the app stops the sound and remembers the place. Up next stops too: it would play on unseen.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) {
        film.upNext = null
        film.letGo()
        player.pause()
        film.save()
    }
    IdleWhilePlaying(film.rolling || film.held != 0)
    LaunchedEffect(Unit) {
        var ticks = 0
        while (true) {
            film.pos = player.currentPosition
            film.dur = player.duration.coerceAtLeast(0)
            film.loaded = player.bufferedPosition
            film.offer()
            // Also every 5 s, in case the TV is switched off at the wall mid-film.
            if (film.rolling && ++ticks % 10 == 0) film.save()
            delay(500)
        }
    }
    LaunchedEffect(film.puff) {
        if (film.puff == null) return@LaunchedEffect
        delay(PUFF_MS)
        film.puff = null
    }
    // The device needs a moment to start its decoders again; then the film carries on from the same place.
    // A paused film waits for Play: a decoder can fail again and again while nothing moves.
    LaunchedEffect(film.mending, film.wanted) {
        if (!film.mending || !film.wanted) return@LaunchedEffect
        delay(1_000)
        film.mending = false
        player.prepare()
    }
    LaunchedEffect(film.upNext) {
        val n = film.upNext ?: return@LaunchedEffect
        while (true) {
            delay(1_000)
            // It waits while this one is paused.
            if (!film.wanted && !film.over) continue
            if (film.left <= 1) break
            film.left--
        }
        onPlay(n)
    }
    return film
}

/** The film's picture with its subtitles: [cue] is their size in dp, [bottom] how far up they sit (a share of the height), [right] what to keep clear at the side in dp. */
@OptIn(UnstableApi::class)
@Composable
internal fun FilmPicture(film: Film, subs: Boolean, cue: Float, bottom: Float, right: Int = 0) {
    AndroidView(
        factory = { c ->
            PlayerView(c).apply {
                player = film.player
                useController = false
                isFocusable = false
                // Captions to read from the sofa: outlined, on a soft dark box.
                subtitleView?.apply {
                    setStyle(CaptionStyleCompat(android.graphics.Color.WHITE, 0x99000000.toInt(), android.graphics.Color.TRANSPARENT, CaptionStyleCompat.EDGE_TYPE_OUTLINE, android.graphics.Color.BLACK, null))
                    setApplyEmbeddedFontSizes(false)
                }
            }
        },
        update = { v ->
            v.keepScreenOn = film.rolling || film.held != 0
            v.subtitleView?.apply {
                visibility = if (subs) View.VISIBLE else View.INVISIBLE
                setFixedTextSize(TypedValue.COMPLEX_UNIT_DIP, cue)
                setBottomPaddingFraction(bottom)
                setPadding(0, 0, (right * resources.displayMetrics.density).toInt(), 0)
            }
        },
        onRelease = { it.player = null },
        modifier = Modifier.fillMaxSize(),
    )
}
