package com.chandrabindu.home.data

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToLong

// What each switch draws and costs (lib/switchCost.ts, /api/wattage, /api/switch-cost).
// Keys are "deviceId::code", and "deviceId::code::speed" for a fan's speeds.

/** source: "manual" (an admin's figure), "learned", or "learning" (too few readings yet). */
data class WattEstimate(val watts: Double?, val source: String)

data class SwitchCostRow(
    val deviceId: String,
    val deviceName: String,
    val code: String,
    val name: String,
    val onMs: Long,
    val watts: Double?,
    val kwh: Double,
    val cost: Double,
    val learning: Boolean,
    val averaged: Boolean,
)

data class SwitchCostRoom(val id: String, val name: String, val kwh: Double, val cost: Double, val switches: List<SwitchCostRow>)

data class SwitchCostReport(
    val rate: Double,
    val rooms: List<SwitchCostRoom>,
    val switchesKwh: Double,
    val switchesCost: Double,
    /** kWh and ₹ no smart switch accounts for; null without a mains plug. */
    val other: Pair<Double, Double>?,
) {
    val anyLearning: Boolean get() = rooms.any { r -> r.switches.any { it.learning } }
    val anyFan: Boolean get() = rooms.any { r -> r.switches.any { it.averaged } }
}

/** The live "Using now" split of the mains reading. */
data class UsingNow(val watts: Long, val unknown: Int, val other: Long?)

object Wattage {
    private inline fun <T> JSONArray?.each(f: (JSONObject) -> T): List<T> =
        if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it)?.let(f) }

    private fun JSONObject.num(k: String): Double? = if (!has(k) || isNull(k)) null else optDouble(k).takeIf { it.isFinite() }

    /** `{estimates}` from GET/PUT /api/wattage. */
    fun parseEstimates(o: JSONObject): Map<String, WattEstimate> {
        val e = o.optJSONObject("estimates") ?: return emptyMap()
        return e.keys().asSequence().mapNotNull { k -> e.optJSONObject(k)?.let { k to WattEstimate(it.num("watts"), it.optString("source", "learning")) } }.toMap()
    }

    fun parseCost(o: JSONObject) = SwitchCostReport(
        rate = o.optDouble("rate", 0.0),
        rooms = o.optJSONArray("rooms").each { r ->
            SwitchCostRoom(
                r.optString("id"), r.optString("name"), r.optDouble("kwh", 0.0), r.optDouble("cost", 0.0),
                r.optJSONArray("switches").each { s ->
                    SwitchCostRow(
                        s.optString("deviceId"), s.optString("deviceName"), s.optString("code"), s.optString("name"), s.optLong("onMs"),
                        s.num("watts"), s.optDouble("kwh", 0.0), s.optDouble("cost", 0.0), s.optBoolean("learning"), s.optBoolean("averaged"),
                    )
                },
            )
        },
        switchesKwh = o.optDouble("switchesKwh", 0.0),
        switchesCost = o.optDouble("switchesCost", 0.0),
        other = o.optJSONObject("other")?.let { it.optDouble("kwh", 0.0) to it.optDouble("cost", 0.0) },
    )

    /** "2h 5m" / "40m" of on-time. */
    fun dur(ms: Long): String {
        val m = Math.round(ms / 60_000.0)
        return if (m >= 60) "${m / 60}h ${m % 60}m" else "${m}m"
    }

    /** ₹ with two decimals under 10, like the web's card. */
    fun rupees(n: Double) = "₹" + Energy.number(n, if (n < 10) 2 else 0)

    /** The second line of a switch row: "2h 5m on · ≈ 40 W · learning". */
    fun rowNote(s: SwitchCostRow) = buildString {
        append("${dur(s.onMs)} on · ")
        append(if (s.watts == null) "wattage not known yet" else "≈ ${Energy.number(s.watts)} W")
        if (s.learning && s.watts != null) append(" · learning")
        if (s.averaged) append(" · fan average")
    }

    private fun fanAverage(est: Map<String, WattEstimate>, deviceId: String, code: String): Double? {
        val ws = est.filter { (k, e) -> k.startsWith("$deviceId::$code::") && e.watts != null }.values.map { it.watts!! }
        return if (ws.isEmpty()) null else ws.average()
    }

    /**
     * The watts of every control on now (switches by their estimate, fans by their current
     * speed's), how many on controls have no wattage yet, and the rest of the mains reading.
     */
    fun usingNow(values: Map<String, Map<String, JsonValue>>, est: Map<String, WattEstimate>, mainsId: String, mainsW: Double?): UsingNow {
        var watts = 0.0
        var unknown = 0
        for ((deviceId, codes) in values) {
            if (deviceId == mainsId) continue
            for ((code, v) in codes) {
                if (code == Controls.CHILD_LOCK_CODE) continue
                val base = "$deviceId::$code"
                val key = when {
                    v is JsonValue.Bool && v.value -> base
                    v is JsonValue.Str && v.value.isNotEmpty() && v.value.all(Char::isDigit) && v.value != "0" -> "$base::${v.value}"
                    else -> continue
                }
                val w = est[key]?.watts ?: if (key != base) fanAverage(est, deviceId, code) else null
                if (w != null) watts += w else unknown++
            }
        }
        val total = watts.roundToLong()
        return UsingNow(total, unknown, mainsW?.let { maxOf(0L, (it - total).roundToLong()) })
    }

    /** The manual-wattage fields of a device's edit sheet: "code" per switch, "code::speed" per fan speed. */
    fun fieldKeys(device: UiDevice): List<String> = device.functions.filter { it.type in setOf("Boolean", "Enum", "Integer") }.flatMap { f ->
        when {
            Controls.isChildLock(f) -> emptyList() // a lock draws nothing
            f.type == "Boolean" -> listOf(f.code)
            Controls.isFanLevel(f) -> f.range.filter { it != "0" }.map { "${f.code}::$it" }
            else -> emptyList()
        }
    }

    /** A field's starting text: only an admin's own figure, so a learned one isn't pinned by saving. */
    fun seed(est: Map<String, WattEstimate>, deviceId: String, key: String): String =
        est["$deviceId::$key"]?.takeIf { it.source == "manual" && it.watts != null }?.watts?.let { w -> if (w == Math.rint(w)) w.toLong().toString() else w.toString() } ?: ""

    /** PUT /api/wattage body; a blank field clears the manual figure. Null when the text isn't a number. */
    fun body(deviceId: String, key: String, text: String): JSONObject? {
        val (code, level) = key.split("::").let { it[0] to it.getOrNull(1) }
        val t = text.trim()
        val watts: Any = if (t.isEmpty()) JSONObject.NULL else t.toDoubleOrNull()?.takeIf { it.isFinite() } ?: return null
        return JSONObject().put("deviceId", deviceId).put("code", code).put("level", level ?: JSONObject.NULL).put("watts", watts)
    }
}
