package com.chandrabindu.home.ui.sleek

import android.app.DatePickerDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Energy
import com.chandrabindu.home.data.EnergyReport
import com.chandrabindu.home.data.EnergyResponse
import com.chandrabindu.home.data.Quality
import com.chandrabindu.home.data.QualityEvent
import com.chandrabindu.home.data.SwitchCostReport
import com.chandrabindu.home.data.Wattage
import com.chandrabindu.home.data.HubOutage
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
 * One screen for usage over a range, as charts (SleekUsage.tsx): power used and its cost, power cuts,
 * wattage and voltage over time, units per day, the hub's own downtime, the billing cycle, and the
 * most-used switches (every switch's on/off time on request).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SleekUsage(api: SleekApi) {
    val sk = LocalSleek.current
    val context = LocalContext.current
    var range by rememberSaveable { mutableStateOf("1d") }
    var customFrom by rememberSaveable { mutableStateOf(LocalDate.now().minusDays(6).toEpochDay()) }
    var customTo by rememberSaveable { mutableStateOf(LocalDate.now().toEpochDay()) }
    // report null once loaded means no plug measures power.
    var energy by remember { mutableStateOf<EnergyResponse?>(null) }
    var allSwitches by rememberSaveable { mutableStateOf(false) }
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
        val report = energy?.report
        val r = report?.range
        val spanDays = Energy.spanDays(from, to)
        if (report != null && r != null) {
            Tiles(r, spanDays)
            r.power?.let { CutsCard(from, to, it.cuts) }
            r.series?.let { series ->
                UsageCard {
                    Heading("Wattage over time", Modifier.padding(bottom = 16.dp))
                    TimeChart(series.map { ChartPoint(it.at, it.w, it.w, it.maxW) }, "W", "Average power over time, with peaks", area = true)
                }
                UsageCard {
                    Heading("Voltage over time", Modifier.padding(bottom = 16.dp))
                    TimeChart(
                        series.map { ChartPoint(it.at, it.v, it.minV, it.maxV) }, "V", "Average voltage over time, with its range",
                        shade = energy?.quality.orEmpty().map { it.start to it.end },
                    )
                }
            }
            energy?.quality?.let { QualityCard(it) }
            if (spanDays >= 2) UsageCard {
                Heading("Units per day", Modifier.padding(bottom = 16.dp))
                DayBars(r.days, "Units used per day")
            }
            val note = buildString {
                append(
                    if (report.isMains) "Measured by the mains plug feeding the inverter: backed-up circuits plus battery charging, not loads wired straight to the board."
                    else "Measured by the first power-monitoring plug; choose the mains plug in Settings to track the house supply.",
                )
                report.recordingSince?.takeIf { it > from }?.let { append(" Recording started ${Energy.stamp(it)}, so earlier time shows nothing.") }
            }
            Text(note, fontSize = 12.sp, lineHeight = 17.sp, color = sk.muted, modifier = Modifier.padding(horizontal = 4.dp))
        }
        energy?.hubDown?.let { HubDowntimeCard(it) }
        if (report != null) {
            UsageCard {
                Heading("This billing cycle · ${Energy.dateLabel(report.cycle.start)} to ${Energy.dateLabel(report.cycle.end)}")
                FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(32.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Figure("Bill so far", Energy.rupees(report.cycle.bill.total), Energy.kwh(report.cycle.units), 24)
                    Figure("At this rate, full cycle", Energy.rupees(report.cycle.projectedBill.total), Energy.kwh(report.cycle.projectedUnits), 24)
                }
                Text("Rates from Settings › Electricity tariff.", fontSize = 12.sp, color = sk.muted, modifier = Modifier.padding(top = 8.dp))
            }
        }
        if (from > 0) SwitchCostCard(api, from, to)
        UsageCard {
            Heading("Most used switches", Modifier.padding(bottom = 12.dp))
            val top = Energy.topSwitches(rooms.orEmpty())
            if (top.isEmpty()) Text("No switch was on in this range, or history isn't recorded yet.", fontSize = 14.sp, color = sk.muted)
            else TopBars(top)
            if (!rooms.isNullOrEmpty()) {
                Row(Modifier.padding(top = 12.dp).pressable { allSwitches = !allSwitches }, verticalAlignment = Alignment.CenterVertically) {
                    SIcon(Lucide.ChevronDown, 15.dp, if (sk.dark) Tw.slate300 else Tw.slate600, Modifier.rotate(if (allSwitches) 180f else 0f))
                    Text(
                        if (allSwitches) " Hide switch details" else " Every switch, in detail",
                        fontSize = 14.sp, fontWeight = FontWeight.Medium, color = if (sk.dark) Tw.slate300 else Tw.slate600,
                    )
                }
            }
        }
        if (allSwitches) SwitchList(rooms)
    }
}

/** Used, Cost, On battery and Power cuts, two to a row. */
@Composable
private fun Tiles(r: EnergyReport.Range, spanDays: Double) {
    val hm = { sec: Long -> Energy.minutes((sec / 60.0).roundToInt()) }
    val tiles = buildList {
        add(Triple("Used", Energy.kwh(r.units), if (spanDays >= 2) "${Energy.kwh(r.units / spanDays)} a day" else null))
        add(Triple("Cost", Energy.rupees(r.bill.total), if (r.bill.free) "within free units" else "energy ${Energy.rupees(r.bill.energy)} · fixed ${Energy.rupees(r.bill.fixed)} · tax ${Energy.rupees(r.bill.tax)}"))
        r.power?.let { p ->
            add(Triple("On battery", hm(p.batterySec), "on grid ${hm(p.gridSec)}"))
            add(Triple("Power cuts", p.cuts.size.toString(), if (p.cuts.isEmpty()) "none" else "longest ${Energy.minutes(p.longestMin)}"))
        }
    }
    val sk = LocalSleek.current
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        for (pair in tiles.chunked(2)) {
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                for ((label, value, note) in pair) {
                    Box(Modifier.weight(1f).fillMaxHeight()) {
                        UsageCard(Modifier.fillMaxHeight()) {
                            Text(label, fontSize = 14.sp, color = sk.muted)
                            Text(value, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = sk.title, lineHeight = 26.sp)
                            if (note != null) Text(note, fontSize = 12.sp, lineHeight = 16.sp, color = sk.muted)
                        }
                    }
                }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

/** Columns of rows, the last one right-aligned: the web's tables for power cuts, hub downtime and voltage problems. */
@Composable
private fun TableRows(heads: List<String>, rows: List<List<Pair<String, Color?>>>) {
    val sk = LocalSleek.current
    val line = if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate400.copy(alpha = 0.15f)
    @Composable
    fun RowScope.cells(texts: List<Pair<String, Color?>>, size: Int, base: Color) {
        texts.forEachIndexed { i, (t, c) ->
            Text(
                t, fontSize = size.sp, color = c ?: base, textAlign = if (i == texts.lastIndex) TextAlign.End else TextAlign.Start,
                modifier = Modifier.weight(if (i == texts.lastIndex) 0.8f else 1f),
            )
        }
    }
    Column {
        Row(Modifier.padding(bottom = 4.dp)) { cells(heads.map { it to null }, 12, Tw.slate400) }
        for (r in rows) {
            Box(Modifier.fillMaxWidth().height(1.dp).background(line))
            Row(Modifier.padding(vertical = 6.dp)) { cells(r, 14, if (sk.dark) Tw.slate200 else Tw.slate700) }
        }
    }
}

@Composable
private fun CutsCard(from: Long, to: Long, cuts: List<EnergyReport.RangeCut>) {
    val sk = LocalSleek.current
    var all by rememberSaveable { mutableStateOf(false) }
    UsageCard {
        Row(Modifier.padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            SIcon(Lucide.BatteryCharging, 14.dp, Tw.slate400)
            Heading("  Power cuts")
        }
        PowerStrip(from, to, cuts)
        if (cuts.isEmpty()) {
            Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                SIcon(Lucide.Zap, 13.dp, Tw.emerald500)
                Text(" No power cuts recorded in this range.", fontSize = 14.sp, color = sk.muted)
            }
        } else {
            val amber = if (sk.dark) Tw.amber400 else Tw.amber600
            Box(Modifier.padding(top = 12.dp)) {
                TableRows(
                    listOf("Power went", "Came back", "On battery"),
                    (if (all) cuts else cuts.take(6)).map { c ->
                        listOf(Energy.stamp(c.start) to null, (c.end?.let(Energy::stamp) ?: "still out") to (if (c.end == null) amber else null), Energy.minutes(c.minutes) to null)
                    },
                )
            }
            if (cuts.size > 6) {
                Text(
                    if (all) "Show fewer" else "Show all ${cuts.size}", fontSize = 14.sp, fontWeight = FontWeight.Medium,
                    color = if (sk.dark) Tw.slate300 else Tw.slate600, modifier = Modifier.padding(top = 8.dp).pressable { all = !all },
                )
            }
        }
    }
}

/** The range's mains voltage problems, newest first (the hub sorts them). */
@Composable
private fun QualityCard(events: List<QualityEvent>) {
    val sk = LocalSleek.current
    UsageCard {
        Heading("Power quality", Modifier.padding(bottom = 12.dp))
        if (events.isEmpty()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SIcon(Lucide.Zap, 13.dp, Tw.emerald500)
                Text(" No voltage problems in this range.", fontSize = 14.sp, color = sk.muted)
            }
        } else {
            TableRows(
                listOf("Problem", "Started", "Lasted", "Worst"),
                events.map { e -> listOf(Quality.listLabel(e.type) to null, Energy.stamp(e.start) to null, Quality.lasted(e.end - e.start) to null, "${Math.round(e.extremeV)} V" to null) },
            )
        }
    }
}

/**
 * "By switch" (SleekSwitchCost.tsx): what each switch used and cost in the range, by room, and
 * what no smart switch accounts for. Hidden when the hub can't say.
 */
@Composable
private fun SwitchCostCard(api: SleekApi, from: Long, to: Long) {
    val sk = LocalSleek.current
    var report by remember { mutableStateOf<SwitchCostReport?>(null) }
    // Refetch only when the range moves by a minute, like the web.
    LaunchedEffect(from / 60_000, to / 60_000) {
        report = try {
            api.switchCost(from / 60_000 * 60_000, to / 60_000 * 60_000)
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            null
        }
    }
    val r = report ?: return
    val line = if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate400.copy(alpha = 0.15f)
    val body = if (sk.dark) Tw.slate100 else Tw.slate800
    UsageCard {
        Row(Modifier.padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            SIcon(Lucide.Zap, 14.dp, Tw.slate400)
            Heading("  By switch")
        }
        if (r.rooms.isEmpty()) {
            Text("No switch was on in this range, or history isn't recorded yet.", fontSize = 14.sp, color = sk.muted)
        } else {
            Text("Smart switches ${Energy.kwh(r.switchesKwh)} · ${Wattage.rupees(r.switchesCost)}", fontSize = 14.sp, color = sk.muted, modifier = Modifier.padding(bottom = 12.dp))
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                for (room in r.rooms) {
                    Column {
                        Row(Modifier.padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(room.name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = body, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                            Text("${Energy.kwh(room.kwh)} · ${Wattage.rupees(room.cost)}", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = body)
                        }
                        for (sw in room.switches) {
                            Box(Modifier.fillMaxWidth().height(1.dp).background(line))
                            Row(Modifier.padding(vertical = 6.dp), verticalAlignment = Alignment.Top) {
                                Column(Modifier.weight(1f).padding(end = 8.dp)) {
                                    Text("${sw.deviceName} · ${sw.name}", fontSize = 14.sp, color = body, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(Wattage.rowNote(sw), fontSize = 12.sp, color = sk.muted)
                                }
                                if (sw.watts == null) Text("–", fontSize = 14.sp, color = Tw.slate400)
                                else Column(horizontalAlignment = Alignment.End) {
                                    Text(Wattage.rupees(sw.cost), fontSize = 14.sp, color = body)
                                    Text(Energy.kwh(sw.kwh), fontSize = 12.sp, color = sk.muted)
                                }
                            }
                        }
                    }
                }
            }
        }
        r.other?.let { (kwh, cost) ->
            Box(Modifier.padding(top = 16.dp).fillMaxWidth().height(1.dp).background(if (sk.dark) Color.White.copy(alpha = 0.15f) else Tw.slate400.copy(alpha = 0.25f)))
            Row(Modifier.padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Other (not a smart switch)", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = body, modifier = Modifier.weight(1f))
                Text("${Energy.kwh(kwh)} · ${Wattage.rupees(cost)}", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = body)
            }
        }
        val note = buildString {
            append("Wattage is learned from the mains plug each time a switch changes, at ${Wattage.rupees(r.rate)} a unit (energy and tax).")
            if (r.anyLearning) append(" Learning means fewer than 5 clean readings so far, so the figure may still move.")
            if (r.anyFan) append(" A fan speed with no reading yet uses the fan's average wattage.")
            append(" Fan time counts from when fan speeds started being recorded.")
        }
        Text(note, fontSize = 12.sp, lineHeight = 16.sp, color = sk.muted, modifier = Modifier.padding(top = 12.dp))
    }
}

@Composable
private fun HubDowntimeCard(list: List<HubOutage>) {
    val sk = LocalSleek.current
    UsageCard {
        Heading("Hub downtime", Modifier.padding(bottom = 4.dp))
        Text(
            "When the hub computer itself was off (its power went or it shut down). Nothing was switched or recorded meanwhile.",
            fontSize = 12.sp, lineHeight = 16.sp, color = sk.muted, modifier = Modifier.padding(bottom = 8.dp),
        )
        if (list.isEmpty()) Text("The hub stayed on through this range.", fontSize = 14.sp, color = sk.muted)
        else TableRows(listOf("Went down", "Back on", "Off for"), list.map { listOf(Energy.stamp(it.down) to null, Energy.stamp(it.up) to null, Energy.minutes(it.minutes) to null) })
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
private fun UsageCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val sk = LocalSleek.current
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
            .background(if (sk.dark) Color.White.copy(alpha = 0.06f) else Color.White.copy(alpha = 0.55f)).padding(16.dp),
        content = content,
    )
}

@Composable
private fun Heading(text: String, modifier: Modifier = Modifier) {
    Text(text.uppercase(), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = Tw.slate400, modifier = modifier.tvStop())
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
