package com.chandrabindu.home.data

import org.json.JSONObject

// Mains power quality (lib/energyMath.ts QualityEvent, the gateway's `quality` SSE event,
// components/PowerQualityBanner.tsx, PowerQualityList.tsx, PowerQualitySettings.tsx).

/** A voltage problem in progress. type: "low", "high" or "sag". */
data class QualityNow(val type: String, val voltage: Int, val start: Long)

/** A finished (or clipped) voltage problem in a Usage range. */
data class QualityEvent(val type: String, val start: Long, val end: Long, val extremeV: Double)

/** The admin's thresholds (GET/PUT /api/power-quality). */
data class QualityLimits(val lowV: Int, val highV: Int, val minSec: Int, val sagV: Int)

object Quality {
    /** The `quality` event, or the snapshot's `quality` field: null when nothing is wrong. */
    fun parseNow(o: JSONObject?): QualityNow? {
        if (o == null || !o.optBoolean("active", false)) return null
        val type = o.optString("type").takeIf { it in setOf("low", "high", "sag") } ?: return null
        return QualityNow(type, o.optDouble("voltage", 0.0).let { Math.round(it).toInt() }, o.optLong("start"))
    }

    /** `quality` from /api/energy; null on older hubs or with no range. */
    fun parseEvents(o: JSONObject): List<QualityEvent>? {
        val a = o.optJSONArray("quality") ?: return null
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }
            .map { QualityEvent(it.optString("type"), it.optLong("start"), it.optLong("end"), it.optDouble("extremeV", 0.0)) }
    }

    fun parseLimits(o: JSONObject) = QualityLimits(o.optInt("lowV"), o.optInt("highV"), o.optInt("minSec"), o.optInt("sagV"))

    /** The banner's label. */
    fun bannerLabel(type: String) = when (type) {
        "low" -> "Low voltage"
        "high" -> "High voltage"
        else -> "Voltage dip"
    }

    /** The Usage table's label. */
    fun listLabel(type: String) = when (type) {
        "low" -> "Low voltage"
        "high" -> "High voltage"
        else -> "Sudden dip"
    }

    /** "45 s", "12 min", "1 h 5 m". */
    fun lasted(ms: Long): String {
        val s = maxOf(1, Math.round(ms / 1000.0))
        if (s < 60) return "$s s"
        val m = Math.round(s / 60.0)
        return if (m >= 60) "${m / 60} h ${m % 60} m" else "$m min"
    }

    /** The same ranges as PUT /api/power-quality, so the message shows before the round trip. */
    val ranges = linkedMapOf("lowV" to 150..229, "highV" to 231..300, "minSec" to 1..600, "sagV" to 5..100)

    fun problem(fields: Map<String, String>): String? {
        for ((k, r) in ranges) {
            val v = fields[k]?.trim()?.toIntOrNull()
            if (v == null || v !in r) return "$k must be between ${r.first} and ${r.last}"
        }
        return null
    }
}
