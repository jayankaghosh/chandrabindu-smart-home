package com.chandrabindu.home.ui.theatre

import android.graphics.Bitmap
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.key
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.R
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.Episode
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HourClock
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Trouble
import com.chandrabindu.home.ui.sleek.FocusRing
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.focusRing
import com.chandrabindu.home.ui.sleek.icon
import com.chandrabindu.home.ui.sleek.isTv
import com.chandrabindu.home.ui.tv.SafeX
import com.chandrabindu.home.ui.tv.SafeY
import kotlin.math.max
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.first

// What the film players of the TV and the phone draw over the picture. Each has its own controls.

/** The blue of the logo's circuit. */
internal val Accent = Color(0xFF4C94FF)
internal val Ink = Color(0xFF0B0B0F)
internal val PanelBg = Ink.copy(alpha = 0.94f)
internal val PicBg = Color(0xFF1E293B)
private const val DRAW_FRAMES = 12

/** What a film is called: its name, or its series and which [episode]. */
internal data class FilmTitle(val name: String, val episode: Episode? = null, val description: String? = episode?.description)

/** Clear of a TV's cropped edges, or of a phone's bars and camera. */
@Composable
internal fun Modifier.playerEdges() = if (isTv()) padding(horizontal = SafeX, vertical = SafeY) else safeDrawingPadding().padding(16.dp)

/** A focus stop with the player's ring. [content] hears whether it has the focus. */
@Composable
internal fun PlayerPress(radius: Dp, modifier: Modifier = Modifier, onClick: () -> Unit, content: @Composable BoxScope.(Boolean) -> Unit) {
    val source = remember { MutableInteractionSource() }
    val on by source.collectIsFocusedAsState()
    Box(modifier.focusRing(on, radius).clickable(source, null, role = Role.Button, onClick = onClick)) { content(on) }
}

@Composable
internal fun Logo(width: Dp) {
    Box(Modifier.size(width, width * 320f / 300f)) {
        Image(painterResource(R.drawable.player_house), null, Modifier.fillMaxSize())
        Image(painterResource(R.drawable.player_circuit), null, Modifier.fillMaxSize())
    }
}

/** The house draws itself, then its circuit lights up and glows until the film is ready. */
@Composable
private fun DrawingLogo(width: Dp) {
    // The outline being drawn: 12 pictures side by side.
    val drawing = ImageBitmap.imageResource(R.drawable.player_house_draw)
    val circuit = ImageBitmap.imageResource(R.drawable.player_circuit)
    var frame by remember { mutableIntStateOf(0) }
    val glow = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        while (frame < DRAW_FRAMES - 1) {
            delay(110)
            frame++
        }
        while (true) {
            glow.animateTo(1f, tween(900))
            glow.animateTo(0.35f, tween(900))
        }
    }
    Canvas(Modifier.size(width, width * 320f / 300f)) {
        val to = IntSize(size.width.toInt(), size.height.toInt())
        val w = drawing.width / DRAW_FRAMES
        drawImage(drawing, srcOffset = IntOffset(frame * w, 0), srcSize = IntSize(w, drawing.height), dstSize = to, filterQuality = FilterQuality.Medium)
        drawImage(circuit, dstSize = to, alpha = glow.value, filterQuality = FilterQuality.Medium)
    }
}

/** A film's thumbnail from the hub, null while it loads or when there's none. */
@Composable
internal fun Thumb(repo: HomeRepository, path: String, modifier: Modifier, alpha: Float = 1f) {
    val bmp by produceState<Bitmap?>(null, path) { value = DriveMedia.bitmap(repo.drive.thumbUrl(path), repo.client.token, 320, cache = false) }
    bmp?.let { Image(it.asImageBitmap(), null, modifier, contentScale = ContentScale.Crop, alpha = alpha) }
}

/** In place of a spinner while the film gets ready. */
@Composable
internal fun Opening(repo: HomeRepository, entry: DriveEntry, title: FilmTitle) {
    Box(Modifier.fillMaxSize().background(Ink), contentAlignment = Alignment.Center) {
        Thumb(repo, entry.path, Modifier.fillMaxSize(), alpha = 0.28f)
        Column(Modifier.padding(horizontal = if (isTv()) 120.dp else 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            DrawingLogo(if (isTv()) 150.dp else 110.dp)
            Text(
                title.name, color = Color.White, fontSize = if (isTv()) 46.sp else 30.sp, lineHeight = if (isTv()) 52.sp else 36.sp, fontWeight = FontWeight.ExtraBold, textAlign = TextAlign.Center,
                maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 10.dp, bottom = 6.dp),
            )
            title.episode?.let { Text("${it.long}: ${it.label}", color = Tw.slate300, fontSize = 20.sp, textAlign = TextAlign.Center) }
        }
    }
}

/** The picture where the marker is. One is asked for at a time, so the hub makes only as many as can be seen. */
@Composable
internal fun ScanShot(repo: HomeRepository, path: String, ms: Long, modifier: Modifier) {
    // Films have a keyframe every few seconds at most, so finer steps would show the same picture again.
    val want by rememberUpdatedState(ms / 5_000 * 5)
    var shot by remember { mutableStateOf<Bitmap?>(null) }
    // An older hub has no such pictures: the line and the times still show the place.
    var none by remember { mutableStateOf(false) }
    LaunchedEffect(path) {
        snapshotFlow { want }.conflate().collect { sec ->
            if (none) return@collect
            val got = DriveMedia.bitmap(repo.drive.frameUrl(path, sec), repo.client.token, 416, cache = false)
            if (got != null) shot = got else if (shot == null) none = true
        }
    }
    if (none) return
    Box(modifier.clip(RoundedCornerShape(10.dp)).background(Ink)) {
        shot?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
        Box(Modifier.fillMaxSize().border(3.dp, Accent, RoundedCornerShape(10.dp)))
    }
}

@Composable
internal fun Pill(icon: ImageVector?, label: String, on: Boolean, picked: Boolean = false, modifier: Modifier = Modifier) {
    val fg = if (on) Tw.slate900 else Color.White
    Row(
        modifier.height(44.dp).clip(CircleShape).background(if (on) Color.White else if (picked) Accent.copy(alpha = 0.4f) else Color.White.copy(alpha = 0.12f)).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        icon?.let { SIcon(it, 20.dp, fg) }
        Text(label, color = fg, fontSize = 16.sp, fontWeight = FontWeight.Medium, maxLines = 1)
    }
}

internal fun minutes(ms: Long) = (ms + 59_999) / 60_000
internal fun speedText(v: Float) = "${if (v % 1 == 0f) "${v.toInt()}" else "$v"}x"

@Composable
internal fun BottomScrim(modifier: Modifier) =
    Box(modifier.fillMaxWidth().height(270.dp).background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xEB050509)))))

/** The time of day, which goes on while the film is paused, and when the film ends. */
@Composable
internal fun Clock(durMs: Long, leftMs: Long, speed: Float) {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            now = System.currentTimeMillis()
            delay(10_000)
        }
    }
    Column(horizontalAlignment = Alignment.End) {
        Text(HourClock.time(now), color = Color.White, fontSize = 22.sp, lineHeight = 26.sp, fontWeight = FontWeight.Bold)
        if (durMs > 0) Text("Ends at ${HourClock.time(now + (leftMs / speed).toLong())}", color = Tw.slate300, fontSize = 16.sp, lineHeight = 21.sp)
    }
}

/** What a key just did, big, where the eye is: [side] -1 left, 0 middle, 1 right. */
internal data class Puff(val icon: ImageVector, val text: String?, val side: Int, val at: Long)

@Composable
internal fun BoxScope.PuffView(p: Puff) {
    Column(
        Modifier.align(Alignment.Center).offset(x = (if (isTv()) 270.dp else 200.dp) * p.side).size(if (isTv()) 132.dp else 104.dp).clip(CircleShape).background(Color(0x9E050509)),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        SIcon(p.icon, if (p.text != null) 38.dp else 54.dp, Color.White)
        p.text?.let { Text(it, color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold) }
    }
}

@Composable
internal fun BoxScope.NextCard(repo: HomeRepository, entry: DriveEntry, title: FilmTitle, left: Int, /** For a finger; a TV has Select and Back. */ onPlay: (() -> Unit)? = null, onStay: () -> Unit = {}) {
    BottomScrim(Modifier.align(Alignment.BottomCenter))
    val shape = RoundedCornerShape(20.dp)
    Row(
        Modifier.align(Alignment.BottomEnd).playerEdges().widthIn(max = 430.dp).fillMaxWidth().clip(shape).background(PanelBg).border(if (onPlay == null) 3.dp else 1.dp, if (onPlay == null) FocusRing else Color.White.copy(alpha = 0.14f), shape)
            .then(if (onPlay != null) Modifier.clickable(onClick = onPlay) else Modifier).padding(17.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Box((if (onPlay == null) Modifier.size(150.dp, 84.dp) else Modifier.size(112.dp, 63.dp)).clip(RoundedCornerShape(10.dp)).background(PicBg)) { Thumb(repo, entry.path, Modifier.fillMaxSize()) }
        Column {
            Text("${if (title.episode != null) "Next episode" else "Up next"} in $left", color = Tw.slate300, fontSize = 15.sp)
            Text(
                title.episode?.label ?: title.name, color = Color.White, fontSize = 21.sp, lineHeight = 25.sp, fontWeight = FontWeight.Bold,
                maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp, bottom = 4.dp),
            )
            if (onPlay == null) Text("Select to play now, Back to stay", color = Tw.slate300, fontSize = 15.sp)
            else Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                PlayerPress(22.dp, onClick = onPlay) { Pill(null, "Play now", true) }
                PlayerPress(22.dp, onClick = onStay) { Pill(null, "Stay", it) }
            }
        }
    }
}

/** Over the film, paused where it was left: where that is, and the way on. */
@Composable
internal fun BoxScope.ResumeAsk(title: FilmTitle, posMs: Long, durMs: Long, onResume: () -> Unit, onAgain: () -> Unit) {
    val first = rememberKeyFocus()
    Box(Modifier.fillMaxSize().background(Color(0x59050509)))
    BottomScrim(Modifier.align(Alignment.BottomCenter))
    Column(
        Modifier.align(Alignment.BottomStart).playerEdges().widthIn(max = 420.dp).fillMaxWidth().clip(RoundedCornerShape(24.dp))
            .background(Color(0xDB0D0D13)).border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(24.dp)).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("You stopped here", color = Tw.slate300, fontSize = 16.sp)
        Text(title.name, color = Color.White, fontSize = 30.sp, lineHeight = 35.sp, fontWeight = FontWeight.ExtraBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
        title.episode?.let { Text("${it.long}: ${it.label}", color = Tw.slate300, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        Box(Modifier.fillMaxWidth().height(4.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.22f))) {
            Box(Modifier.fillMaxWidth((posMs.toFloat() / durMs).coerceIn(0f, 1f)).height(4.dp).background(Accent))
        }
        Row(Modifier.fillMaxWidth().padding(bottom = 4.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(Resume.clock(posMs), color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Text(Resume.timeLeft(posMs, durMs), color = Tw.slate300, fontSize = 17.sp)
        }
        PlayerPress(22.dp, Modifier.fillMaxWidth().focusRequester(first), onResume) { Pill(Lucide.Play, "Resume from ${Resume.clock(posMs)}", it, modifier = Modifier.fillMaxWidth()) }
        PlayerPress(22.dp, Modifier.fillMaxWidth(), onAgain) { Pill(Lucide.RotateCcw, "Start over", it, modifier = Modifier.fillMaxWidth()) }
    }
}

/** A question or a message; the first button has the focus. [solid] when there is no film to see behind it. */
@Composable
internal fun Ask(title: String, message: String?, solid: Boolean, vararg buttons: Pair<String, () -> Unit>, /** In place of the logo, under the title. */ content: (@Composable () -> Unit)? = null) {
    val first = rememberKeyFocus()
    val tv = isTv()
    Column(
        Modifier.fillMaxSize().background(if (solid) Ink else Color(0xC7050509))
            .then(if (tv) Modifier.padding(horizontal = 200.dp) else Modifier.verticalScroll(rememberScrollState()).playerEdges()),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterVertically),
    ) {
        if (content == null) Logo(72.dp)
        Text(title, color = Color.White, fontSize = if (tv) 30.sp else 24.sp, lineHeight = if (tv) 35.sp else 29.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        content?.invoke()
        message?.let { Text(it, color = Tw.slate300, fontSize = 18.sp, lineHeight = 25.sp, textAlign = TextAlign.Center) }
        FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            buttons.forEachIndexed { i, (label, press) ->
                PlayerPress(22.dp, if (i == 0) Modifier.focusRequester(first) else Modifier, press) { Pill(null, label, it) }
            }
        }
    }
}

/** Why a film stopped for good. [word] is "film" or "episode". */
@Composable
internal fun TroubleAsk(trouble: Trouble?, word: String, onClose: () -> Unit) {
    val device = if (isTv()) "TV" else "device"
    when (trouble) {
        null -> {}
        Trouble.FORMAT -> Ask("This $word can't play on this $device", "Its picture or sound is in a format this $device can't play. A 1080p copy with AAC sound will play.", solid = true, "Close" to onClose)
        Trouble.HUB -> Ask("The hub stopped answering", "Your place is kept. Try again in a moment.", solid = true, "Close" to onClose)
        Trouble.OTHER -> Ask("Couldn't play this $word", null, solid = true, "Close" to onClose)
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
