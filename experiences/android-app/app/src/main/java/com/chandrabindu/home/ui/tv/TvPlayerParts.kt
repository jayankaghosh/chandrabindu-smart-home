package com.chandrabindu.home.ui.tv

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
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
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
import com.chandrabindu.home.data.TvScan
import com.chandrabindu.home.ui.sleek.FocusRing
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.focusRing
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.conflate
import java.util.Date

// What the film player draws over the picture, the same as the Vega app's PlayerParts.tsx.
// It only shows what it is told: the keys and the film are TvVideo's.

/** The blue of the logo's circuit. */
internal val Accent = Color(0xFF4C94FF)
internal val Ink = Color(0xFF0B0B0F)
internal val PanelBg = Ink.copy(alpha = 0.94f)
internal val PicBg = Color(0xFF1E293B)
private const val DRAW_FRAMES = 12
private val ShotWidth = 208.dp

/** What a film is called: its name, or its series and which [episode]. */
internal data class FilmTitle(val name: String, val episode: Episode? = null, val description: String? = episode?.description)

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
        Column(Modifier.padding(horizontal = 120.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            DrawingLogo(150.dp)
            Text(
                title.name, color = Color.White, fontSize = 46.sp, lineHeight = 52.sp, fontWeight = FontWeight.ExtraBold, textAlign = TextAlign.Center,
                maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 10.dp, bottom = 6.dp),
            )
            title.episode?.let { Text("${it.long}: ${it.label}", color = Tw.slate300, fontSize = 20.sp, textAlign = TextAlign.Center) }
        }
    }
}

/** The picture where the marker is. One is asked for at a time, so the hub makes only as many as can be seen. */
@Composable
private fun ScanShot(repo: HomeRepository, path: String, ms: Long, modifier: Modifier) {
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

/** One of the buttons under the line; [right] ones sit at the far end. */
internal class BarButton(val id: String, val icon: ImageVector, val label: String, val right: Boolean = false, val onPress: () -> Unit)

@Composable
private fun Pill(icon: ImageVector?, label: String, on: Boolean, picked: Boolean = false) {
    val fg = if (on) Tw.slate900 else Color.White
    Row(
        Modifier.height(44.dp).clip(CircleShape).background(if (on) Color.White else if (picked) Accent.copy(alpha = 0.4f) else Color.White.copy(alpha = 0.12f)).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        icon?.let { SIcon(it, 20.dp, fg) }
        Text(label, color = fg, fontSize = 16.sp, fontWeight = FontWeight.Medium, maxLines = 1)
    }
}

/** What the player shows over the film. [row]: the button the remote starts on, null while it isn't there. */
internal class ControlsView(
    val posMs: Long,
    val durMs: Long,
    val readyMs: Long,
    val speed: Float,
    val mark: TvScan.View?,
    val note: String?,
    val row: String?,
    /** A side panel is open: only the title stays. */
    val panel: Boolean,
    /** Paused for a while: the pause screen. */
    val resting: Boolean,
    val next: String?,
    /** 1 liked, -1 disliked, 0 neither; null for someone's own video, which has no like. */
    val rating: Int? = null,
    val onRate: (Int) -> Unit = {},
)

/** [ControlsView.row] while the remote is on the pause screen's like and dislike. */
internal const val RATE = "rate"

@Composable
internal fun BoxScope.Controls(repo: HomeRepository, path: String, title: FilmTitle, v: ControlsView, buttons: List<BarButton>) {
    val mark = v.mark
    val at = mark?.markerMs ?: v.posMs
    val left = (v.durMs - at).coerceAtLeast(0)
    fun along(ms: Long) = if (v.durMs > 0) (ms.toFloat() / v.durMs).coerceIn(0f, 1f) else 0f

    if (v.resting) Box(Modifier.fillMaxSize().background(Color(0x99050509)))
    else Box(Modifier.align(Alignment.TopCenter).fillMaxWidth().height(150.dp).background(Brush.verticalGradient(listOf(Color(0xD9050509), Color.Transparent))))
    BottomScrim(Modifier.align(Alignment.BottomCenter))

    Row(Modifier.align(Alignment.TopCenter).fillMaxWidth().padding(horizontal = SafeX, vertical = SafeY), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
        Logo(42.dp)
        Column(Modifier.weight(1f)) {
            if (!v.resting) {
                Text(title.name, color = Color.White, fontSize = 22.sp, lineHeight = 26.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                title.episode?.let { Text("${it.code}  ·  ${it.label}", color = Tw.slate300, fontSize = 16.sp, lineHeight = 21.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
        }
        if (!v.panel) Clock(v.durMs, left, v.speed)
    }

    if (v.resting) {
        // With it all sits higher and smaller, so four lines on the film end above the bar.
        val about = title.description
        Column(Modifier.align(Alignment.TopStart).padding(start = SafeX, top = if (about != null) 92.dp else 140.dp).width(620.dp)) {
            Text("You're watching", color = Tw.slate300, fontSize = 22.sp)
            Text(
                title.name, color = Color.White, fontSize = if (about != null) 44.sp else 56.sp, lineHeight = if (about != null) 50.sp else 60.sp, fontWeight = FontWeight.ExtraBold, maxLines = 2, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 6.dp, bottom = 10.dp),
            )
            title.episode?.let { Text("${it.long}: ${it.label}", color = Color.White, fontSize = 22.sp, lineHeight = 30.sp, maxLines = if (about != null) 1 else 2, overflow = TextOverflow.Ellipsis) }
            about?.let { Text(it, color = Tw.slate200, fontSize = 18.sp, lineHeight = 24.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 10.dp)) }
            v.rating?.let { rating ->
                val on = v.row == RATE
                val start = rememberKeyFocus(on)
                Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    for (r in listOf(1, -1)) {
                        val picked = rating == r
                        val icon = if (r > 0) Lucide.ThumbsUp else Lucide.ThumbsDown
                        val label = if (r > 0) (if (picked) "Liked" else "Like") else if (picked) "Disliked" else "Dislike"
                        if (!on) Pill(icon, label, false, picked)
                        else PlayerPress(22.dp, if (r > 0) Modifier.focusRequester(start) else Modifier, { v.onRate(if (picked) 0 else r) }) { Pill(icon, label, it, picked) }
                    }
                    if (!on) Text("Press Up to choose", color = Tw.slate300, fontSize = 15.sp)
                }
            }
            Text(
                listOfNotNull(if (v.durMs > 0) "${minutes(left)} min left" else null, v.next?.let { "Next: $it" }).joinToString("  ·  "),
                color = Tw.slate300, fontSize = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 10.dp),
            )
        }
    }
    if (v.panel) return

    Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = SafeX, vertical = SafeY)) {
        Row(Modifier.padding(bottom = 12.dp)) {
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(Color.White, fontWeight = FontWeight.SemiBold)) { append(Resume.clock(at)) }
                    if (v.speed != 1f) append("  ·  ${speedText(v.speed)} speed")
                },
                color = Tw.slate300, fontSize = 17.sp, modifier = Modifier.weight(1f),
            )
            // The preview's stem would cross it near the end.
            if (v.durMs > 0 && !(mark != null && along(at) > 0.9f)) Text("-${Resume.clock(left)}", color = Tw.slate300, fontSize = 17.sp)
        }
        BoxWithConstraints(Modifier.fillMaxWidth().height(4.dp)) {
            Canvas(Modifier.fillMaxSize()) {
                fun bar(part: Float, color: Color) = drawRoundRect(color, size = Size(size.width * part, size.height), cornerRadius = CornerRadius(size.height / 2))
                bar(1f, Color.White.copy(alpha = 0.22f))
                bar(along(v.readyMs), Color.White.copy(alpha = 0.3f))
                bar(along(mark?.fromMs ?: v.posMs), Accent.copy(alpha = if (mark != null) 0.45f else 1f))
                val x = size.width * along(at)
                if (mark != null) drawRect(Accent, Offset(x - 2.dp.toPx(), (-27).dp.toPx()), Size(4.dp.toPx(), 18.dp.toPx()))
                val node = Offset(x, size.height / 2)
                drawCircle(Ink, 9.dp.toPx(), node)
                drawCircle(Accent, 7.dp.toPx(), node, style = Stroke(4.dp.toPx()))
            }
            if (mark != null) {
                val x = (maxWidth * along(at) - ShotWidth / 2).coerceIn(0.dp, maxWidth - ShotWidth)
                ScanShot(repo, path, at, Modifier.offset(x, (-30).dp).width(ShotWidth).wrapContentHeight(Alignment.Bottom, unbounded = true).height(120.dp))
            }
        }
        Row(Modifier.padding(top = 20.dp).fillMaxWidth().height(44.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            when {
                mark != null -> {
                    mark.gear?.let {
                        SIcon(if (mark.dir < 0) Lucide.Rewind else Lucide.FastForward, 22.dp, Color.White)
                        Text("${it}x", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    }
                    Text("Select to play from here, Back to return", color = Tw.slate300, fontSize = 16.sp)
                }
                v.note != null -> Text(v.note, color = Tw.slate300, fontSize = 16.sp)
                else -> {
                    val row = v.row.takeIf { it != RATE }
                    val start = rememberKeyFocus(row != null)
                    buttons.forEachIndexed { i, b ->
                        if (b.right && buttons.getOrNull(i - 1)?.right != true) Spacer(Modifier.weight(1f))
                        if (row == null) Pill(b.icon, b.label, false)
                        else PlayerPress(22.dp, if (b.id == row) Modifier.focusRequester(start) else Modifier, b.onPress) { Pill(b.icon, b.label, it) }
                    }
                }
            }
        }
    }
}

internal fun minutes(ms: Long) = (ms + 59_999) / 60_000
internal fun speedText(v: Float) = "${if (v % 1 == 0f) "${v.toInt()}" else "$v"}x"

@Composable
private fun BottomScrim(modifier: Modifier) =
    Box(modifier.fillMaxWidth().height(270.dp).background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xEB050509)))))

/** The time of day, which goes on while the film is paused, and when the film ends. */
@Composable
private fun Clock(durMs: Long, leftMs: Long, speed: Float) {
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
        Modifier.align(Alignment.Center).offset(x = 270.dp * p.side).size(132.dp).clip(CircleShape).background(Color(0x9E050509)),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        SIcon(p.icon, if (p.text != null) 38.dp else 54.dp, Color.White)
        p.text?.let { Text(it, color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold) }
    }
}

@Composable
internal fun BoxScope.NextCard(repo: HomeRepository, entry: DriveEntry, title: FilmTitle, left: Int) {
    BottomScrim(Modifier.align(Alignment.BottomCenter))
    val shape = RoundedCornerShape(20.dp)
    Row(
        Modifier.align(Alignment.BottomEnd).padding(horizontal = SafeX, vertical = SafeY).width(430.dp).clip(shape).background(PanelBg).border(3.dp, FocusRing, shape).padding(17.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Box(Modifier.size(150.dp, 84.dp).clip(RoundedCornerShape(10.dp)).background(PicBg)) { Thumb(repo, entry.path, Modifier.fillMaxSize()) }
        Column {
            Text("${if (title.episode != null) "Next episode" else "Up next"} in $left", color = Tw.slate300, fontSize = 15.sp)
            Text(
                title.episode?.label ?: title.name, color = Color.White, fontSize = 21.sp, lineHeight = 25.sp, fontWeight = FontWeight.Bold,
                maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp, bottom = 4.dp),
            )
            Text("Select to play now, Back to stay", color = Tw.slate300, fontSize = 15.sp)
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
        Modifier.align(Alignment.BottomStart).padding(horizontal = SafeX, vertical = SafeY).width(420.dp).clip(RoundedCornerShape(24.dp))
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
        PlayerPress(22.dp, Modifier.fillMaxWidth().focusRequester(first), onResume) { Pill(Lucide.Play, "Resume from ${Resume.clock(posMs)}", it) }
        PlayerPress(22.dp, Modifier.fillMaxWidth(), onAgain) { Pill(Lucide.RotateCcw, "Start over", it) }
    }
}

/** A question or a message; the first button has the focus. [solid] when there is no film to see behind it. */
@Composable
internal fun Ask(title: String, message: String?, solid: Boolean, vararg buttons: Pair<String, () -> Unit>, /** In place of the logo, under the title. */ content: (@Composable () -> Unit)? = null) {
    val first = rememberKeyFocus()
    Column(
        Modifier.fillMaxSize().background(if (solid) Ink else Color(0xC7050509)).padding(horizontal = 200.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp, Alignment.CenterVertically),
    ) {
        if (content == null) Logo(72.dp)
        Text(title, color = Color.White, fontSize = 30.sp, lineHeight = 35.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        content?.invoke()
        message?.let { Text(it, color = Tw.slate300, fontSize = 18.sp, lineHeight = 25.sp, textAlign = TextAlign.Center) }
        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            buttons.forEachIndexed { i, (label, press) ->
                PlayerPress(22.dp, if (i == 0) Modifier.focusRequester(first) else Modifier, press) { Pill(null, label, it) }
            }
        }
    }
}
