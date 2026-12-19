package com.chandrabindu.home.data

import org.json.JSONObject

// One-time schedules (lib/scheduleRules.ts, components/schedules.ts): "turn this off in 1 h".

data class Schedule(
    val id: String,
    val deviceId: String,
    val code: String,
    val value: JsonValue,
    val runAt: Long,
    val createdBy: String,
) {
    val key: String get() = "$deviceId::$code"
}

object Schedules {
    /** The quick delays in minutes, with their chip labels. */
    val delays = listOf(15 to "15 min", 30 to "30 min", 60 to "1 h", 120 to "2 h", 240 to "4 h")
    const val MAX_DELAY_MIN = 7 * 24 * 60

    /** GET /api/schedules, soonest first. */
    fun parse(o: JSONObject): List<Schedule> {
        val a = o.optJSONArray("schedules") ?: return emptyList()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }
            .filter { it.optString("id").isNotEmpty() && it.has("runAt") }
            .map { Schedule(it.optString("id"), it.optString("deviceId"), it.optString("code"), JsonValue.of(it.opt("value")), it.optLong("runAt"), it.optString("createdBy")) }
            .sortedBy { it.runAt }
    }

    private fun isFanEnum(fn: DeviceFunction) =
        fn.type == "Enum" && "0" in fn.range && fn.range.size > 1 && fn.range.all { r -> r.isNotEmpty() && r.all(Char::isDigit) }

    /** Can this control itself be scheduled? Switches and fan speeds only. */
    fun isSchedulable(device: UiDevice, fn: DeviceFunction): Boolean {
        if (device.bluetooth || fn.protected || fn.superProtected || Controls.isChildLock(fn)) return false
        return fn.type == "Boolean" || isFanEnum(fn)
    }

    /** The control a tile's schedule acts on (a dimmer uses its on/off switch), or null for none. */
    fun target(device: UiDevice, fn: DeviceFunction): DeviceFunction? {
        if (fn.type != "Integer") return fn.takeIf { isSchedulable(device, it) }
        val switches = device.functions.filter { it.type == "Boolean" && isSchedulable(device, it) }
        // Pair by channel number (bright_value_2 -> switch_led_2), else the only switch there is.
        val channel = Regex("_(\\d+)$").find(fn.code)?.groupValues?.get(1)
        if (channel != null) return switches.firstOrNull { it.code.endsWith("_$channel") }
        return switches.singleOrNull()
    }

    /** "Turn on" / "Turn off" for a switch, "Off" / "On · Med" for a fan speed. */
    fun options(target: DeviceFunction, enumLabel: (String) -> String): List<Pair<JsonValue, String>> =
        if (target.type == "Boolean") listOf(JsonValue.Bool(true) to "Turn on", JsonValue.Bool(false) to "Turn off")
        else target.range.map { JsonValue.Str(it) to if (it == "0") "Off" else "On · ${enumLabel(it)}" }

    /** Custom hours and minutes as typed; blanks count as zero. */
    fun customMinutes(hours: String, minutes: String) = (hours.toIntOrNull() ?: 0) * 60 + (minutes.toIntOrNull() ?: 0)

    fun validDelay(min: Int) = min in 1..MAX_DELAY_MIN

    /** "in 1 h 20 min", "in 2 d 3 h", "any moment". */
    fun relTime(runAt: Long, now: Long): String {
        val min = Math.round((runAt - now) / 60_000.0).toInt()
        if (min < 1) return "any moment"
        val d = min / 1440
        val h = (min % 1440) / 60
        val m = min % 60
        val parts = if (d > 0) listOf("$d d" to d, "$h h" to h) else listOf("$h h" to h, "$m min" to m)
        return "in " + parts.filter { it.second > 0 }.joinToString(" ") { it.first }
    }

    fun actionLabel(fn: DeviceFunction?, value: JsonValue, enumLabel: (String, DeviceFunction) -> String): String {
        if (value is JsonValue.Bool) return if (value.value) "Turn on" else "Turn off"
        if (value.string == "0") return "Turn off"
        return "On at " + (fn?.let { enumLabel(value.string, it) } ?: value.string)
    }

    /** Pending count per "deviceId::code". */
    fun counts(list: List<Schedule>): Map<String, Int> = list.groupingBy { it.key }.eachCount()

    /** POST /api/schedules body. */
    fun body(deviceId: String, code: String, value: JsonValue, delayMin: Int): JSONObject =
        JSONObject().put("deviceId", deviceId).put("code", code).put("value", value.json).put("delayMin", delayMin)
}
