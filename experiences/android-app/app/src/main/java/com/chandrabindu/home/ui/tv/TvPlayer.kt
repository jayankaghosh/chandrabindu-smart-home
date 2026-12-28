package com.chandrabindu.home.ui.tv

import android.os.SystemClock
import android.view.View
import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.TvBack
import com.chandrabindu.home.data.TvScan
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.theatre.Accent
import com.chandrabindu.home.ui.theatre.Ask
import com.chandrabindu.home.ui.theatre.DriveFolders
import com.chandrabindu.home.ui.theatre.AboutPanel
import com.chandrabindu.home.ui.theatre.EpisodesPanel
import com.chandrabindu.home.ui.theatre.Film
import com.chandrabindu.home.ui.theatre.FilmGate
import com.chandrabindu.home.ui.theatre.FilmPicture
import com.chandrabindu.home.ui.theatre.Kept
import com.chandrabindu.home.ui.theatre.LightsPanel
import com.chandrabindu.home.ui.theatre.NextCard
import com.chandrabindu.home.ui.theatre.Opening
import com.chandrabindu.home.ui.theatre.PuffView
import com.chandrabindu.home.ui.theatre.ResumeAsk
import com.chandrabindu.home.ui.theatre.SoundPanel
import com.chandrabindu.home.ui.theatre.SpeedPanel
import com.chandrabindu.home.ui.theatre.TroubleAsk
import com.chandrabindu.home.ui.theatre.UNWATCHED
import com.chandrabindu.home.ui.theatre.isSelect
import com.chandrabindu.home.ui.theatre.rememberFilm
import com.chandrabindu.home.ui.theatre.rememberKeyFocus
import com.chandrabindu.home.ui.theatre.repeat
import kotlinx.coroutines.delay

private const val BAR_MS = 4_000L
private const val ROW_MS = 10_000L
private const val REST_MS = 3_500L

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
    folders: DriveFolders,
    start: DriveEntry,
    row: List<DriveEntry>,
    series: Series? = null,
    startAt: Long? = null,
    onProgress: (DriveEntry, Long, Long) -> Unit = { _, _, _ -> },
    /** What a like of this one goes to: the film, or the whole series. */
    rateId: (DriveEntry) -> String = { it.path },
    ratings: Map<String, Int> = emptyMap(),
    onRate: (String, Int) -> Unit = { _, _ -> },
    onClose: (DriveEntry) -> Unit,
) {
    var entry by remember { mutableStateOf(start) }
    val kept = remember { Kept() }
    Dialog(onDismissRequest = { onClose(entry) }, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // The remote's keys land in this window, not the activity: count them as use, so the screensaver keeps away.
        Box(Modifier.fillMaxSize().background(Color.Black).onPreviewKeyEvent { Idle.touched(); kept.unwatched = 0; false }) {
            key(entry.path) {
                // The app's usual spacing between letters would push the last button off the row.
                ProvideTextStyle(LocalTextStyle.current.copy(letterSpacing = 0.sp)) {
                    FilmGate(repo, entry.path, onLeave = { onClose(entry) }) {
                        val id = rateId(entry)
                        TvVideo(
                            repo, folders, entry, MediaTitles.nextInRow(row, entry.path), series, startAt.takeIf { entry.path == start.path }, kept, onProgress,
                            ratings[id] ?: 0, { r -> onRate(id, r) }, { entry = it },
                        ) { onClose(entry) }
                    }
                }
            }
        }
    }
}

@Composable
internal fun Note(text: String, modifier: Modifier = Modifier) = Text(text, color = Tw.slate400, fontSize = 20.sp, modifier = modifier)

private enum class PanelName { EPISODES, SOUND, ABOUT, LIGHTS, SPEED }

/**
 * A film, the same as the Vega app's VideoPlayer.tsx. Select plays and pauses, left and right jump (held, they scan:
 * [TvScan]), Down goes to the buttons, Up to the sounds and subtitles, and Back goes one step back.
 */
@OptIn(UnstableApi::class)
@Composable
private fun TvVideo(
    repo: HomeRepository,
    folders: DriveFolders,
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
    val film = rememberFilm(repo, folders, entry, next, series, startAt, kept, onProgress, onPlay)
    val title = film.title
    var asking by film::asking
    val trouble by film::trouble
    val opened by film::opened
    val playing by film::playing
    val over by film::over
    val buffering by film::buffering
    val pos by film::pos
    val dur by film::dur
    val noJump by film::noJump
    var puff by film::puff
    var upNext by film::upNext
    var still by film::still
    val player = film.player
    var bar by remember { mutableStateOf(true) }
    var poke by remember { mutableIntStateOf(0) }
    // The remote is on the row of buttons, starting at this one.
    var row by remember { mutableStateOf<String?>(null) }
    var panel by remember { mutableStateOf<PanelName?>(null) }
    var resting by remember { mutableStateOf(false) }
    // Select went down on the next film's card.
    var taking by remember { mutableStateOf(false) }
    val scan = remember { TvScan() }
    var mark by remember { mutableStateOf<TvScan.View?>(null) }
    var holding by remember { mutableStateOf(false) }
    fun showScan() {
        mark = scan.view()
        holding = scan.holding
    }
    fun dropScan() {
        scan.reset()
        showScan()
    }

    film.onStopped = {
        dropScan()
        row = null
        panel = null
    }
    film.busy = { scan.active || scan.holding || row != null || panel != null }
    // A scan ends as the app is left, with the film where it was before.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { dropScan() }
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
        film.noJump = false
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
    fun startAgain() {
        row = null
        film.startAgain()
    }
    fun toggle() = if (over) startAgain() else film.toggle()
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
                else if (scan.up(e.key.keyCode)) film.skip(dir)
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
                    if (e.repeat() == 0) endScan()?.let { film.jumpTo(it.markerMs); player.play() }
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
        // Above the controls, and beside an open panel.
        FilmPicture(
            film, subs = showing && mark == null && !resting && !(over && upNext != null) && still == null, cue = film.cueSize.tv,
            bottom = (if ((ui && panel == null) || upNext != null) 168f else 47f) / 540f, right = if (panel != null) 400 else 0,
        )
        if (!opened && trouble == null && !(asking && film.ready)) Opening(repo, entry, title)
        if (showing && playing && (buffering || film.mending) && mark == null && !over) Spinner(48.dp, Accent)

        if (ui) {
            val buttons = listOfNotNull(
                if (series != null) BarButton("episodes", Lucide.List, "Episodes") { row = "episodes"; open(PanelName.EPISODES) } else null,
                BarButton("sound", Lucide.Captions, "Subtitles") { row = "sound"; open(PanelName.SOUND) },
                BarButton("about", Lucide.Info, "About") { row = "about"; open(PanelName.ABOUT) },
                BarButton("lights", Lucide.Lightbulb, "Lights") { row = "lights"; open(PanelName.LIGHTS) },
                BarButton("speed", Lucide.Gauge, "Speed") { row = "speed"; open(PanelName.SPEED) },
                if (series != null && next != null) BarButton("next", Lucide.SkipForward, "Next", right = true) { onPlay(next) } else null,
                BarButton("again", Lucide.RotateCcw, "Start over", right = true) { startAgain() },
            )
            Controls(
                repo, entry.path, title,
                ControlsView(
                    mark?.fromMs ?: pos, dur, film.loaded, film.speed, mark, if (noJump) "Can't jump in this film" else null, row, panel != null, resting,
                    if (series != null) next?.let { film.titleOf(it).episode?.label } else null, rating, onRate,
                ),
                buttons,
            )
        }
        if (showing && panel == null && upNext == null) puff?.let { PuffView(it) }

        when (panel) {
            null -> {}
            PanelName.SPEED -> SpeedPanel(film.speed, film::changeSpeed)
            PanelName.SOUND -> SoundPanel(film.audios, film::pickAudio, film.subs, film::pickSubs, film.cueSize, film::changeSize)
            PanelName.ABOUT -> AboutPanel(repo, entry.path)
            PanelName.LIGHTS -> LightsPanel(repo)
            PanelName.EPISODES -> series?.let { s -> EpisodesPanel(repo, s, entry.path, pos, dur) { if (it.entry.path == entry.path) closePanel() else onPlay(it.entry) } }
        }

        if (showing) upNext?.let { NextCard(repo, it, film.titleOf(it), film.left) }

        val word = if (title.episode != null) "episode" else "film"
        still?.let { n ->
            Ask(
                "Still watching ${if (title.episode != null) title.name else "films"}?", "$UNWATCHED ${word}s have played with no button pressed.", solid = false,
                "Keep watching" to { onPlay(n) }, "Stop here" to onClose,
            )
        }
        if (asking && film.saved != null && film.ready && trouble == null) {
            ResumeAsk(title, film.saved.first, film.saved.second, onResume = {
                asking = false
                player.play()
            }, onAgain = {
                asking = false
                startAgain()
            })
        }
        TroubleAsk(trouble, word, onClose)
    }
}
