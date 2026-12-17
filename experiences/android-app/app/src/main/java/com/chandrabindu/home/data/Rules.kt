package com.chandrabindu.home.data

import org.json.JSONArray
import org.json.JSONObject

// Routines, automations, shortcuts and switch groups as lib/types.ts defines them, for
// the Edit Mode builders. Encoding round-trips what the web writes, so the hub accepts edits.

/** A window end for a shortcut's time window: a clock time, or sunrise/sunset ± minutes. */
sealed class Point {
    data class Time(val time: String) : Point()
    data class Sun(val event: String, val offsetMin: Int = 0) : Point()

    fun json(): JSONObject = when (this) {
        is Time -> JSONObject().put("kind", "time").put("time", time)
        is Sun -> JSONObject().put("kind", "sun").put("event", event).put("offsetMin", offsetMin)
    }

    companion object {
        fun parse(o: JSONObject?): Point = when {
            o == null -> Time("18:00")
            o.optString("kind") == "sun" -> Sun(o.optString("event", "sunset"), o.optInt("offsetMin", 0))
            else -> Time(o.optString("time", "18:00"))
        }
    }
}

/** Any IF clause: automations use device/time/sun, shortcuts device/group/window. A clause with no type is a device guard. */
sealed class Cond {
    data class Device(val deviceId: String, val code: String, val value: JsonValue) : Cond()
    data class Time(val time: String) : Cond()
    data class Sun(val event: String, val offsetMin: Int = 0) : Cond()
    /** scope: "house" or a room id; kind: lights | switches; state: allOff | anyOn */
    data class Group(val scope: String, val kind: String, val state: String) : Cond()
    data class Window(val from: Point, val to: Point) : Cond()

    val isTrigger: Boolean get() = this is Time || this is Sun

    fun json(): JSONObject = when (this) {
        is Device -> JSONObject().put("type", "device").put("deviceId", deviceId).put("code", code).put("value", value.json)
        is Time -> JSONObject().put("type", "time").put("time", time)
        is Sun -> JSONObject().put("type", "sun").put("event", event).put("offsetMin", offsetMin)
        is Group -> JSONObject().put("type", "group").put("scope", scope).put("kind", kind).put("state", state)
        is Window -> JSONObject().put("type", "window").put("from", from.json()).put("to", to.json())
    }

    companion object {
        fun parse(o: JSONObject): Cond? = when (o.optString("type")) {
            "time" -> Time(o.optString("time", "18:00"))
            "sun" -> Sun(o.optString("event", "sunset"), o.optInt("offsetMin", 0))
            "group" -> Group(o.optString("scope", "house"), o.optString("kind", "lights"), o.optString("state", "allOff"))
            "window" -> Window(Point.parse(o.optJSONObject("from")), Point.parse(o.optJSONObject("to")))
            else -> o.optString("deviceId").takeIf { it.isNotEmpty() }?.let { Device(it, o.optString("code"), JsonValue.of(o.opt("value"))) }
        }
    }
}

/** A THEN step: set a control (routines may wait first), or run a routine. */
sealed class Act {
    data class Device(val deviceId: String, val code: String, val value: JsonValue, val delayMs: Int? = null) : Act()
    data class Routine(val routineId: String) : Act()

    /** Automation/shortcut shape (typed); routine actions use [routineJson]. */
    fun json(): JSONObject = when (this) {
        is Device -> JSONObject().put("type", "device").put("deviceId", deviceId).put("code", code).put("value", value.json)
        is Routine -> JSONObject().put("type", "routine").put("routineId", routineId)
    }

    companion object {
        fun parse(o: JSONObject): Act? = when {
            o.optString("type") == "routine" -> o.optString("routineId").takeIf { it.isNotEmpty() }?.let { Routine(it) }
            o.optString("deviceId").isNotEmpty() -> Device(
                o.optString("deviceId"), o.optString("code"), JsonValue.of(o.opt("value")),
                if (o.has("delayMs")) o.optInt("delayMs") else null,
            )
            else -> null
        }
    }
}

fun Act.Device.routineJson(): JSONObject = JSONObject().put("deviceId", deviceId).put("code", code).put("value", value.json)
    .apply { delayMs?.let { put("delayMs", it) } }

data class RoutineDef(val id: String, val name: String, val actions: List<Act.Device>) {
    companion object {
        fun parse(o: JSONObject): RoutineDef? {
            val id = o.optString("id").ifEmpty { return null }
            return RoutineDef(id, o.optString("name", id), o.optJSONArray("actions").list { Act.parse(it) as? Act.Device })
        }

        fun body(name: String, actions: List<Act.Device>): JSONObject =
            JSONObject().put("name", name.trim()).put("actions", JSONArray(actions.map { it.routineJson() }))
    }
}

enum class RuleKind(val noun: String, val path: String, val itemKind: String) {
    AUTOMATION("automation", "/api/automations", "automation"),
    SHORTCUT("shortcut", "/api/shortcuts", "shortcut"),
}

/** An automation or shortcut, and the builder's model of one. */
data class Rule(
    val kind: RuleKind,
    val id: String? = null,
    val name: String = "",
    val enabled: Boolean = true,
    val match: String = "all",
    val conditions: List<Cond> = emptyList(),
    val actions: List<Act> = emptyList(),
    val apiEnabled: Boolean = false,
) {
    /** The builder's copy of a card: "Copy of …", saved as a new record. */
    fun duplicate() = copy(id = null, name = "Copy of $name")

    val problem: String?
        get() = when {
            name.isBlank() -> "Give the ${kind.noun} a name"
            kind == RuleKind.AUTOMATION && conditions.isEmpty() -> "Add at least one IF condition"
            actions.isEmpty() -> "Add at least one THEN action"
            else -> null
        }

    /** Exactly what the web builder sends; clauses the other kind can't hold are dropped. */
    fun body(): JSONObject {
        val allowed: (Cond) -> Boolean = if (kind == RuleKind.SHORTCUT) { c -> !c.isTrigger } else { c -> c is Cond.Device || c.isTrigger }
        return JSONObject().put("name", name.trim()).put("match", match)
            .put("conditions", JSONArray(conditions.filter(allowed).map { it.json() }))
            .put("actions", JSONArray(actions.map { it.json() }))
            .apply { if (kind == RuleKind.SHORTCUT) put("apiEnabled", apiEnabled) }
    }

    companion object {
        fun parse(kind: RuleKind, o: JSONObject): Rule? {
            val id = o.optString("id").ifEmpty { return null }
            return Rule(
                kind, id, o.optString("name", id), o.optBoolean("enabled", true), o.optString("match", "all"),
                o.optJSONArray("conditions").list(Cond::parse), o.optJSONArray("actions").list(Act::parse),
                o.optBoolean("apiEnabled", false),
            )
        }
    }
}

/** Replace the row at [index] (edit in place) or append. */
fun <T> List<T>.put(item: T, index: Int?): List<T> =
    if (index != null && index in indices) toMutableList().also { it[index] = item } else this + item

/** Human text for rules (lib/describe + RuleText): "Hall light is On", "At Sunset −15m", "Run Bedtime". */
class RuleText(private val rooms: List<Room>, private val routines: List<RoutineDef>) {
    private fun lookup(deviceId: String, code: String): Pair<String, DeviceFunction?> {
        for (r in rooms) {
            val d = r.devices.firstOrNull { it.id == deviceId } ?: continue
            val fn = d.functions.firstOrNull { it.code == code }
            return (fn?.name ?: d.name) to fn
        }
        return "A missing switch" to null
    }

    private fun value(fn: DeviceFunction?, v: JsonValue) = fn?.let { Controls.valueLabel(it, v) } ?: v.string

    fun sun(event: String, offset: Int): String {
        val name = if (event == "sunrise") "Sunrise" else "Sunset"
        return if (offset == 0) name else "$name ${if (offset > 0) "+" else "−"}${kotlin.math.abs(offset)}m"
    }

    private fun point(p: Point) = when (p) {
        is Point.Time -> p.time
        is Point.Sun -> sun(p.event, p.offsetMin)
    }

    fun describe(c: Cond): String = when (c) {
        is Cond.Device -> lookup(c.deviceId, c.code).let { (label, fn) -> "$label is ${value(fn, c.value)}" }
        is Cond.Time -> "At ${c.time}"
        is Cond.Sun -> "At ${sun(c.event, c.offsetMin)}"
        is Cond.Group -> {
            val place = if (c.scope == "house") "the house" else rooms.firstOrNull { it.id == c.scope }?.name ?: "a missing room"
            if (c.state == "allOff") "All ${if (c.kind == "lights") "lights" else "switches"} in $place off"
            else "Any ${if (c.kind == "lights") "light" else "switch"} in $place on"
        }
        is Cond.Window -> "Between ${point(c.from)} and ${point(c.to)}"
    }

    fun describe(a: Act): String = when (a) {
        is Act.Routine -> "Run ${routines.firstOrNull { it.id == a.routineId }?.name ?: "a missing routine"}"
        is Act.Device -> lookup(a.deviceId, a.code).let { (label, fn) ->
            "$label → ${value(fn, a.value)}" + (a.delayMs?.takeIf { it > 0 }?.let { " after ${it} ms" } ?: "")
        }
    }
}

/** Controls a builder may act on: never protected, super-protected, the panel lock, or Bluetooth (SleekActionPicker). */
fun actionable(fn: DeviceFunction) = fn.type in setOf("Boolean", "Enum", "Integer") && !fn.protected && !fn.superProtected && !Controls.isChildLock(fn)

/** Rooms with at least one actionable control, devices filtered the same way. */
fun usableRooms(rooms: List<Room>): List<Room> = rooms.mapNotNull { r ->
    val devices = r.devices.filter { d -> !d.bluetooth && d.functions.any(::actionable) }
    if (devices.isEmpty()) null else r.copy(devices = devices)
}

fun defaultValue(fn: DeviceFunction?): JsonValue = when (fn?.type) {
    "Enum" -> JsonValue.Str(fn.range.firstOrNull() ?: "")
    "Integer" -> JsonValue.Num(fn.max ?: fn.min ?: 0.0)
    else -> JsonValue.Bool(true)
}

private inline fun <T> JSONArray?.list(f: (JSONObject) -> T?): List<T> {
    this ?: return emptyList()
    return (0 until length()).mapNotNull { i -> optJSONObject(i)?.let(f) }
}
