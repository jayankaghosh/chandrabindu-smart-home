package com.chandrabindu.home.ui.sleek

import android.app.DatePickerDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Energy
import com.chandrabindu.home.data.EnergyReport
import com.chandrabindu.home.data.SleekApi
import com.chandrabindu.home.data.UsageRoom
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import java.time.LocalDate
import kotlin.math.roundToInt

fun fmtDur(ms: Long): String {
    val s = Math.round(ms / 1000.0)
    val h = s / 3600
    val m = (s % 3600) / 60
    return when {
        h > 0 -> "${h}h ${m}m"
        m > 0 -> "${m}m"
        else -> "${s}s"
    }
}

/**
 * One screen for usage over a range (SleekUsage.tsx): power used through the mains plug and what
 * it cost, power cuts, the billing cycle, and on/off time per switch.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SleekUsage(api: SleekApi) {
    val sk = LocalSleek.current
    val context = LocalContext.current
    var range by rememberSaveable { mutableStateOf("1d") }
    var customFrom by rememberSaveable { mutableStateOf(LocalDate.now().minusDays(6).toEpochDay()) }
    var customTo by rememberSaveable { mutableStateOf(LocalDate.now().toEpochDay()) }
    // Null once loaded means no plug measures power.
    var energy by remember { mutableStateOf<EnergyReport?>(null) }
    var loaded by remember { mutableStateOf(false) }
    var rooms by remember { mutableStateOf<List<UsageRoom>?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    var span by remember { mutableStateOf(0L to 0L) }

    LaunchedEffect(range, customFrom, customTo) {
        loading = true
        while (true) {
            val (f, t) = Energy.span(range, LocalDate.ofEpochDay(customFrom), LocalDate.ofEpochDay(customTo))
            try {
                coroutineScope {
                    val e = async { api.energy(f, t) }
                    val u = async { api.usage(f, t) }
                    energy = e.await()
                    rooms = u.await()
                    loaded = true
                }
                span = f to t
                error = null
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                error = "Couldn't load usage."
            }
            loading = false
            delay(60_000)
        }
    }

    fun pick(day: Long, set: (Long) -> Unit) {
        val d = LocalDate.ofEpochDay(day)
        DatePickerDialog(context, { _, y, mo, dd -> set(LocalDate.of(y, mo + 1, dd).toEpochDay()) }, d.year, d.monthValue - 1, d.dayOfMonth).apply {
            datePicker.maxDate = System.currentTimeMillis()
        }.show()
    }

    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (r in Energy.ranges) RangeChip(r.label, range == r.key) { range = r.key }
            RangeChip("Custom", range == "custom") { range = "custom" }
        }
        if (range == "custom") {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Bottom) {
                for ((label, day, set) in listOf(
                    Triple("From", customFrom) { v: Long -> customFrom = v },
                    Triple("To", customTo) { v: Long -> customTo = v },
                )) {
                    Column(Modifier.weight(1f)) {
                        Text(label, fontSize = 12.sp, color = sk.muted, modifier = Modifier.padding(bottom = 4.dp))
                        BtnGhost(Modifier.fillMaxWidth(), onClick = { pick(day, set) }) { BtnText(Energy.dateLabel(LocalDate.ofEpochDay(day).toString()) + " " + LocalDate.ofEpochDay(day).year) }
                    }
                }
            }
        }
        error?.let { Text(it, color = Tw.red500, fontSize = 14.sp) }
        if (loading && !loaded) {
            Loading()
            return@Column
        }
        val (from, to) = span
        val report = energy
        val spanDays = Energy.spanDays(from, to)
        report?.range?.let { r -> PowerUsedCard(report, r, from, spanDays) }
        if (report != null) {
            CutsCard(report.cuts.filter { it.start in from until to })
            UsageCard {
                Heading("This billing cycle · ${Energy.dateLabel(report.cycle.start)} to ${Energy.dateLabel(report.cycle.end)}")
                FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(32.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Figure("Bill so far", Energy.rupees(report.cycle.bill.total), Energy.kwh(report.cycle.units), 24)
                    Figure("At this rate, full cycle", Energy.rupees(report.cycle.projectedBill.total), Energy.kwh(report.cycle.projectedUnits), 24)
                }
                Text("Rates from Settings › Electricity tariff.", fontSize = 12.sp, color = sk.muted, modifier = Modifier.padding(top = 8.dp))
            }
        }
        Column {
            Heading("Switches, on and off time", Modifier.padding(start = 4.dp, bottom = 8.dp))
            SwitchList(rooms)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PowerUsedCard(report: EnergyReport, r: EnergyReport.Range, from: Long, spanDays: Double) {
    val sk = LocalSleek.current
    UsageCard {
        Heading("Power used")
        FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(32.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Figure("Used", Energy.kwh(r.units), null, 30)
            Figure("Cost", Energy.rupees(r.bill.total), null, 30)
            if (spanDays >= 2) Figure("Per day", Energy.kwh(r.units / spanDays), null, 30)
        }
        val counted = if (spanDays < 1) "${(spanDays * 24).roundToInt()} hours" else "${spanDays.roundToInt()} of 30 days"
        val note = buildString {
            append(
                if (r.bill.free) "Within the free units for this many days."
                else "Energy ${Energy.rupees(r.bill.energy)} · fixed ${Energy.rupees(r.bill.fixed)} · tax ${Energy.rupees(r.bill.tax)}, with the monthly fixed charge counted for $counted.",
            )
            report.recordingSince?.takeIf { it > from }?.let { append(" Recording started ${Energy.stamp(it)}, so earlier time shows nothing.") }
            append(
                if (report.isMains) " Measured by the mains plug feeding the inverter: backed-up circuits plus battery charging, not loads wired straight to the board."
                else " Measured by the first power-monitoring plug; choose the mains plug in Settings to track the house supply.",
            )
        }
        Text(note, fontSize = 12.sp, lineHeight = 17.sp, color = sk.muted, modifier = Modifier.padding(top = 8.dp))
        if (spanDays >= 2 && r.days.isNotEmpty()) {
            val max = maxOf(r.days.maxOf { it.kwh }, 0.01)
            Row(Modifier.fillMaxWidth().padding(top = 16.dp).height(112.dp), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.Bottom) {
                for (d in r.days) {
                    Box(Modifier.weight(1f).fillMaxHeight(), contentAlignment = Alignment.BottomCenter) {
                        Box(
                            Modifier.fillMaxWidth().fillMaxHeight(maxOf(d.kwh / max, 0.02).toFloat())
                                .clip(RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp))
                                .background(
                                    when {
                                        d.kwh <= 0 -> SolidColor(if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate300.copy(alpha = 0.4f))
                                        sk.dark -> Brush.verticalGradient(listOf(Color.White, Color.White.copy(alpha = 0.7f)))
                                        else -> Brush.verticalGradient(listOf(Tw.amber300, Tw.amber500))
                                    },
                                ),
                        )
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                Text(Energy.dateLabel(r.days.first().date), fontSize = 11.sp, color = Tw.slate400, modifier = Modifier.weight(1f))
                Text(Energy.dateLabel(r.days.last().date), fontSize = 11.sp, color = Tw.slate400)
            }
        }
    }
}

@Composable
private fun CutsCard(cuts: List<EnergyReport.Cut>) {
    val sk = LocalSleek.current
    UsageCard {
        Row(Modifier.padding(bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            SIcon(Lucide.BatteryCharging, 14.dp, Tw.slate400)
            Heading("  Power cuts")
        }
        if (cuts.isEmpty()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SIcon(Lucide.Zap, 13.dp, Tw.emerald500)
                Text(" None recorded in this range.", fontSize = 14.sp, color = sk.muted)
            }
        } else {
            Text(
                "${cuts.size} ${if (cuts.size == 1) "cut" else "cuts"}, ${Energy.minutes(cuts.sumOf { it.minutes })} on the inverter in total.",
                fontSize = 14.sp, color = sk.text, modifier = Modifier.padding(bottom = 8.dp),
            )
            for (c in cuts.take(8)) {
                Row(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
                    Text(Energy.stamp(c.start), fontSize = 14.sp, color = sk.muted, modifier = Modifier.weight(1f))
                    Text(Energy.minutes(c.minutes), fontSize = 14.sp, color = sk.muted)
                }
            }
        }
    }
}

@Composable
private fun SwitchList(rooms: List<UsageRoom>?) {
    val sk = LocalSleek.current
    if (rooms.isNullOrEmpty()) {
        Text(
            "No switch activity for this range yet. History records going forward once the gateway is running.",
            fontSize = 14.sp, color = sk.muted, textAlign = TextAlign.Center, lineHeight = 20.sp,
            modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp),
        )
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(20.dp)) {
        for (room in rooms) {
            Column {
                Text(
                    room.name.uppercase(), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp,
                    color = sk.faint, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp),
                )
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (d in room.devices) for (c in d.controls) {
                        Row(
                            Modifier.fillMaxWidth()
                                .glass(sk, Rounded2xl, if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.5f))
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Row {
                                    Text(
                                        "${d.name} · ${c.name}", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = sk.title,
                                        maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
                                    )
                                    if (c.protected) Text(" [P]", fontSize = 12.sp, color = Tw.amber500)
                                }
                                Text(
                                    if (c.hasData) "${c.toggles} toggle${if (c.toggles == 1) "" else "s"}" else "no activity recorded",
                                    fontSize = 12.sp, color = sk.muted,
                                )
                            }
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    val g = if (sk.dark) Tw.emerald400 else Tw.emerald600
                                    SIcon(Lucide.Power, 13.dp, g)
                                    Text(fmtDur(c.onMs), fontSize = 14.sp, fontWeight = FontWeight.Medium, color = g)
                                }
                                Text("off ${fmtDur(c.offMs)}", fontSize = 14.sp, color = sk.faint)
                            }
                        }
                    }
                }
            }
        }
    }
}

/** `rounded-[22px] bg-white/55 p-4`: one Usage card. */
@Composable
private fun UsageCard(content: @Composable ColumnScope.() -> Unit) {
    val sk = LocalSleek.current
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
            .background(if (sk.dark) Color.White.copy(alpha = 0.06f) else Color.White.copy(alpha = 0.55f)).padding(16.dp),
        content = content,
    )
}

@Composable
private fun Heading(text: String, modifier: Modifier = Modifier) {
    Text(text.uppercase(), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = Tw.slate400, modifier = modifier)
}

@Composable
private fun Figure(label: String, value: String, sub: String?, size: Int) {
    val sk = LocalSleek.current
    Column {
        Text(label, fontSize = 14.sp, color = sk.muted)
        Text(value, fontSize = size.sp, fontWeight = FontWeight.SemiBold, color = sk.title, lineHeight = (size + 6).sp)
        if (sub != null) Text(sub, fontSize = 14.sp, color = sk.muted)
    }
}

@Composable
private fun RangeChip(label: String, active: Boolean, onClick: () -> Unit) {
    val sk = LocalSleek.current
    Text(
        label, fontSize = 14.sp, fontWeight = FontWeight.Medium,
        color = when {
            active -> if (sk.dark) Tw.slate900 else Color.White
            sk.dark -> Tw.slate300
            else -> Tw.slate600
        },
        modifier = Modifier.pressable(onClick = onClick)
            .then(
                if (active) Modifier.clip(CircleShape).background(if (sk.dark) Color.White else Tw.slate900)
                else Modifier.glass(sk, CircleShape, if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.5f))
            )
            .padding(horizontal = 14.dp, vertical = 6.dp),
    )
}
