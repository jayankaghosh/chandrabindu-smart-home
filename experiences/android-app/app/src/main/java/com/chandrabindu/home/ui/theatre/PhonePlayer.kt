package com.chandrabindu.home.ui.theatre

import android.content.pm.ActivityInfo
import android.os.Build
import android.view.WindowManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.FilmTouch
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import kotlin.math.max
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first

private const val BAR_MS = 4_000L
private const val REST_MS = 3_500L

private enum class PhonePanel { EPISODES, SOUND, ABOUT, LIGHTS, SPEED }

/** A film on a phone, full screen and lying down: the same film as the TV's ([Film]) with controls for a finger. [row] is what plays after it; see TvPlayer for the rest. */
@Composable
internal fun PhonePlayer(
    repo: HomeRepository, t: Theatre, start: DriveEntry, row: List<DriveEntry>, series: Series? = null, startAt: Long? = null,
    onProgress: (DriveEntry, Long, Long) -> Unit = { _, _, _ -> }, /** What a like goes to: the film, or the whole series. */ rateId: (DriveEntry) -> String = { it.path }, onClose: () -> Unit,
) {
    var entry by remember { mutableStateOf(start) }
    val kept = remember { Kept() }
    val activity = LocalActivity.current
    // Lying down whichever way the phone's own setting is; a tablet or a fold may keep its shape.
    DisposableEffect(Unit) {
        val was = activity?.requestedOrientation ?: ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        activity?.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        onDispose { activity?.requestedOrientation = was }
    }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        HideBars()
        // Touches land in this window, not the activity: count them as use, so the screensaver keeps away.
        Box(Modifier.fillMaxSize().background(Color.Black).pointerInput(Unit) {
            awaitPointerEventScope { while (true) { awaitPointerEvent(PointerEventPass.Initial); Idle.touched(); kept.unwatched = 0 } }
        }) {
            key(entry.path) {
                FilmGate(repo, entry.path, onLeave = onClose) {
                    val id = rateId(entry)
                    PhoneVideo(
                        repo, t.folders, entry, MediaTitles.nextInRow(row, entry.path), series, startAt.takeIf { entry.path == start.path }, kept, onProgress,
                        t.taste.ratings[id] ?: 0, { r -> t.rate(id, r) }, { entry = it }, onClose,
                    )
                }
            }
        }
    }
}

/** The dialog's own window covers the camera cut-out and hides the status and navigation bars; a swipe from the edge shows them for a moment. */
@Composable
private fun HideBars() {
    val view = LocalView.current
    LaunchedEffect(Unit) {
        val window = (view.parent as? DialogWindowProvider)?.window ?: return@LaunchedEffect
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES }
        }
        WindowCompat.getInsetsController(window, view).run {
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            hide(WindowInsetsCompat.Type.systemBars())
        }
    }
}

/** Tap for the controls, tap again to put them away; a double tap on a side skips 10 seconds, in the middle it plays and pauses. Holding the right half plays at 2x, the left half goes back at 2x. */
@Composable
private fun PhoneVideo(
    repo: HomeRepository, folders: DriveFolders, entry: DriveEntry, next: DriveEntry?, series: Series?, startAt: Long?, kept: Kept,
    onProgress: (DriveEntry, Long, Long) -> Unit, rating: Int?, onRate: (Int) -> Unit, onPlay: (DriveEntry) -> Unit, onClose: () -> Unit,
) {
    val film = rememberFilm(repo, folders, entry, next, series, startAt, kept, onProgress, onPlay)
    val title = film.title
    var bar by remember { mutableStateOf(true) }
    var poke by remember { mutableIntStateOf(0) }
    var panel by remember { mutableStateOf<PhonePanel?>(null) }
    var resting by remember { mutableStateOf(false) }
    /** Where the finger is on the line, while it is there. */
    var drag by remember { mutableStateOf<Long?>(null) }
    film.onStopped = {
        panel = null
        drag = null
    }
    val showing = film.opened && !film.asking && film.trouble == null
    LaunchedEffect(bar, poke, film.opened, film.playing, panel, drag != null) {
        if (!bar || !film.playing || panel != null || drag != null) return@LaunchedEffect
        delay(BAR_MS)
        bar = false
        film.noJump = false
    }
    // Paused and left alone: the pause screen.
    val idle = showing && !film.playing && film.held == 0 && !film.over && panel == null && drag == null
    LaunchedEffect(idle, poke) {
        resting = false
        if (!idle) return@LaunchedEffect
        delay(REST_MS)
        resting = true
    }
    LaunchedEffect(film.held) { film.rewind() }
    LaunchedEffect(panel) { if (panel != null) film.letGo() }
    film.busy = { panel != null || drag != null }
    fun press(act: () -> Unit) {
        poke++
        act()
    }
    BackHandler {
        when {
            panel != null -> panel = null
            film.upNext != null -> film.upNext = null
            film.still != null -> film.still = null
            else -> onClose()
        }
    }

    Box(
        Modifier.fillMaxSize().pointerInput(showing) {
            if (showing) detectTapGestures(
                // Lifted, or taken away by the system: either ends a hold.
                onPress = { try { tryAwaitRelease() } finally { film.letGo() } },
                onLongPress = {
                    if (panel == null && film.upNext == null && film.still == null && !film.over) film.hold(if (it.x < size.width / 2f) -1 else 1)
                    if (film.noJump) bar = true
                    poke++
                },
                onDoubleTap = {
                    when (val dir = FilmTouch.side(it.x, size.width.toFloat())) {
                        0 -> film.toggle()
                        else -> film.skip(dir)
                    }
                    // A refused jump says so among the controls.
                    if (film.noJump) bar = true
                    poke++
                },
                onTap = {
                    if (panel != null) panel = null else if (film.playing) bar = !bar else bar = true
                    poke++
                },
            )
        },
        contentAlignment = Alignment.Center,
    ) {
        val ui = showing && film.upNext == null && film.still == null && panel == null && film.held == 0 && (!film.playing || bar || drag != null)
        // Above the controls.
        FilmPicture(film, subs = showing && !resting && drag == null && !(film.over && film.upNext != null) && film.still == null, cue = film.cueSize.phone, bottom = if (ui || film.upNext != null) 0.36f else 0.07f)
        if (!film.opened && film.trouble == null && !(film.asking && film.ready)) {
            Opening(repo, entry, title)
            Box(Modifier.align(Alignment.TopStart).playerEdges()) { RoundButton(Lucide.ChevronLeft, "Back", onClick = onClose) }
        }
        if (showing && film.playing && (film.buffering || film.mending)) Spinner(44.dp, Accent)
        if (ui) TouchControls(
            repo, entry, film, drag, resting, rating, onRate, onClose,
            onDrag = { drag = it },
            onDrop = { drag?.let(film::jumpTo); drag = null; poke++ },
            onPanel = { press { panel = it } }, episodes = series != null, onNext = next?.takeIf { series != null }?.let { n -> { onPlay(n) } }, press = ::press,
        )
        if (showing && panel == null && film.upNext == null) film.puff?.takeIf { film.held == 0 }?.let { PuffView(it) }
        // At the top of its half, clear of the finger.
        if (film.held != 0) Box(Modifier.align(BiasAlignment(0.5f * film.held, -1f)).playerEdges().clip(CircleShape).background(Color(0x9E050509))) {
            Pill(if (film.held < 0) Lucide.Rewind else Lucide.FastForward, "2x", false)
        }

        val shut = { panel = null }
        when (panel) {
            null -> {}
            PhonePanel.SPEED -> SpeedPanel(film.speed, film::changeSpeed, shut)
            PhonePanel.SOUND -> SoundPanel(film.audios, film::pickAudio, film.subs, film::pickSubs, film.cueSize, film::changeSize, shut)
            PhonePanel.ABOUT -> AboutPanel(repo, entry.path, shut)
            PhonePanel.LIGHTS -> LightsPanel(repo, shut)
            PhonePanel.EPISODES -> series?.let { s -> EpisodesPanel(repo, s, entry.path, film.pos, film.dur, shut) { if (it.entry.path == entry.path) shut() else onPlay(it.entry) } }
        }

        if (showing) film.upNext?.let { NextCard(repo, it, film.titleOf(it), film.left, onPlay = { onPlay(it) }) { film.upNext = null } }
        val word = if (title.episode != null) "episode" else "film"
        film.still?.let { n ->
            Ask(
                "Still watching ${if (title.episode != null) title.name else "films"}?", "$UNWATCHED ${word}s have played without a touch.", solid = false,
                "Keep watching" to { onPlay(n) }, "Stop here" to onClose,
            )
        }
        if (film.asking && film.saved != null && film.ready && film.trouble == null) {
            ResumeAsk(title, film.saved.first, film.saved.second, onResume = {
                film.asking = false
                film.player.play()
            }, onAgain = {
                film.asking = false
                film.startAgain()
            })
            Box(Modifier.align(Alignment.TopStart).playerEdges()) { RoundButton(Lucide.ChevronLeft, "Back", onClick = onClose) }
        }
        TroubleAsk(film.trouble, word, onClose)
    }
}

/** What lies over the film: its title and the time at the top, the line and the buttons at the foot, and in between, once paused for a while, what it is about. */
@Composable
private fun BoxScope.TouchControls(
    repo: HomeRepository, entry: DriveEntry, film: Film, drag: Long?, resting: Boolean, rating: Int?, onRate: (Int) -> Unit, onClose: () -> Unit,
    onDrag: (Long) -> Unit, onDrop: () -> Unit, onPanel: (PhonePanel) -> Unit, episodes: Boolean, onNext: (() -> Unit)?, press: (() -> Unit) -> Unit,
) {
    val title = film.title
    val at = drag ?: film.pos
    val left = (film.dur - at).coerceAtLeast(0)
    if (resting) Box(Modifier.fillMaxSize().background(Color(0x99050509)))
    else Box(Modifier.align(Alignment.TopCenter).fillMaxWidth().height(110.dp).background(Brush.verticalGradient(listOf(Color(0xD9050509), Color.Transparent))))
    BottomScrim(Modifier.align(Alignment.BottomCenter))

    Column(Modifier.fillMaxSize().playerEdges()) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            RoundButton(Lucide.ChevronLeft, "Back", onClick = onClose)
            Column(Modifier.weight(1f)) {
                Text(title.name, color = Color.White, fontSize = 18.sp, lineHeight = 23.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                title.episode?.let { Text("${it.code}  ·  ${it.label}", color = Tw.slate300, fontSize = 14.sp, lineHeight = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
            Clock(film.dur, left, film.speed)
        }
        Column(Modifier.weight(1f).padding(top = 8.dp).widthIn(max = 560.dp), verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterVertically)) {
            if (resting) {
                title.description?.let { Text(it, color = Tw.slate200, fontSize = 15.sp, lineHeight = 21.sp, maxLines = 3, overflow = TextOverflow.Ellipsis) }
                rating?.let { r ->
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        for (v in listOf(1, -1)) {
                            val picked = r == v
                            val label = if (v > 0) (if (picked) "Liked" else "Like") else if (picked) "Disliked" else "Dislike"
                            PlayerPress(22.dp, onClick = { onRate(if (picked) 0 else v) }) { Pill(if (v > 0) Lucide.ThumbsUp else Lucide.ThumbsDown, label, it, picked) }
                        }
                    }
                }
            }
        }
        Row(Modifier.padding(bottom = 2.dp)) {
            Text(if (film.noJump) "Can't jump in this film" else Resume.clock(at) + if (film.speed != 1f) "  ·  ${speedText(film.speed)} speed" else "", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
            if (film.dur > 0) Text("-${Resume.clock(left)}", color = Tw.slate300, fontSize = 14.sp)
        }
        SeekLine(repo, entry.path, film, at, drag != null, onDrag, onDrop)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            RoundButton(Lucide.Rewind, "Back 10 seconds") { press { film.skip(-1) } }
            RoundButton(if (film.playing) Lucide.Pause else Lucide.Play, if (film.playing) "Pause" else "Play") { press { film.toggle() } }
            RoundButton(Lucide.FastForward, "Forward 10 seconds") { press { film.skip(1) } }
            if (episodes) RoundButton(Lucide.List, "Episodes") { onPanel(PhonePanel.EPISODES) }
            RoundButton(Lucide.Captions, "Audio and subtitles") { onPanel(PhonePanel.SOUND) }
            RoundButton(Lucide.Info, "About") { onPanel(PhonePanel.ABOUT) }
            RoundButton(Lucide.Lightbulb, "Lights") { onPanel(PhonePanel.LIGHTS) }
            RoundButton(Lucide.Gauge, "Speed") { onPanel(PhonePanel.SPEED) }
            onNext?.let { RoundButton(Lucide.SkipForward, "Next episode", onClick = it) }
            RoundButton(Lucide.RotateCcw, "Start over") { press { film.startAgain() } }
        }
    }
}

@Composable
private fun RoundButton(icon: ImageVector, label: String, onClick: () -> Unit) {
    Box(
        Modifier.size(48.dp).clip(CircleShape).clickable(role = Role.Button, onClick = onClick).padding(4.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.12f)).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { SIcon(icon, 20.dp, Color.White) }
}

/** The film's line, to tap or drag along, with the picture at the finger above it. The film moves once the finger lifts. */
@Composable
private fun SeekLine(repo: HomeRepository, path: String, film: Film, at: Long, dragging: Boolean, onDrag: (Long) -> Unit, onDrop: () -> Unit) {
    fun along(ms: Long) = if (film.dur > 0) (ms.toFloat() / film.dur).coerceIn(0f, 1f) else 0f
    val drop by rememberUpdatedState(onDrop)
    val move by rememberUpdatedState(onDrag)
    BoxWithConstraints(
        Modifier.fillMaxWidth().height(36.dp)
            .semantics {
                contentDescription = "Place in the film"
                stateDescription = Resume.clock(film.pos)
                progressBarRangeInfo = ProgressBarRangeInfo(along(film.pos), 0f..1f)
                setProgress { film.jumpTo((it * film.dur).toLong()); true }
            }
            .pointerInput(film) {
                awaitEachGesture {
                    val down = awaitFirstDown()
                    if (film.dur <= 0) return@awaitEachGesture
                    down.consume()
                    fun to(x: Float) = move(FilmTouch.placeAt(x, size.width.toFloat(), film.dur))
                    to(down.position.x)
                    horizontalDrag(down.id) { it.consume(); to(it.position.x) }
                    drop()
                }
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        Canvas(Modifier.fillMaxWidth().height(4.dp)) {
            fun bar(part: Float, color: Color) = drawRoundRect(color, size = Size(size.width * part, size.height), cornerRadius = CornerRadius(size.height / 2))
            bar(1f, Color.White.copy(alpha = 0.22f))
            bar(along(film.loaded), Color.White.copy(alpha = 0.3f))
            bar(along(at), Accent)
            val node = Offset(size.width * along(at), size.height / 2)
            drawCircle(Ink, (if (dragging) 11 else 9).dp.toPx(), node)
            drawCircle(Accent, (if (dragging) 9 else 7).dp.toPx(), node, style = Stroke(4.dp.toPx()))
        }
        if (dragging) {
            val x = (maxWidth * along(at) - 80.dp).coerceIn(0.dp, (maxWidth - 160.dp).coerceAtLeast(0.dp))
            ScanShot(repo, path, at, Modifier.align(Alignment.TopStart).offset(x, (-34).dp).width(160.dp).wrapContentHeight(Alignment.Bottom, unbounded = true).height(92.dp))
        }
    }
}
