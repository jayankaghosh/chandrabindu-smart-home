package com.chandrabindu.home.data

import org.json.JSONArray
import org.json.JSONObject
import java.math.RoundingMode
import java.math.BigDecimal
import java.text.SimpleDateFormat
import java.time.LocalDate
import java.time.ZoneId
import java.util.Date
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.pow

// GET /api/energy and /api/energy/tariff (lib/energyMath.ts, components/sleek/SleekUsage.tsx,
// components/TariffSettings.tsx).

data class Bill(val energy: Double, val fixed: Double, val tax: Double, val total: Double, val free: Boolean)

data class EnergyReport(
    val isMains: Boolean,
    val recordingSince: Long?,
    val cycle: Cycle,
    val cuts: List<Cut>,
    val range: Range?,
) {
    data class Cycle(val start: String, val end: String, val units: Double, val projectedUnits: Double, val bill: Bill, val projectedBill: Bill)
    data class Cut(val start: Long, val minutes: Int)
    data class Day(val date: String, val kwh: Double)
    /** series and power are null from hubs older than the charts. */
    data class Range(
        val from: Long, val to: Long, val days: List<Day>, val units: Double, val bill: Bill,
        val series: List<Sample>? = null, val power: PowerSummary? = null,
    )

    /** One point of wattage and voltage over time; volts are null where nothing was read. */
    data class Sample(val at: Long, val w: Double, val maxW: Double, val v: Double?, val minV: Double?, val maxV: Double?)

    /** A cut inside the range; end null = still out. */
    data class RangeCut(val start: Long, val end: Long?, val minutes: Int)
    data class PowerSummary(val gridSec: Long, val batterySec: Long, val cuts: List<RangeCut>, val longestMin: Int)

    companion object {
        private fun bill(o: JSONObject?) = Bill(
            o?.optDouble("energy", 0.0) ?: 0.0, o?.optDouble("fixed", 0.0) ?: 0.0, o?.optDouble("tax", 0.0) ?: 0.0,
            o?.optDouble("total", 0.0) ?: 0.0, o?.optBoolean("free", false) ?: false,
        )

        private fun JSONObject.num(k: String): Double? = if (isNull(k)) null else optDouble(k).takeIf { it.isFinite() }

        private inline fun <T> JSONArray?.each(f: (JSONObject) -> T): List<T> =
            if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it)?.let(f) }

        /** `{report}` from /api/energy; null when no plug measures power. */
        fun parse(o: JSONObject): EnergyReport? {
            val r = o.optJSONObject("report") ?: return null
            val c = r.optJSONObject("cycle") ?: JSONObject()
            return EnergyReport(
                isMains = r.optBoolean("isMains", false),
                recordingSince = if (r.isNull("recordingSince")) null else r.optLong("recordingSince"),
                cycle = Cycle(
                    c.optString("start"), c.optString("end"), c.optDouble("units", 0.0), c.optDouble("projectedUnits", 0.0),
                    bill(c.optJSONObject("bill")), bill(c.optJSONObject("projectedBill")),
                ),
                cuts = r.optJSONArray("cuts").each { Cut(it.optLong("start"), it.optInt("minutes")) },
                range = r.optJSONObject("range")?.let { g ->
                    Range(
                        g.optLong("from"), g.optLong("to"),
                        g.optJSONArray("days").each { Day(it.optString("date"), it.optDouble("kwh", 0.0)) },
                        g.optDouble("units", 0.0), bill(g.optJSONObject("bill")),
                        series = g.optJSONArray("series")?.each {
                            Sample(it.optLong("at"), it.optDouble("w", 0.0), it.optDouble("maxW", 0.0), it.num("v"), it.num("minV"), it.num("maxV"))
                        },
                        power = g.optJSONObject("power")?.let { p ->
                            PowerSummary(
                                p.optLong("gridSec"), p.optLong("batterySec"),
                                p.optJSONArray("cuts").each { RangeCut(it.optLong("start"), if (it.isNull("end")) null else it.optLong("end"), it.optInt("minutes")) },
                                p.optInt("longestMin"),
                            )
                        },
                    )
                },
            )
        }
    }
}

/** The hub computer itself being off: last sign of life, booted, services running again. */
data class HubOutage(val down: Long, val up: Long, val back: Long, val minutes: Int)

/** GET /api/energy: the report (null when no plug measures power), the hub's own downtime and voltage problems (null on older hubs). */
data class EnergyResponse(val report: EnergyReport?, val hubDown: List<HubOutage>?, val quality: List<QualityEvent>? = null) {
    companion object {
        fun parse(o: JSONObject) = EnergyResponse(
            EnergyReport.parse(o),
            o.optJSONArray("hubDown")?.let { a ->
                (0 until a.length()).mapNotNull { a.optJSONObject(it) }
                    .map { HubOutage(it.optLong("down"), it.optLong("up"), it.optLong("back"), it.optInt("minutes")) }
            },
            Quality.parseEvents(o),
        )
    }
}

/**
 * The electricity tariff behind the cost in Usage. A slab applies to units up to `upTo`
 * (cumulative); the last slab has no limit.
 */
data class Tariff(
    val slabs: List<Slab>,
    val fixedPerKw: Double,
    val sanctionedKw: Double,
    val taxPct: Double,
    val cycleDay: Double,
    val freeUnits: Double,
) {
    data class Slab(val upTo: Double?, val rate: Double)

    /** "All units" for a single slab, "0 to" / "100 to" for limited ones, "Above 200" for the last. */
    fun slabLabel(i: Int): String {
        val from = if (i == 0) 0.0 else slabs[i - 1].upTo ?: 0.0
        if (i == slabs.lastIndex) return if (i == 0) "All units" else "Above ${Energy.number(from)}"
        return "${Energy.number(from)} to"
    }

    /** After the limit: "units at ₹", or just "at ₹" after "All units". */
    fun rateLabel(i: Int) = if (slabs.size == 1 && i == 0) "at ₹" else "units at ₹"

    /** The last slab gets a limit 100 above the one before it, and a new open slab at the same rate follows. */
    fun addSlab(): Tariff {
        val prev = if (slabs.size > 1) slabs[slabs.size - 2].upTo ?: 0.0 else 0.0
        val s = slabs.toMutableList()
        s[s.lastIndex] = s.last().copy(upTo = prev + 100)
        s += Slab(null, s.last().rate)
        return copy(slabs = s)
    }

    fun removeSlab(i: Int): Tariff {
        if (slabs.size <= 1) return this
        val s = slabs.toMutableList().apply { removeAt(i) }
        s[s.lastIndex] = s.last().copy(upTo = null)
        return copy(slabs = s)
    }

    fun setSlab(i: Int, slab: Slab) = copy(slabs = slabs.mapIndexed { j, s -> if (j == i) slab else s })

    /** The same checks as PUT /api/energy/tariff, so the message shows before the round trip. */
    val problem: String?
        get() {
            fun within(v: Double?, lo: Double, hi: Double) = v != null && v.isFinite() && v >= lo && v <= hi
            val limits = slabs.dropLast(1).map { it.upTo }
            val ok = slabs.isNotEmpty() &&
                slabs.all { within(it.rate, 0.0, 1000.0) } &&
                limits.all { within(it, 1.0, 100_000.0) } &&
                limits.zipWithNext().all { (a, b) -> (a ?: 0.0) < (b ?: 0.0) } &&
                within(fixedPerKw, 0.0, 10_000.0) && within(sanctionedKw, 0.0, 1000.0) && within(taxPct, 0.0, 100.0) &&
                within(cycleDay, 1.0, 31.0) && within(freeUnits, 0.0, 100_000.0)
            return if (ok) null else "Check the tariff: every rate and limit must be a number, and slab limits must go up."
        }

    /** The PUT body: the last slab's limit is always null. */
    fun toJson(): JSONObject = JSONObject()
        .put("slabs", JSONArray(slabs.mapIndexed { i, s -> JSONObject().put("upTo", if (i == slabs.lastIndex) JSONObject.NULL else s.upTo ?: JSONObject.NULL).put("rate", s.rate) }))
        .put("fixedPerKw", fixedPerKw).put("sanctionedKw", sanctionedKw).put("taxPct", taxPct)
        .put("cycleDay", cycleDay).put("freeUnits", freeUnits)

    companion object {
        /** `{tariff}` from GET/PUT /api/energy/tariff. */
        fun parse(o: JSONObject): Tariff? {
            val t = o.optJSONObject("tariff") ?: return null
            val a = t.optJSONArray("slabs") ?: JSONArray()
            val slabs = (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { s ->
                Slab(if (s.isNull("upTo")) null else s.optDouble("upTo"), s.optDouble("rate", 0.0))
            }
            return Tariff(
                slabs, t.optDouble("fixedPerKw", 0.0), t.optDouble("sanctionedKw", 0.0), t.optDouble("taxPct", 0.0),
                t.optDouble("cycleDay", 1.0), t.optDouble("freeUnits", 0.0),
            )
        }
    }
}

/** Usage ranges and number formatting (SleekUsage.tsx). */
object Energy {
    const val DAY = 86_400_000L

    data class RangeOption(val key: String, val label: String, val days: Int)

    val ranges = listOf(RangeOption("1d", "Last 1 day", 1), RangeOption("7d", "7 days", 7), RangeOption("30d", "30 days", 30))

    /**
     * The span asked for, in ms. Custom dates run from the start of the first day to the end of
     * the last (or now, if that is sooner), in either order.
     */
    fun span(range: String, customFrom: LocalDate, customTo: LocalDate, now: Long = System.currentTimeMillis(), zone: ZoneId = ZoneId.systemDefault()): Pair<Long, Long> {
        ranges.firstOrNull { it.key == range }?.let { return now - it.days * DAY to now }
        val (a, b) = if (customFrom > customTo) customTo to customFrom else customFrom to customTo
        val start = a.atStartOfDay(zone).toInstant().toEpochMilli()
        val end = b.plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli()
        return start to minOf(end, now)
    }

    /** Days in a span, never under an hour (the web's spanDays). */
    fun spanDays(from: Long, to: Long) = maxOf((to - from).toDouble() / DAY, 1.0 / 24)

    /** en-IN digits like the web's toLocaleString("en-IN"): "1,23,456.7" (the JVM's formatter can't group in lakhs). */
    fun number(n: Double, digits: Int = 0): String {
        if (!n.isFinite()) return "–"
        val plain = BigDecimal(n).setScale(digits, RoundingMode.HALF_UP).stripTrailingZeros().abs().toPlainString()
        val int = plain.substringBefore('.')
        val frac = plain.substringAfter('.', "")
        val head = int.dropLast(3)
        val grouped = (if (head.isEmpty()) "" else head.reversed().chunked(2).joinToString(",").reversed() + ",") + int.takeLast(3)
        val sign = if (n < 0 && plain.any { it in '1'..'9' }) "-" else ""
        return sign + grouped + if (frac.isEmpty()) "" else ".$frac"
    }

    fun rupees(n: Double) = "₹" + number(n)
    fun kwh(n: Double) = "${number(n, if (n < 10) 2 else 1)} kWh"
    fun minutes(m: Int) = if (m >= 60) "${m / 60} h ${m % 60} m" else "$m min"

    /** A friendly axis top: 1, 2, 2.5, 5 or 10 times a power of ten (UsageCharts.tsx niceMax). */
    fun niceMax(v: Double): Double {
        if (v <= 0) return 1.0
        val p = 10.0.pow(floor(log10(v)))
        return listOf(1.0, 2.0, 2.5, 5.0, 10.0).map { it * p }.first { it >= v }
    }

    /** The voltage axis, zoomed to the data in steps of 5 V with 5 V to spare; null without readings. */
    fun voltAxis(values: List<Double?>): Pair<Double, Double>? {
        val v = values.filterNotNull().ifEmpty { return null }
        return floor(v.min() / 5) * 5 - 5 to ceil(v.max() / 5) * 5 + 5
    }

    /** Where each cut sits on the strip across the range, as start/end fractions; a cut still out runs to the end. */
    fun stripSpans(from: Long, to: Long, cuts: List<EnergyReport.RangeCut>): List<Pair<Float, Float>> {
        if (to <= from) return emptyList()
        fun pct(t: Long) = ((t - from).toDouble() / (to - from)).coerceIn(0.0, 1.0).toFloat()
        return cuts.map { pct(it.start) to pct(it.end ?: to) }
    }

    data class TopSwitch(val key: String, val label: String, val onMs: Long, val toggles: Int)

    /** The switches on longest in the range ("Room · Device · Control"), never-on ones left out. */
    fun topSwitches(rooms: List<UsageRoom>, n: Int = 8): List<TopSwitch> =
        rooms.flatMap { r -> r.devices.flatMap { d -> d.controls.map { c -> TopSwitch("${d.id}:${c.code}", "${r.name} · ${d.name} · ${c.name}", c.onMs, c.toggles) } } }
            .filter { it.onMs > 0 }.sortedByDescending { it.onMs }.take(n)

    /** "18 Dec" for a "2026-12-18" day key. */
    fun dateLabel(key: String): String = runCatching {
        val d = LocalDate.parse(key)
        "${d.dayOfMonth} ${d.month.getDisplayName(java.time.format.TextStyle.SHORT, Locale.ENGLISH)}"
    }.getOrDefault(key)

    /** "18 Dec, 9:40 pm" for a ms timestamp. */
    fun stamp(ms: Long): String = SimpleDateFormat("d MMM, h:mm a", Locale.getDefault()).format(Date(ms))
}
