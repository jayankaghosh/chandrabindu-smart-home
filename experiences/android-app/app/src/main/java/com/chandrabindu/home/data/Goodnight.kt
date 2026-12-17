package com.chandrabindu.home.data

import org.json.JSONObject

/** The rules of the Goodnight round (components/sleek/SleekGoodnight.tsx), as pure functions. */
object Goodnight {
    data class LastCheck(val checkedAt: Double, val on: List<String>)
    data class Change(val deviceId: String, val code: String, val value: Boolean, val at: Double)
    data class Config(val order: List<String> = emptyList(), val skip: List<String> = emptyList(), val lastCheck: LastCheck? = null, val changes: List<Change> = emptyList())
    data class OnControl(val deviceId: String, val fn: DeviceFunction, val name: String)

    fun parse(o: JSONObject): Config {
        fun strings(k: String) = o.optJSONArray(k)?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
        val last = o.optJSONObject("lastCheck")?.let { l ->
            LastCheck(l.optDouble("checkedAt"), l.optJSONArray("on")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty())
        }
        val changes = o.optJSONArray("changes")?.let { a ->
            (0 until a.length()).mapNotNull { i -> a.optJSONObject(i)?.let { Change(it.optString("deviceId"), it.optString("code"), it.optBoolean("value"), it.optDouble("at")) } }
        }.orEmpty()
        return Config(strings("order"), strings("skip"), last, changes)
    }

    /** A switch or a fan; never a lock, protected or super-protected control. */
    fun inRound(fn: DeviceFunction) = !fn.protected && !fn.superProtected && !Controls.isChildLock(fn) && (fn.type == "Boolean" || Controls.isFanLevel(fn))

    fun roundDevices(room: Room) = room.devices.filter { d -> !d.bluetooth && d.functions.any(::inRound) }

    /** Rooms in the saved order (new rooms at the end), minus skipped and empty ones. */
    fun round(rooms: List<Room>, order: List<String>, skip: List<String>): List<Room> {
        val pos = order.withIndex().associate { (i, id) -> id to i }
        return rooms.withIndex()
            .filter { (_, r) -> r.id !in skip && roundDevices(r).isNotEmpty() }
            .sortedBy { (i, r) -> pos[r.id] ?: (1_000_000 + i) }
            .map { it.value }
    }

    fun onIn(room: Room, values: Map<String, Map<String, JsonValue>>): List<OnControl> = roundDevices(room).flatMap { d ->
        d.functions.filter { inRound(it) && Controls.countsAsOn(it, values[d.id]?.get(it.code)) }
            .map { OnControl(d.id, it, it.name.ifEmpty { d.name }) }
    }

    /** Checked once confirmed, every panel answered (or left for tonight) and nothing on. */
    fun roomChecked(room: Room, values: Map<String, Map<String, JsonValue>>, confirmed: Boolean, unreachable: List<String>, leftAlone: Boolean) =
        confirmed && (unreachable.isEmpty() || leftAlone) && onIn(room, values).isEmpty()

    /** "deviceId:code" of every round control that is on, for the finish POST. */
    fun onKeys(rooms: List<Room>, values: Map<String, Map<String, JsonValue>>) = rooms.flatMap { r ->
        r.devices.flatMap { d -> d.functions.filter { inRound(it) && Controls.countsAsOn(it, values[d.id]?.get(it.code)) }.map { "${d.id}:${it.code}" } }
    }

    /** "Since you last checked": a lead line and what changed. */
    fun summary(
        last: LastCheck?, changes: List<Change>, rooms: List<Room>, values: Map<String, Map<String, JsonValue>>,
        live: Boolean, time: (Double) -> String,
    ): Pair<String, List<String>> {
        last ?: return "Turn the dial to walk through the house, one room at a time." to emptyList()
        data class Where(val fn: DeviceFunction, val room: String, val device: String, val deviceId: String)
        val byKey = LinkedHashMap<String, Where>()
        for (r in rooms) for (d in r.devices) for (f in d.functions) if (inRound(f)) byKey["${d.id}:${f.code}"] = Where(f, r.name, d.name, d.id)
        fun label(k: String) = byKey.getValue(k).let { "${it.fn.name.ifEmpty { it.device }} (${it.room})" }

        val lines = mutableListOf<String>()
        val seen = mutableSetOf<String>()
        if (live) {
            val lastEvent = LinkedHashMap<String, Change>()
            for (e in changes) {
                val k = "${e.deviceId}:${e.code}"
                if (k in byKey) lastEvent[k] = e
            }
            for ((k, e) in lastEvent) {
                seen += k
                lines += "${label(k)} turned ${if (e.value) "on" else "off"} at ${time(e.at)}"
            }
        }
        for ((k, w) in byKey) {
            if (k in seen || k in last.on) continue
            if (Controls.countsAsOn(w.fn, values[w.deviceId]?.get(w.fn.code))) lines += "${label(k)} is on now"
        }
        val t = time(last.checkedAt)
        return when {
            lines.isNotEmpty() -> "Since your last check at $t:" to lines
            !live -> "Everything is the same as at $t, when you last checked." to lines
            last.on.isEmpty() -> "Everything has stayed off since $t, when you last checked." to lines
            else -> "Everything is as you left it at $t." to lines
        }
    }
}
