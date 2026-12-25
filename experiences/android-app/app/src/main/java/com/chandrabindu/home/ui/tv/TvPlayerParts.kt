package com.chandrabindu.home.ui.tv

import android.view.View
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.TvScan
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.icon
import com.chandrabindu.home.ui.theatre.Accent
import com.chandrabindu.home.ui.theatre.BottomScrim
import com.chandrabindu.home.ui.theatre.Clock
import com.chandrabindu.home.ui.theatre.FilmTitle
import com.chandrabindu.home.ui.theatre.Ink
import com.chandrabindu.home.ui.theatre.Logo
import com.chandrabindu.home.ui.theatre.Pill
import com.chandrabindu.home.ui.theatre.PlayerPress
import com.chandrabindu.home.ui.theatre.ScanShot
import com.chandrabindu.home.ui.theatre.minutes
import com.chandrabindu.home.ui.theatre.rememberKeyFocus
import com.chandrabindu.home.ui.theatre.speedText

// The TV player's controls, the same as the Vega app's PlayerParts.tsx.
// It only shows what it is told: the keys and the film are TvVideo's.

private val ShotWidth = 208.dp

/** One of the buttons under the line; [right] ones sit at the far end. */
internal class BarButton(val id: String, val icon: ImageVector, val label: String, val right: Boolean = false, val onPress: () -> Unit)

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
