package com.chandrabindu.home.ui.tv

import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import android.util.TypedValue
import android.view.View
import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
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
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.DriveNav
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.SeekRun
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.Subtitles
import com.chandrabindu.home.data.TrackNames
import com.chandrabindu.home.data.Trouble
import com.chandrabindu.home.data.TvBack
import com.chandrabindu.home.data.TvScan
import com.chandrabindu.home.data.TvSeek
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull

private const val SUBS_PREFS = "drive-subs"
private const val UP_NEXT_SECONDS = 10
private const val BAR_MS = 4_000L
private const val ROW_MS = 10_000L
private const val REST_MS = 3_500L
private const val PUFF_MS = 800L

/** Films in a row with no key pressed before it asks whether anyone is there. */
private const val UNWATCHED = 3

/**
 * Full screen on the TV for anything opened from Drive: a film (with up next from its [row]), a
 * photo (left and right through the row's photos), music, or a document. Back closes it, and
 * [onClose] gets the last entry shown (after up next, the last film played). For an episode of
 * [series], [row] is the series in watching order, [startAt] skips the resume question for the
 * first episode, and [onProgress] hears where each episode is (entry, position, length).
 */
@Composable
internal fun TvPlayer(
    repo: HomeRepository,
    folders: TvFolders,
    start: DriveEntry,
    row: List<DriveEntry>,
    series: Series? = null,
    startAt: Long? = null,
    onProgress: (DriveEntry, Long, Long) -> Unit = { _, _, _ -> },
    /** What a like of this one goes to: the film, or the whole series. Null for someone's own video. */
    rateId: (DriveEntry) -> String? = { null },
    ratings: Map<String, Int> = emptyMap(),
    onRate: (String, Int) -> Unit = { _, _ -> },
    onClose: (DriveEntry) -> Unit,
) {
    var entry by remember { mutableStateOf(start) }
    val kept = remember { Kept() }
    Dialog(onDismissRequest = { onClose(entry) }, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // The remote's keys land in this window, not the activity: count them as use, so the screensaver keeps away.
        Box(Modifier.fillMaxSize().background(Color.Black).onPreviewKeyEvent { Idle.touched(); kept.unwatched = 0; false }) {
            when (entry.kind) {
                DriveKind.IMAGE -> TvImage(repo, entry, row) { dir -> DriveNav.neighbour(row, entry.path, dir)?.let { entry = it } }
                DriveKind.VIDEO -> key(entry.path) {
                    // The app's usual spacing between letters would push the last button off the row.
                    ProvideTextStyle(LocalTextStyle.current.copy(letterSpacing = 0.sp)) {
                        TvGate(repo, entry.path, onLeave = { onClose(entry) }) {
                            val id = rateId(entry)
                            TvVideo(
                                repo, folders, entry, MediaTitles.nextInRow(row, entry.path), series, startAt.takeIf { entry.path == start.path }, kept, onProgress,
                                id?.let { ratings[it] ?: 0 }, { r -> id?.let { onRate(it, r) } }, { entry = it },
                            ) { onClose(entry) }
                        }
                    }
                }
                DriveKind.AUDIO -> TvAudio(repo, entry, row)
                else -> TvDocument(repo, entry)
            }
        }
    }
}

/** Focus for the remote's keys once the screen has composed, and again whenever [ready] turns true. */
@Composable
internal fun rememberKeyFocus(ready: Boolean = true): FocusRequester {
    val fr = remember { FocusRequester() }
    LaunchedEffect(ready) {
        if (!ready) return@LaunchedEffect
        withFrameNanos { }
        runCatching { fr.requestFocus() }
    }
    return fr
}

internal fun KeyEvent.repeat() = nativeKeyEvent.repeatCount

/** Select on a remote, Enter on a keyboard, A on a game pad. */
internal fun KeyEvent.isSelect() = key == Key.DirectionCenter || key == Key.Enter || key == Key.NumPadEnter || key == Key.ButtonA

@Composable
internal fun Note(text: String, modifier: Modifier = Modifier) = Text(text, color = Tw.slate400, fontSize = 20.sp, modifier = modifier)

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
            .build()
    }
    // Declared before the callers' own effects, so it is disposed after them (they save first).
    DisposableEffect(player) { onDispose { player.release() } }
    return player
}

@Composable
private fun TvImage(repo: HomeRepository, entry: DriveEntry, row: List<DriveEntry>, step: (Int) -> Unit) {
    val token = repo.client.token
    var failed by remember(entry.path) { mutableStateOf(false) }
    val bmp by produceState<Bitmap?>(null, entry.path) {
        value = null
        value = DriveMedia.bitmap(repo.drive.fileUrl(entry.path), token, 1920, cache = false)
        if (value == null) failed = true
    }
    val images = remember(row) { row.filter { it.kind == DriveKind.IMAGE } }
    val fr = rememberKeyFocus()
    Box(
        Modifier.fillMaxSize().focusRequester(fr).focusable().onKeyEvent { e ->
            if (e.type != KeyEventType.KeyDown) return@onKeyEvent false
            when (e.key) {
                Key.DirectionLeft, Key.MediaRewind, Key.MediaPrevious -> { if (e.repeat() == 0) step(-1); true }
                Key.DirectionRight, Key.MediaFastForward, Key.MediaNext -> { if (e.repeat() == 0) step(1); true }
                else -> false
            }
        },
        contentAlignment = Alignment.Center,
    ) {
        val b = bmp
        when {
            b != null -> Image(b.asImageBitmap(), entry.name, Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
            failed -> Note("Couldn't open this photo")
            else -> Spinner(32.dp, Tw.slate400)
        }
        val i = images.indexOfFirst { it.path == entry.path }
        Text(
            if (i >= 0) "${entry.name}  ${i + 1} / ${images.size}" else entry.name, color = Color.White.copy(alpha = 0.8f), fontSize = 16.sp,
            maxLines = 1, overflow = TextOverflow.Ellipsis,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 27.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.5f)).padding(horizontal = 14.dp, vertical = 6.dp),
        )
    }
}

/** A sound or subtitle track the player can offer. */
internal class TrackPick(val group: Tracks.Group, val index: Int, val label: String, val lang: String?, val selected: Boolean)

// A subtitle file's id starts with this. The player puts its own number in front.
private const val SIDECAR = "sidecar:"

/** The tracks of one [type] this TV can play, subtitle files before the ones inside the film. */
private fun picks(t: Tracks, type: Int): List<TrackPick> {
    val all = t.groups.filter { it.type == type }.flatMap { g -> (0 until g.length).filter { g.isTrackSupported(it) }.map { g to it } }
    fun format(p: Pair<Tracks.Group, Int>) = p.first.getTrackFormat(p.second)
    val (files, inside) = all.partition { format(it).id?.contains(SIDECAR) == true }
    val names = files.map { format(it).label ?: "Subtitles" } + TrackNames.of(inside.map { format(it).run { language to label } })
    return (files + inside).mapIndexed { i, p ->
        TrackPick(p.first, p.second, names[i], format(p).language?.takeIf { it != C.LANGUAGE_UNDETERMINED }, p.first.isTrackSelected(p.second))
    }
}

/** How big the subtitles are, remembered on this TV. */
internal enum class CueSize(val label: String, val dp: Float) { SMALL("Small", 24f), MEDIUM("Medium", 32f), LARGE("Large", 40f) }

/** What stays the same from one film to the next: the speed, the sound chosen (by name), and how many films ended since the last key. */
private class Kept {
    var speed = 1f
    var audio: String? = null
    var unwatched = 0
}

private enum class PanelName { EPISODES, SOUND, LIGHTS, SPEED }

/**
 * A film, the same as the Vega app's VideoPlayer.tsx. Select plays and pauses, left and right jump (held, they scan:
 * [TvScan]), Down goes to the buttons, Up to the sounds and subtitles, and Back goes one step back.
 */
@OptIn(UnstableApi::class)
@Composable
private fun TvVideo(
    repo: HomeRepository,
    folders: TvFolders,
    entry: DriveEntry,
    next: DriveEntry?,
    series: Series?,
    startAt: Long?,
    kept: Kept,
    onProgress: (DriveEntry, Long, Long) -> Unit,
    rating: Int?,
    onRate: (Int) -> Unit,
    onPlay: (DriveEntry) -> Unit,
    onClose: () -> Unit,
) {
    val context = LocalContext.current
    val subPrefs = remember { context.getSharedPreferences(SUBS_PREFS, Context.MODE_PRIVATE) }
    fun titleOf(e: DriveEntry) = series?.episodes?.firstOrNull { it.entry.path == e.path }?.let { FilmTitle(series.title, it) } ?: FilmTitle(MediaTitles.titleOf(e), description = e.description)
    val title = remember { titleOf(entry) }
    // Taken once: a Wi-Fi re-check that blanks the address for a moment must not restart the film.
    val url = remember { repo.drive.fileUrl(entry.path) }
    val saved = remember { startAt?.let { it to 0L } ?: Resume.parse(repo.places.read().films[entry.path])?.takeIf { Resume.shouldOffer(it.first, it.second) } }
    val player = rememberDrivePlayer(repo)
    // Resume on a series screen already chose the place: no question.
    var asking by remember { mutableStateOf(saved != null && startAt == null) }
    var trouble by remember { mutableStateOf(if (url == null) Trouble.HUB else null) }
    // The resume question waits for the film to be set up, so its answer can't be lost.
    var ready by remember { mutableStateOf(false) }
    // The picture is there: the opening screen can go.
    var opened by remember { mutableStateOf(false) }
    // Meant to be playing, though it may be waiting for the hub; [rolling] is when it really moves.
    var wanted by remember { mutableStateOf(false) }
    var rolling by remember { mutableStateOf(false) }
    var over by remember { mutableStateOf(false) }
    val playing = wanted && !over
    var buffering by remember { mutableStateOf(true) }
    var mending by remember { mutableStateOf(false) }
    var pos by remember { mutableLongStateOf(0L) }
    var dur by remember { mutableLongStateOf(0L) }
    var loaded by remember { mutableLongStateOf(0L) }
    var bar by remember { mutableStateOf(true) }
    var poke by remember { mutableIntStateOf(0) }
    // The remote is on the row of buttons, starting at this one.
    var row by remember { mutableStateOf<String?>(null) }
    var panel by remember { mutableStateOf<PanelName?>(null) }
    var resting by remember { mutableStateOf(false) }
    var puff by remember { mutableStateOf<Puff?>(null) }
    var taps by remember { mutableStateOf<SeekRun?>(null) }
    var speed by remember { mutableStateOf(kept.speed) }
    var audios by remember { mutableStateOf(emptyList<TrackPick>()) }
    var subs by remember { mutableStateOf(emptyList<TrackPick>()) }
    var cueSize by remember { mutableStateOf(CueSize.entries.firstOrNull { it.name == subPrefs.getString("size", null) } ?: CueSize.MEDIUM) }
    var upNext by remember { mutableStateOf<DriveEntry?>(null) }
    var still by remember { mutableStateOf<DriveEntry?>(null) }
    var left by remember { mutableIntStateOf(UP_NEXT_SECONDS) }
    // Select went down on the next film's card.
    var taking by remember { mutableStateOf(false) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scan = remember { TvScan() }
    var mark by remember { mutableStateOf<TvScan.View?>(null) }
    var holding by remember { mutableStateOf(false) }
    var noJump by remember { mutableStateOf(false) }
    // Where the film was asked to resume from; 0 once it starts over.
    var resumed by remember { mutableLongStateOf(saved?.first ?: 0L) }
    fun showScan() {
        mark = scan.view()
        holding = scan.holding
    }
    fun dropScan() {
        scan.reset()
        showScan()
    }

    fun refusesJumps(): Boolean {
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
        repo.places.saveFilm(entry.path, Resume.toKeep(p, d))
        onProgress(entry, p, d)
    }
    fun fail(why: Trouble) {
        if (trouble != null) return
        save()
        trouble = why
        player.pause()
        dropScan()
        row = null
        panel = null
        upNext = null
    }
    fun pick(t: TrackPick) {
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
            .setTrackTypeDisabled(t.group.type, false).setOverrideForType(TrackSelectionOverride(t.group.mediaTrackGroup, t.index)).build()
    }

    DisposableEffect(player) {
        val l = object : Player.Listener {
            private val mended = mutableListOf<Long>()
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
            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) { wanted = playWhenReady }
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                rolling = isPlaying
                if (isPlaying) opened = true else save()
            }
            override fun onPlaybackStateChanged(state: Int) {
                buffering = state == Player.STATE_BUFFERING
                over = state == Player.STATE_ENDED
                if (!over) return
                dropScan()
                row = null
                panel = null
                save()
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
        }
        player.addListener(l)
        onDispose {
            save()
            player.removeListener(l)
        }
    }
    LaunchedEffect(Unit) {
        if (url == null) return@LaunchedEffect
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
            when (val choice = subPrefs.getString("choice", null)) {
                null -> {}
                "off" -> setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
                "on" -> setSelectUndeterminedTextLanguage(true)
                else -> setPreferredTextLanguage(choice)
            }
        }.build()
        player.setPlaybackSpeed(kept.speed)
        // Starts buffering at the saved place, the likely answer; Start over seeks back.
        player.setMediaItem(item, saved?.first ?: 0L)
        player.prepare()
        // Home may have been pressed during the wait: then it stays paused, not playing behind the launcher.
        player.playWhenReady = !asking && lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
        ready = true
    }
    // Home on the remote leaves the app running: stop the sound and remember the place.
    // A scan ends too, with the film where it was before. So does up next, which would play on unseen.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) {
        dropScan()
        upNext = null
        player.pause()
        save()
    }
    IdleWhilePlaying(rolling)
    LaunchedEffect(Unit) {
        var ticks = 0
        while (true) {
            pos = player.currentPosition
            dur = player.duration.coerceAtLeast(0)
            loaded = player.bufferedPosition
            // Also every 5 s, in case the TV is switched off at the wall mid-film.
            if (rolling && ++ticks % 10 == 0) save()
            delay(500)
        }
    }
    // The value as drawn, not the live one: a release and a new press between two frames must not end the timer.
    val timing = holding
    LaunchedEffect(timing) {
        while (timing) {
            delay(TvScan.TICK_MS)
            val begins = scan.tick(SystemClock.uptimeMillis()) {
                TvScan.Film(player.currentPosition, player.duration.coerceAtLeast(0), player.playWhenReady && player.playbackState != Player.STATE_ENDED)
            }
            if (begins) player.pause()
            showScan()
        }
    }
    // The key's release goes to whatever took the focus.
    val windowFocused = LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(windowFocused) {
        if (!windowFocused) {
            scan.letGo()
            showScan()
        }
    }
    // The controls go after a while with no key; the row of buttons gets longer to choose from.
    LaunchedEffect(poke, opened, row, panel) {
        bar = true
        if (panel != null) return@LaunchedEffect
        delay(if (row != null) ROW_MS else BAR_MS)
        bar = false
        row = null
        noJump = false
    }
    // Paused and left alone: the pause screen.
    val idle = opened && !playing && !over && mark == null && (row == null || row == RATE) && panel == null && !asking && trouble == null
    val onRates = row == RATE
    LaunchedEffect(idle, poke, onRates) {
        if (idle && onRates) return@LaunchedEffect
        resting = false
        if (!idle) return@LaunchedEffect
        delay(REST_MS)
        resting = true
    }
    LaunchedEffect(puff) {
        if (puff == null) return@LaunchedEffect
        delay(PUFF_MS)
        puff = null
    }
    // The TV needs a moment to start its decoders again; then the film carries on from the same place.
    // A paused film waits for Play: a decoder can fail again and again while nothing moves.
    LaunchedEffect(mending, wanted) {
        if (!mending || !wanted) return@LaunchedEffect
        delay(1_000)
        mending = false
        player.prepare()
    }
    LaunchedEffect(upNext) {
        val n = upNext ?: return@LaunchedEffect
        for (s in UP_NEXT_SECONDS downTo 1) {
            left = s
            delay(1_000)
        }
        onPlay(n)
    }

    fun startAgain() {
        row = null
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
    fun tap(dir: Int) {
        val by = dir * TvScan.TAP_MS
        jumpTo(TvSeek.target(player.currentPosition, player.duration.coerceAtLeast(0), by))
        if (noJump) return
        val now = SystemClock.uptimeMillis()
        val run = SeekRun.after(taps, by, now)
        taps = run
        puff = Puff(if (dir < 0) Lucide.Rewind else Lucide.FastForward, run.text, dir, now)
    }
    fun endScan(): TvScan.End? = scan.end().also { showScan() }
    fun open(name: PanelName) {
        dropScan()
        puff = null
        panel = name
    }
    fun closePanel() {
        panel = null
        poke++
    }
    // One step at a time: the panel, the buttons, the card, the scan, the controls, then the film.
    fun back() {
        when {
            panel != null -> closePanel()
            row != null -> row = null
            upNext != null -> upNext = null
            still != null -> still = null
            mark != null -> {
                if (endScan()?.wasPlaying == true) player.play()
                poke++
            }
            opened && !asking && trouble == null && bar && playing -> bar = false
            else -> onClose()
        }
    }
    BackHandler { back() }

    // Something over the film has the remote; without it, the film does.
    val inside = asking || trouble != null || still != null || row != null || panel != null
    val fr = rememberKeyFocus(ready = !inside)
    Box(
        Modifier.fillMaxSize().focusRequester(fr).focusable().onKeyEvent { e ->
            if (e.key == Key.Back) {
                // Otherwise Back is the BackHandler's alone: a step back here too would let it close the player as well.
                val back = TvBack.key(inside, e.type == KeyEventType.KeyUp, e.nativeKeyEvent.isCanceled)
                if (back == TvBack.STEP) back()
                return@onKeyEvent back != TvBack.LEAVE
            }
            val down = e.type == KeyEventType.KeyDown
            // The remote's own Play and Pause keys work wherever the focus is.
            if (down && opened && trouble == null && !asking && still == null && !scan.active) {
                when (e.key) {
                    Key.MediaPlayPause -> { if (e.repeat() == 0) toggle(); poke++; return@onKeyEvent true }
                    Key.MediaPlay -> { if (over) startAgain() else player.play(); poke++; return@onKeyEvent true }
                    Key.MediaPause -> { player.pause(); poke++; return@onKeyEvent true }
                }
            }
            if (panel != null) {
                if (e.key != Key.DirectionLeft) return@onKeyEvent false
                if (down && e.repeat() == 0) closePanel()
                return@onKeyEvent true
            }
            if (row != null) {
                if (down) poke++
                if (row == RATE && e.key == Key.DirectionDown) {
                    if (down && e.repeat() == 0) row = if (series != null) "episodes" else "sound"
                    return@onKeyEvent true
                }
                if (e.key != Key.DirectionUp) return@onKeyEvent false
                if (down && e.repeat() == 0) row = null
                return@onKeyEvent true
            }
            if (inside || !opened) return@onKeyEvent false
            val dir = when (e.key) {
                Key.DirectionLeft, Key.MediaRewind -> -1
                Key.DirectionRight, Key.MediaFastForward -> 1
                else -> 0
            }
            if (e.type == KeyEventType.KeyUp && dir != 0) {
                if (e.nativeKeyEvent.isCanceled) scan.letGo()
                else if (scan.up(e.key.keyCode)) tap(dir)
                showScan()
                poke++
                return@onKeyEvent true
            }
            // Opened as the key comes up, so the next film's question gets a press of its own.
            if (e.type == KeyEventType.KeyUp && e.isSelect() && taking) {
                taking = false
                if (!e.nativeKeyEvent.isCanceled) upNext?.let(onPlay)
                return@onKeyEvent true
            }
            if (!down) return@onKeyEvent false
            if (upNext != null) {
                if (e.isSelect()) {
                    if (e.repeat() == 0) taking = true
                    return@onKeyEvent true
                }
                // Any other key stays on this film and then does its usual job.
                upNext = null
            }
            val handled = when {
                e.isSelect() && scan.active -> {
                    if (e.repeat() == 0) endScan()?.let { jumpTo(it.markerMs); player.play() }
                    true
                }
                // Play carries on from where the film was before the scan.
                scan.active && (e.key == Key.MediaPlay || e.key == Key.MediaPlayPause || e.key == Key.Spacebar) -> { endScan(); player.play(); true }
                e.isSelect() || e.key == Key.Spacebar -> { if (e.repeat() == 0) toggle(); true }
                dir != 0 -> { scan.down(e.key.keyCode, dir, e.repeat(), SystemClock.uptimeMillis()); showScan(); true }
                e.key == Key.DirectionUp || e.key == Key.DirectionDown -> {
                    if (e.repeat() == 0 && !scan.active && !scan.holding) {
                        if (e.key == Key.DirectionUp && resting && rating != null) row = RATE
                        else if (e.key == Key.DirectionUp) open(PanelName.SOUND) else row = if (series != null) "episodes" else "sound"
                    }
                    true
                }
                else -> false
            }
            if (handled) poke++
            handled
        },
        contentAlignment = Alignment.Center,
    ) {
        val showing = opened && !asking && trouble == null
        val ui = showing && upNext == null && still == null && (mark != null || row != null || panel != null || !playing || bar)
        AndroidView(
            factory = { c ->
                PlayerView(c).apply {
                    this.player = player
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
                v.keepScreenOn = rolling
                v.subtitleView?.apply {
                    visibility = if (showing && mark == null && !resting && upNext == null && still == null) View.VISIBLE else View.INVISIBLE
                    setFixedTextSize(TypedValue.COMPLEX_UNIT_DIP, cueSize.dp)
                    // Above the controls, and beside an open panel.
                    setBottomPaddingFraction((if (ui && panel == null) 168f else 47f) / 540f)
                    setPadding(0, 0, if (panel != null) (400 * resources.displayMetrics.density).toInt() else 0, 0)
                }
            },
            onRelease = { it.player = null },
            modifier = Modifier.fillMaxSize(),
        )
        if (!opened && trouble == null && !(asking && ready)) Opening(repo, entry, title)
        if (showing && playing && (buffering || mending) && mark == null && !over) Spinner(48.dp, Accent)

        if (ui) {
            val buttons = listOfNotNull(
                if (series != null) BarButton("episodes", Lucide.List, "Episodes") { row = "episodes"; open(PanelName.EPISODES) } else null,
                BarButton("sound", Lucide.Captions, "Audio and subtitles") { row = "sound"; open(PanelName.SOUND) },
                BarButton("lights", Lucide.Lightbulb, "Lights") { row = "lights"; open(PanelName.LIGHTS) },
                BarButton("speed", Lucide.Gauge, "Speed") { row = "speed"; open(PanelName.SPEED) },
                if (series != null && next != null) BarButton("next", Lucide.SkipForward, "Next episode", right = true) { onPlay(next) } else null,
                BarButton("again", Lucide.RotateCcw, "Start over", right = true) { startAgain() },
            )
            Controls(
                repo, entry.path, title,
                ControlsView(
                    mark?.fromMs ?: pos, dur, loaded, speed, mark, if (noJump) "Can't jump in this film" else null, row, panel != null, resting,
                    if (series != null) next?.let { titleOf(it).episode?.label } else null, rating, onRate,
                ),
                buttons,
            )
        }
        if (showing && panel == null && upNext == null) puff?.let { PuffView(it) }

        when (panel) {
            null -> {}
            PanelName.SPEED -> SpeedPanel(speed) {
                kept.speed = it
                speed = it
                player.setPlaybackSpeed(it)
            }
            PanelName.SOUND -> SoundPanel(
                audios, { kept.audio = it.label; pick(it) },
                subs, { t ->
                    if (t != null) pick(t)
                    else player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().clearOverridesOfType(C.TRACK_TYPE_TEXT).setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true).build()
                    subPrefs.edit { putString("choice", if (t == null) "off" else t.lang ?: "on") }
                },
                cueSize, {
                    cueSize = it
                    subPrefs.edit { putString("size", it.name) }
                },
            )
            PanelName.LIGHTS -> LightsPanel(repo)
            PanelName.EPISODES -> series?.let { s -> EpisodesPanel(repo, s, entry.path, pos, dur) { if (it.entry.path == entry.path) closePanel() else onPlay(it.entry) } }
        }

        if (showing) upNext?.let { NextCard(repo, it, titleOf(it), left) }

        val word = if (title.episode != null) "episode" else "film"
        still?.let { n ->
            Ask(
                "Still watching ${if (title.episode != null) title.name else "films"}?", "$UNWATCHED ${word}s have played with no button pressed.", solid = false,
                "Keep watching" to { onPlay(n) }, "Stop here" to onClose,
            )
        }
        if (asking && saved != null && ready && trouble == null) {
            Ask(
                title.name, title.episode?.let { "${it.long}: ${it.label}" }, solid = true,
                "Resume from ${Resume.clock(saved.first)}" to {
                    asking = false
                    player.play()
                },
                "Start over" to {
                    asking = false
                    startAgain()
                },
            )
        }
        when (trouble) {
            null -> {}
            Trouble.FORMAT -> Ask("This $word can't play on this TV", "Its picture or sound is in a format this TV can't play. A 1080p copy with AAC sound will play.", solid = true, "Close" to onClose)
            Trouble.HUB -> Ask("The hub stopped answering", "Your place is kept. Try again in a moment.", solid = true, "Close" to onClose)
            Trouble.OTHER -> Ask("Couldn't play this $word", null, solid = true, "Close" to onClose)
        }
    }
}
