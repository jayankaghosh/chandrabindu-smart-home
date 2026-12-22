package com.chandrabindu.home.ui.tv

import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ClosedCaption
import androidx.compose.material.icons.filled.Pause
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
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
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
import androidx.compose.ui.text.font.FontWeight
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
import androidx.media3.ui.SubtitleView
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.DriveNav
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.Subtitles
import com.chandrabindu.home.data.TvBack
import com.chandrabindu.home.data.TvScan
import com.chandrabindu.home.data.TvSeek
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.pressable
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import kotlinx.coroutines.delay
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale

private const val SUBS_PREFS = "drive-subs"
private const val UP_NEXT_SECONDS = 10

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
    onClose: (DriveEntry) -> Unit,
) {
    var entry by remember { mutableStateOf(start) }
    Dialog(onDismissRequest = { onClose(entry) }, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // The remote's keys land in this window, not the activity: count them as use, so the screensaver keeps away.
        Box(Modifier.fillMaxSize().background(Color.Black).onPreviewKeyEvent { Idle.touched(); false }) {
            when (entry.kind) {
                DriveKind.IMAGE -> TvImage(repo, entry, row) { dir -> DriveNav.neighbour(row, entry.path, dir)?.let { entry = it } }
                DriveKind.VIDEO -> key(entry.path) {
                    TvVideo(repo, folders, entry, MediaTitles.nextInRow(row, entry.path), series, startAt.takeIf { entry.path == start.path }, onProgress) { entry = it }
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

/** A text track the picker can offer. */
private data class TextTrack(val group: Tracks.Group, val index: Int, val label: String, val lang: String?, val selected: Boolean)

private fun textTracks(t: Tracks): List<TextTrack> = t.groups.filter { it.type == C.TRACK_TYPE_TEXT }.flatMap { g ->
    (0 until g.length).filter { g.isTrackSupported(it) }.map { i ->
        val f = g.getTrackFormat(i)
        val lang = f.language?.takeIf { it != C.LANGUAGE_UNDETERMINED }
        val label = f.label ?: lang?.let { Locale.forLanguageTag(it).getDisplayLanguage(Locale.ENGLISH).ifEmpty { it } } ?: "Subtitles"
        TextTrack(g, i, label, lang, g.isTrackSelected(i))
    }
}

/** A film: Select plays and pauses, left and right seek (held, they scan: [TvScan]), Up chooses subtitles, Back closes. */
@OptIn(UnstableApi::class)
@Composable
private fun TvVideo(
    repo: HomeRepository,
    folders: TvFolders,
    entry: DriveEntry,
    next: DriveEntry?,
    series: Series?,
    startAt: Long?,
    onProgress: (DriveEntry, Long, Long) -> Unit,
    onNext: (DriveEntry) -> Unit,
) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(Resume.PREFS, Context.MODE_PRIVATE) }
    val subPrefs = remember { context.getSharedPreferences(SUBS_PREFS, Context.MODE_PRIVATE) }
    // An episode reads "Lost  ·  S1 E2  ·  Pilot".
    fun label(e: DriveEntry) = series?.episodes?.firstOrNull { it.entry.path == e.path }?.let { "${series.title}  ·  ${it.code}  ·  ${it.label}" } ?: MediaTitles.cleanTitle(e.name)
    val title = remember { label(entry) }
    // Taken once: a Wi-Fi re-check that blanks the address for a moment must not restart the film.
    val url = remember { repo.drive.fileUrl(entry.path) }
    val saved = remember { startAt?.let { it to 0L } ?: Resume.parse(prefs.getString(entry.path, null))?.takeIf { Resume.shouldOffer(it.first, it.second) } }
    val player = rememberDrivePlayer(repo)
    // Resume on a series screen already chose the place: no question.
    var asking by remember { mutableStateOf(saved != null && startAt == null) }
    var failed by remember { mutableStateOf(url == null) }
    // The resume question waits for the film to be set up, so its answer can't be lost.
    var ready by remember { mutableStateOf(false) }
    var playing by remember { mutableStateOf(false) }
    var buffering by remember { mutableStateOf(true) }
    var pos by remember { mutableLongStateOf(0L) }
    var dur by remember { mutableLongStateOf(0L) }
    var poke by remember { mutableIntStateOf(0) }
    var showBar by remember { mutableStateOf(true) }
    var tracks by remember { mutableStateOf(emptyList<TextTrack>()) }
    var picking by remember { mutableStateOf(false) }
    var upNext by remember { mutableStateOf<DriveEntry?>(null) }
    var left by remember { mutableIntStateOf(UP_NEXT_SECONDS) }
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
        if (asking || d <= 0) return
        val p = player.currentPosition
        if (!Resume.counts(p, resumed, refusesJumps())) return
        prefs.edit { if (Resume.shouldOffer(p, d)) putString(entry.path, Resume.format(p, d)) else remove(entry.path) }
        onProgress(entry, p, d)
    }

    DisposableEffect(player) {
        val l = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                failed = true
                dropScan()
            }
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                playing = isPlaying
                if (!isPlaying) save()
            }
            override fun onPlaybackStateChanged(state: Int) {
                buffering = state == Player.STATE_BUFFERING
                if (state == Player.STATE_ENDED) {
                    dropScan()
                    save()
                    upNext = next
                }
            }
            override fun onTracksChanged(t: Tracks) { tracks = textTracks(t) }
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
                repo.drive.fileUrl(s.path)?.let { u -> MediaItem.SubtitleConfiguration.Builder(u.toUri()).setMimeType(s.mime).setLanguage(s.lang).setLabel(s.label).build() }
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
        // Starts buffering at the saved place, the likely answer; Start over seeks back.
        player.setMediaItem(item, saved?.first ?: 0L)
        player.prepare()
        player.playWhenReady = !asking
        ready = true
    }
    // Home on the remote leaves the app running: stop the sound and remember the place.
    // A scan ends too, with the film where it was before.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) {
        dropScan()
        player.pause()
        save()
    }
    IdleWhilePlaying(playing)
    LaunchedEffect(Unit) {
        var ticks = 0
        while (true) {
            pos = player.currentPosition
            dur = player.duration.coerceAtLeast(0)
            // Also every 5 s, in case the TV is switched off at the wall mid-film.
            if (playing && ++ticks % 10 == 0) save()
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
    LaunchedEffect(poke) {
        showBar = true
        delay(4_000)
        showBar = false
        noJump = false
    }
    LaunchedEffect(upNext) {
        val n = upNext ?: return@LaunchedEffect
        for (s in UP_NEXT_SECONDS downTo 1) {
            left = s
            delay(1_000)
        }
        onNext(n)
    }

    fun toggle() {
        if (player.playbackState == Player.STATE_ENDED) {
            player.seekTo(0)
            resumed = 0
            player.play()
        } else {
            player.playWhenReady = !player.playWhenReady
        }
    }
    fun jumpTo(ms: Long) {
        noJump = refusesJumps()
        if (noJump) return
        player.seekTo(ms)
        pos = ms
    }
    fun endScan(): TvScan.End? = scan.end().also { showScan() }
    fun choose(t: TextTrack?) {
        player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().apply {
            if (t == null) {
                clearOverridesOfType(C.TRACK_TYPE_TEXT)
                setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
            } else {
                setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                setOverrideForType(TrackSelectionOverride(t.group.mediaTrackGroup, t.index))
            }
        }.build()
        subPrefs.edit { putString("choice", if (t == null) "off" else t.lang ?: "on") }
        picking = false
    }

    // Back closes the picker, cancels up next or leaves a scan (no jump) before it closes the player.
    BackHandler(enabled = picking || upNext != null || mark != null) {
        if (picking) picking = false
        else if (upNext != null) upNext = null
        else {
            if (endScan()?.wasPlaying == true) player.play()
            poke++
        }
    }

    val fr = rememberKeyFocus(ready = !asking && !picking)
    Box(
        Modifier.fillMaxSize().then(
            if (asking) Modifier
            else Modifier.focusRequester(fr).focusable().onKeyEvent { e ->
                if (e.key == Key.Back) {
                    // Otherwise Back is the BackHandler's alone: cancelling up next here too would let it close the player as well.
                    val back = TvBack.key(picking, e.type == KeyEventType.KeyUp, e.nativeKeyEvent.isCanceled)
                    if (back == TvBack.CLOSE_PICKER) picking = false
                    return@onKeyEvent back != TvBack.LEAVE
                }
                if (failed || picking) return@onKeyEvent false
                val dir = when (e.key) {
                    Key.DirectionLeft, Key.MediaRewind -> -1
                    Key.DirectionRight, Key.MediaFastForward -> 1
                    else -> 0
                }
                if (e.type == KeyEventType.KeyUp && dir != 0) {
                    if (e.nativeKeyEvent.isCanceled) scan.letGo()
                    else if (scan.up(e.key.keyCode)) jumpTo(TvSeek.target(player.currentPosition, player.duration.coerceAtLeast(0), dir * TvScan.TAP_MS))
                    showScan()
                    poke++
                    return@onKeyEvent true
                }
                if (e.type != KeyEventType.KeyDown) return@onKeyEvent false
                upNext?.let { n ->
                    if (e.isSelect()) { onNext(n); return@onKeyEvent true }
                    upNext = null
                }
                val handled = when {
                    e.isSelect() && scan.active -> {
                        if (e.repeat() == 0) endScan()?.let { jumpTo(it.markerMs); player.play() }
                        true
                    }
                    // Play carries on from where the film was before the scan.
                    e.key == Key.MediaPlay || (e.key == Key.MediaPlayPause || e.key == Key.Spacebar) && scan.active -> { endScan(); player.play(); true }
                    e.isSelect() || e.key == Key.MediaPlayPause || e.key == Key.Spacebar -> { if (e.repeat() == 0) toggle(); true }
                    e.key == Key.MediaPause -> { player.pause(); true }
                    dir != 0 -> { scan.down(e.key.keyCode, dir, e.repeat(), SystemClock.uptimeMillis()); showScan(); true }
                    e.key == Key.DirectionUp -> { if (e.repeat() == 0 && !scan.active) { dropScan(); picking = true }; true }
                    e.key == Key.DirectionDown -> true
                    else -> false
                }
                if (handled) poke++
                handled
            },
        ),
        contentAlignment = Alignment.Center,
    ) {
        AndroidView(
            factory = { c ->
                PlayerView(c).apply {
                    this.player = player
                    useController = false
                    isFocusable = false
                    // Captions to read from the sofa: larger, outlined, on a soft dark box.
                    subtitleView?.apply {
                        setStyle(CaptionStyleCompat(android.graphics.Color.WHITE, 0x99000000.toInt(), android.graphics.Color.TRANSPARENT, CaptionStyleCompat.EDGE_TYPE_OUTLINE, android.graphics.Color.BLACK, null))
                        setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * 1.3f)
                        setApplyEmbeddedFontSizes(false)
                    }
                }
            },
            update = { it.keepScreenOn = playing },
            onRelease = { it.player = null },
            modifier = Modifier.fillMaxSize(),
        )
        when {
            failed -> Note("Couldn't play this file")
            buffering && (!asking || !ready) -> Spinner(40.dp, Tw.slate300)
        }

        if (!failed && !asking && (showBar || !playing) && upNext == null) {
            val m = mark
            val shown = m?.markerMs ?: pos
            fun along(ms: Long) = if (dur > 0) ms.toFloat() / dur else 0f
            Column(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                    .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.85f))))
                    .padding(horizontal = 48.dp, vertical = 27.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(Modifier.heightIn(min = 28.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    if (m?.gear != null) Text("${if (m.dir > 0) "▶▶" else "◀◀"} ${m.gear}x", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                    else SIcon(if (playing) Icons.Filled.Pause else Lucide.Play, 28.dp, Color.White)
                    Text(title, color = Color.White, fontSize = 22.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text(if (dur > 0) "${Resume.clock(shown)} / ${Resume.clock(dur)}" else Resume.clock(shown), color = Tw.slate300, fontSize = 18.sp)
                }
                if (m == null) ProgressLine(along(pos))
                else ProgressLine(
                    along(m.fromMs),
                    // The bar is 4 dp while scanning, as on Vega; the padding keeps the rows above it still.
                    Modifier.padding(vertical = 1.dp).drawWithContent {
                        drawContent()
                        val w = 6.dp.toPx()
                        val h = 16.dp.toPx()
                        drawRoundRect(Color.White, Offset(size.width * along(m.markerMs) - w / 2, (size.height - h) / 2), Size(w, h), CornerRadius(w / 2))
                    },
                    height = 4.dp,
                    fill = Color.White.copy(alpha = 0.4f),
                )
                if (m != null) Text("Select to play from here, Back to return", color = Tw.slate300, fontSize = 16.sp)
                else if (noJump) Text("Can't jump in this video", color = Tw.slate300, fontSize = 16.sp)
                else if (tracks.isNotEmpty()) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SIcon(Icons.Filled.ClosedCaption, 20.dp, Tw.slate300)
                        Text("Up: subtitles (${tracks.firstOrNull { it.selected }?.label ?: "off"})", color = Tw.slate300, fontSize = 16.sp)
                    }
                }
            }
        }

        if (picking) SubtitlePicker(tracks, Modifier.align(Alignment.CenterEnd)) { choose(it) }

        upNext?.let { n ->
            Column(
                Modifier.align(Alignment.BottomEnd).padding(48.dp).clip(RoundedCornerShape(20.dp)).background(Color.Black.copy(alpha = 0.8f)).padding(24.dp).width(420.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text("${if (series != null) "Next episode" else "Up next"} in $left", color = Tw.slate300, fontSize = 16.sp)
                Text(label(n), color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text("Select to play now, Back to stay here", color = Tw.slate400, fontSize = 15.sp)
            }
        }

        if (asking && saved != null && ready) {
            Column(
                Modifier.clip(RoundedCornerShape(20.dp)).background(Color.Black.copy(alpha = 0.8f)).padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                Text(title, color = Color.White, fontSize = 22.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    BtnPrimary(Modifier.tvInitialFocus(), onClick = {
                        asking = false
                        player.play()
                    }) { BtnIcon(Lucide.Play, 20.dp); BtnText("Resume from ${Resume.clock(saved.first)}", 18) }
                    BtnGhost(onClick = {
                        player.seekTo(0)
                        resumed = 0
                        asking = false
                        player.play()
                    }) { BtnText("Start over", 18) }
                }
            }
        }
    }
}

/** Off, then every text track (files beside the film and ones inside it). Focus starts on the current choice. */
@Composable
private fun SubtitlePicker(tracks: List<TextTrack>, modifier: Modifier, onChoose: (TextTrack?) -> Unit) {
    val current = tracks.indexOfFirst { it.selected }
    Column(
        modifier.padding(48.dp).width(360.dp).clip(RoundedCornerShape(20.dp)).background(Color.Black.copy(alpha = 0.85f)).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text("Subtitles", color = Tw.slate300, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(8.dp))
        PickerRow("Off", current < 0, Modifier.then(if (current < 0) Modifier.tvInitialFocus() else Modifier)) { onChoose(null) }
        tracks.forEachIndexed { i, t ->
            PickerRow(t.label, t.selected, if (i == current) Modifier.tvInitialFocus() else Modifier) { onChoose(t) }
        }
        if (tracks.isEmpty()) Text("This film has no subtitles. Put a .srt file in its folder.", color = Tw.slate400, fontSize = 15.sp, modifier = Modifier.padding(8.dp))
    }
}

@Composable
private fun PickerRow(label: String, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Row(
        modifier.fillMaxWidth().pressable(onClick = onClick).clip(RoundedCornerShape(12.dp))
            .background(if (selected) Color.White.copy(alpha = 0.12f) else Color.Transparent).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        SIcon(Lucide.Check, 18.dp, if (selected) Color.White else Color.Transparent)
        Text(label, color = Color.White, fontSize = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
