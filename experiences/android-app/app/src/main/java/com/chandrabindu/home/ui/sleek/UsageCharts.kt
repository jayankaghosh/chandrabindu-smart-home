package com.chandrabindu.home.ui.sleek

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Energy
import com.chandrabindu.home.data.EnergyReport
import kotlinx.coroutines.delay
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

// The Usage screen's charts (components/sleek/UsageCharts.tsx), drawn on a Canvas: one series
// each so no legend, a recessive grid, and a touch-and-drag readout.

private val PlotHeight = 140.dp

/** "9:40 PM" within two days, else "18 Dec". */
private fun axisTime(t: Long, span: Long): String =
    SimpleDateFormat(if (span > 2 * Energy.DAY) "d MMM" else "h:mm a", Locale.getDefault()).format(Date(t))

@Composable
private fun Foot(left: String, right: String) {
    Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
        Text(left, fontSize = 11.sp, color = Tw.slate400, modifier = Modifier.weight(1f))
        Text(right, fontSize = 11.sp, color = Tw.slate400)
    }
}

@Composable
private fun NotEnough() {
    Text(
        "Not enough readings in this range yet.", fontSize = 14.sp, color = LocalSleek.current.muted,
        textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
    )
}

/** The readout bubble, kept inside the chart and nudged to the side near the edges, like the web's Tip. */
@Composable
private fun Readout(frac: Float, text: String) {
    val sk = LocalSleek.current
    Text(
        text, fontSize = 12.sp, color = if (sk.dark) Tw.slate900 else Color.White, maxLines = 1, overflow = TextOverflow.Ellipsis,
        modifier = Modifier
            .layout { m, c ->
                val p = m.measure(c.copy(minWidth = 0))
                layout(c.maxWidth, p.height) {
                    val anchor = if (frac > 0.7f) 1f else if (frac < 0.3f) 0f else 0.5f
                    p.place((frac * c.maxWidth - anchor * p.width).roundToInt().coerceIn(0, maxOf(c.maxWidth - p.width, 0)), 0)
                }
            }
            .clip(RoundedCornerShape(8.dp))
            .background((if (sk.dark) Color.White else Tw.slate900).copy(alpha = 0.9f))
            .padding(horizontal = 8.dp, vertical = 4.dp),
    )
}

/** Index of the point under the finger while it is down, and for 3 s after it lifts. */
@Composable
private fun rememberScrub(n: Int): Pair<Int?, Modifier> {
    var i by remember { mutableStateOf<Int?>(null) }
    var down by remember { mutableStateOf(false) }
    LaunchedEffect(down, i) {
        if (!down && i != null) {
            delay(3_000)
            i = null
        }
    }
    fun at(x: Float, width: Int) = if (n <= 1) 0 else ((x / width) * (n - 1)).roundToInt().coerceIn(0, n - 1)
    // Horizontal drags and taps only, so a vertical swipe over a chart still scrolls the page.
    val mod = Modifier
        .pointerInput(n) { detectTapGestures { i = at(it.x, size.width) } }
        .pointerInput(n) {
            detectHorizontalDragGestures(
                onDragStart = { down = true; i = at(it.x, size.width) },
                onDragEnd = { down = false },
                onDragCancel = { down = false },
            ) { c, _ -> i = at(c.position.x, size.width) }
        }
    return i to mod
}

/** Draws the y grid lines (bottom, middle, top) with their labels at the right. */
private fun androidx.compose.ui.graphics.drawscope.DrawScope.grid(lo: Double, hi: Double, unit: String, line: Color, label: Color, textPx: Float) {
    val paint = android.graphics.Paint().apply {
        isAntiAlias = true; color = label.toArgb(); textSize = textPx; textAlign = android.graphics.Paint.Align.RIGHT
    }
    for (f in listOf(1.0, 0.5, 0.0)) {
        val y = ((1 - f) * size.height).toFloat()
        drawLine(line, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.dp.toPx())
        drawContext.canvas.nativeCanvas.drawText("${Energy.number(lo + (hi - lo) * f)} $unit", size.width, y - 2.dp.toPx(), paint)
    }
}

data class ChartPoint(val at: Long, val value: Double?, val low: Double?, val high: Double?)

/**
 * A line over time with a low-high band. `area` fills under the line from zero (watts);
 * otherwise the axis zooms to the data (volts). A point without a value breaks the line.
 */
@Composable
fun TimeChart(points: List<ChartPoint>, unit: String, label: String, area: Boolean = false, shade: List<Pair<Long, Long>> = emptyList()) {
    val sk = LocalSleek.current
    val values = points.mapNotNull { it.value }
    if (points.size < 2 || values.isEmpty()) return NotEnough()
    val (lo, hi) = if (area) 0.0 to Energy.niceMax(points.mapNotNull { it.high ?: it.value }.max())
    else Energy.voltAxis(points.flatMap { listOf(it.value, it.low, it.high) })!!
    val lineC = if (sk.dark) Color.White else if (area) Tw.amber500 else Tw.sky500
    val bandC = if (sk.dark) Color.White.copy(alpha = if (area) 0.1f else 0.15f) else if (area) Tw.amber400.copy(alpha = 0.15f) else Tw.sky400.copy(alpha = 0.2f)
    val fillC = if (sk.dark) Color.White.copy(alpha = 0.2f) else Tw.amber400.copy(alpha = 0.3f)
    val gridC = if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate400.copy(alpha = 0.15f)
    val shadeC = if (sk.dark) Tw.amber300.copy(alpha = 0.15f) else Tw.amber400.copy(alpha = 0.2f)
    val (sel, scrub) = rememberScrub(points.size)
    val span = points.last().at - points.first().at

    Column {
        Box(Modifier.fillMaxWidth().height(PlotHeight)) {
            Canvas(Modifier.fillMaxSize().then(scrub).semantics { contentDescription = label }) {
                val n = points.size
                fun x(k: Int) = k.toFloat() / (n - 1) * size.width
                fun y(v: Double) = ((1 - (v - lo) / (hi - lo)) * size.height).toFloat()
                grid(lo, hi, unit, gridC, Tw.slate400, 10.sp.toPx())
                // Spans of time to mark (voltage problems), placed by time, at least 2px wide.
                val t0 = points.first().at
                val tSpan = (points.last().at - t0).coerceAtLeast(1)
                for ((a, b) in shade) {
                    val xa = ((a - t0).toFloat() / tSpan).coerceIn(0f, 1f) * size.width
                    val xb = ((b - t0).toFloat() / tSpan).coerceIn(0f, 1f) * size.width
                    drawRect(shadeC, Offset(xa, 0f), androidx.compose.ui.geometry.Size(maxOf(xb - xa, 2.dp.toPx()), size.height))
                }
                // Unbroken runs of points with a value.
                val runs = mutableListOf<List<Int>>()
                var cur = mutableListOf<Int>()
                points.forEachIndexed { k, p -> if (p.value == null) { if (cur.isNotEmpty()) runs += cur; cur = mutableListOf() } else cur += k }
                if (cur.isNotEmpty()) runs += cur
                for (run in runs) {
                    val withBand = run.filter { points[it].low != null && points[it].high != null }
                    if (withBand.size == run.size && run.size > 1) {
                        drawPath(Path().apply {
                            run.forEachIndexed { j, k -> if (j == 0) moveTo(x(k), y(points[k].high!!)) else lineTo(x(k), y(points[k].high!!)) }
                            run.reversed().forEach { k -> lineTo(x(k), y(points[k].low!!)) }
                            close()
                        }, bandC)
                    }
                    val line = Path().apply { run.forEachIndexed { j, k -> if (j == 0) moveTo(x(k), y(points[k].value!!)) else lineTo(x(k), y(points[k].value!!)) } }
                    if (area && run.size > 1) {
                        drawPath(Path().apply {
                            addPath(line)
                            lineTo(x(run.last()), size.height)
                            lineTo(x(run.first()), size.height)
                            close()
                        }, fillC)
                    }
                    if (run.size == 1) drawCircle(lineC, 2.dp.toPx(), Offset(x(run[0]), y(points[run[0]].value!!)))
                    else drawPath(line, lineC, style = Stroke(2.dp.toPx(), join = StrokeJoin.Round))
                }
                sel?.let { k -> drawLine(Tw.slate400.copy(alpha = 0.6f), Offset(x(k), 0f), Offset(x(k), size.height), 1.dp.toPx()) }
            }
            sel?.let { k ->
                val p = points[k]
                val v = p.value?.let { "${Energy.number(it)} $unit" } ?: "no reading"
                val extra = if (p.low != null && p.high != null) {
                    if (area) " (peak ${Energy.number(p.high)} $unit)" else " (range ${Energy.number(p.low)}–${Energy.number(p.high)} $unit)"
                } else ""
                Readout(k.toFloat() / (points.size - 1), "${Energy.stamp(p.at)} · $v$extra")
            }
        }
        Foot(axisTime(points.first().at, span), axisTime(points.last().at, span))
    }
}

/** Bars, one per day, with a readout on touch. */
@Composable
fun DayBars(days: List<EnergyReport.Day>, label: String) {
    val sk = LocalSleek.current
    if (days.isEmpty()) return NotEnough()
    val top = Energy.niceMax(maxOf(days.maxOf { it.kwh }, 0.01))
    val gridC = if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate400.copy(alpha = 0.15f)
    val (sel, scrub) = rememberScrub(days.size)
    Column {
        Box(Modifier.fillMaxWidth().height(PlotHeight)) {
            Canvas(Modifier.fillMaxSize().then(scrub).semantics { contentDescription = label }) {
                val gap = 2.dp.toPx()
                val w = (size.width - gap * (days.size - 1)) / days.size
                days.forEachIndexed { k, d ->
                    val h = maxOf((d.kwh / top).toFloat(), 0.015f) * size.height
                    val c = when {
                        d.kwh <= 0 -> if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate300.copy(alpha = 0.4f)
                        k == sel -> if (sk.dark) Color.White else Tw.amber600
                        else -> if (sk.dark) Color.White.copy(alpha = 0.7f) else Tw.amber400
                    }
                    drawRoundRect(c, Offset(k * (w + gap), size.height - h), Size(w, h), CornerRadius(3.dp.toPx()))
                }
                grid(0.0, top, "kWh", gridC, Tw.slate400, 10.sp.toPx()) // over the bars, so a tall bar can't hide a label
            }
            sel?.let { k -> Readout((k + 0.5f) / days.size, "${Energy.dateLabel(days[k].date)} · ${Energy.number(days[k].kwh, 2)} kWh") }
        }
        Foot(Energy.dateLabel(days.first().date), Energy.dateLabel(days.last().date))
    }
}

/** A strip across the range: green on grid, each power cut amber. */
@Composable
fun PowerStrip(from: Long, to: Long, cuts: List<EnergyReport.RangeCut>) {
    val sk = LocalSleek.current
    val grid = if (sk.dark) Tw.emerald400.copy(alpha = 0.6f) else Tw.emerald500.copy(alpha = 0.7f)
    val out = if (sk.dark) Tw.amber400 else Tw.amber500
    val spans = Energy.stripSpans(from, to, cuts)
    Column {
        Canvas(
            Modifier.fillMaxWidth().height(24.dp).clip(RoundedCornerShape(8.dp))
                .semantics { contentDescription = "On grid, with power cuts marked" },
        ) {
            drawRect(grid)
            for ((a, b) in spans) {
                val w = maxOf((b - a) * size.width, 3.dp.toPx())
                drawRect(out, Offset(minOf(a * size.width, size.width - w), 0f), Size(w, size.height))
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(axisTime(from, to - from), fontSize = 11.sp, color = Tw.slate400, modifier = Modifier.weight(1f))
            for ((c, t) in listOf(Tw.emerald500 to "On grid", Tw.amber500 to "On battery")) {
                Box(Modifier.size(8.dp).clip(RoundedCornerShape(2.dp)).background(c))
                Text(" $t", fontSize = 11.sp, color = Tw.slate400)
                Spacer(Modifier.width(10.dp))
            }
            Text(axisTime(to, to - from), fontSize = 11.sp, color = Tw.slate400, textAlign = TextAlign.End, modifier = Modifier.weight(1f))
        }
    }
}

/** Horizontal bars: the most-used switches by time on. */
@Composable
fun TopBars(rows: List<Energy.TopSwitch>) {
    val sk = LocalSleek.current
    val max = maxOf(rows.maxOfOrNull { it.onMs } ?: 1L, 1L)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (r in rows) {
            Column {
                Row(Modifier.fillMaxWidth().padding(bottom = 2.dp)) {
                    Text(r.label, fontSize = 14.sp, color = if (sk.dark) Tw.slate200 else Tw.slate700, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    Text("  ${fmtDur(r.onMs)} on · ${r.toggles}×", fontSize = 14.sp, color = sk.muted)
                }
                Box(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(50)).background(if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate300.copy(alpha = 0.3f))) {
                    Box(
                        Modifier.fillMaxHeight().fillMaxWidth(maxOf(r.onMs.toFloat() / max, 0.01f)).clip(RoundedCornerShape(50))
                            .background(if (sk.dark) Color.White.copy(alpha = 0.8f) else Tw.emerald500),
                    )
                }
            }
        }
    }
}
