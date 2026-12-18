package com.chandrabindu.home.data

import java.util.Locale
import kotlin.math.pow
import kotlin.math.roundToLong

// Power-monitoring plugs and the mains plug (lib/powerReadings.ts, components/sleek/SleekReadings.tsx).
object Power {
    /** The model type the hub gives read-only readings, so every "controllable" filter skips them. */
    const val READING = "Reading"

    /** Readings shown on a chip or sheet. Energy is a per-report increment, not a total, so it's left out. */
    fun readings(d: UiDevice) = d.functions.filter { it.type == READING && it.code != "add_ele" }

    fun hasReadings(d: UiDevice) = d.functions.any { it.type == READING }

    /** The plug's on/off switch (not its button lock). */
    fun switchFn(d: UiDevice) = d.functions.firstOrNull { it.type == "Boolean" && !Controls.isChildLock(it) }

    /** Only the superadmin (username exactly "admin") may switch the mains plug off; the hub says the same. */
    fun canSwitchMains(username: String?) = username == "admin"

    /** "45.6 W", "231 V", "210 mA" / "1.24 A"; "–" when there is no value yet (formatReading). */
    fun format(fn: DeviceFunction, raw: JsonValue?): String {
        val n = (raw as? JsonValue.Num)?.value?.takeIf { it.isFinite() } ?: return "–"
        val v = n / 10.0.pow(fn.scale ?: 0.0)
        val unit = fn.unit ?: if (fn.code == "add_ele") "kWh" else ""
        if (unit == "mA" && v >= 1000) return String.format(Locale.US, "%.2f A", v / 1000)
        if (unit == "V") return "${v.roundToLong()} V"
        val digits = if (v == 0.0 || v >= 100) 0 else 1
        return "${String.format(Locale.US, "%,.${digits}f", v)} $unit".trim()
    }

    /** Rooms without the mains plug, which lives in the top bar; a room it leaves empty goes too (useHomeData). */
    fun withoutMains(rooms: List<Room>, mainsId: String?): List<Room> {
        mainsId ?: return rooms
        return rooms.mapNotNull { r ->
            val kept = r.devices.filter { it.id != mainsId }
            if (kept.isEmpty() && r.devices.isNotEmpty()) null else r.copy(devices = kept)
        }
    }
}

/** grid = on grid; off = reachable but switched off; out = unreachable past the grace; checking = not known yet. */
enum class MainsState { GRID, OFF, OUT, CHECKING }

/**
 * The mains plug's state: unreachable means the grid is out (useMainsState). The gateway already
 * waits 5 s of silence before dropping the plug; the 0.5 s here only rides out a flicker on the stream.
 */
class MainsWatch(var graceMs: Long = 500) {
    /** When the plug stopped answering, null while it answers (or isn't known yet). */
    var downSince: Long? = null
        private set

    fun observe(reachable: Boolean?, now: Long) {
        downSince = if (reachable == false) downSince ?: now else null
    }

    /** [switchOn] false while reachable = the grid is there but the plug isn't passing it on. */
    fun state(reachable: Boolean?, switchOn: Boolean?, now: Long): MainsState {
        if (reachable == true) return if (switchOn == false) MainsState.OFF else MainsState.GRID
        val d = downSince
        return if (d != null && now - d >= graceMs) MainsState.OUT else MainsState.CHECKING
    }

    /** When "checking" turns into "out", if the plug is down. */
    val outAt: Long? get() = downSince?.plus(graceMs)
}

/**
 * Power cut / power back from the mains states seen on the live stream. The first settled
 * state is the baseline, so opening the app during a cut doesn't announce it as new.
 */
class PowerAlerts {
    enum class Kind { CUT, RESTORED }

    private var wasOut: Boolean? = null

    fun next(state: MainsState): Kind? {
        if (state == MainsState.CHECKING) return null
        val out = state == MainsState.OUT
        val was = wasOut
        wasOut = out
        if (was == null || was == out) return null
        return if (out) Kind.CUT else Kind.RESTORED
    }
}
