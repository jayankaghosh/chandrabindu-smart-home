package com.chandrabindu.home.data

/** Launcher long-press shortcuts: the first routines, then All off. */
object AppShortcuts {
    const val MAX = 4
    const val ALL_OFF = "all_off"

    /** [routineId] null means All off. */
    data class Entry(val id: String, val label: String, val routineId: String?)

    /** What to publish: empty once signed out, null to leave them be until the house has loaded. */
    fun pick(s: HomeState): List<Entry>? {
        if (s.session == null) return emptyList()
        if (s.phase != Phase.READY) return null
        return s.routines.take(MAX - 1).map { Entry("routine:${it.id}", it.name, it.id) } + Entry(ALL_OFF, "All off", null)
    }
}

/** What a launcher shortcut asked the app to do once the house is up. */
sealed class LaunchAction {
    data class RunRoutine(val id: String) : LaunchAction()
    data object AllOff : LaunchAction()
    /** Opened from a notification, a tile, the widget or Device Controls, not from the launcher. */
    data object Open : LaunchAction()

    companion object {
        const val RUN_ROUTINE = "com.chandrabindu.home.RUN_ROUTINE"
        const val ALL_OFF = "com.chandrabindu.home.ALL_OFF"
        const val EXTRA_ROUTINE = "routineId"

        fun parse(action: String?, routineId: String?): LaunchAction? = when (action) {
            RUN_ROUTINE -> routineId?.let { RunRoutine(it) }
            ALL_OFF -> AllOff
            else -> null
        }

        /** What an opened app is asked to do; null when it was simply launched. Only a launcher says MAIN. */
        fun of(action: String?, routineId: String?): LaunchAction? = parse(action, routineId) ?: Open.takeIf { action != "android.intent.action.MAIN" }
    }
}

/** The Quick Settings routine tile: bound in Settings, or the first routine. */
object RoutineTile {
    const val KEY_ID = "tile_routine"
    const val KEY_NAME = "tile_routine_name"

    fun routine(s: HomeState, boundId: String?): Routine? =
        if (boundId != null) s.routines.firstOrNull { it.id == boundId } else s.routines.firstOrNull()

    fun label(s: HomeState, boundId: String?, savedName: String?): String =
        routine(s, boundId)?.name
            ?: savedName?.takeIf { boundId != null }
            ?: if (s.phase == Phase.READY && s.routines.isEmpty()) "No routine" else "Routine"
}

sealed class Alert {
    data class ProtectedOff(val names: List<String>) : Alert()
    data object ProtectedClear : Alert()
    data object Locked : Alert()
    data object LockedClear : Alert()
    /** The mains went out [since] (ms) at [house]. */
    data class PowerCut(val house: String, val since: Long?) : Alert()
    data class PowerBack(val house: String) : Alert()
    /** A mains voltage problem started (low, high or a sudden dip). */
    data class Voltage(val house: String, val problem: QualityNow) : Alert()
    data object VoltageClear : Alert()
}

/**
 * Turns live state into notifications. Only transitions seen on the live stream notify: the
 * first live state is a baseline, and a dropped stream keeps it, so a reconnect can't repeat.
 */
class AlertDecider {
    private var owner: String? = null
    private var off: Set<String>? = null
    private var locked: Boolean? = null
    private var power = PowerAlerts()
    /** Start time of the voltage problem last seen; 0 = none, null = no baseline yet. */
    private var voltageStart: Long? = null

    fun update(s: HomeState): List<Alert> {
        val out = mutableListOf<Alert>()
        val who = s.session?.let { "${s.hubId}|${it.username}" }
        if (who != owner) {
            if (owner != null) out += listOf(Alert.ProtectedClear, Alert.LockedClear, Alert.VoltageClear)
            owner = who
            off = null
            locked = null
            voltageStart = null
            power = PowerAlerts()
        }
        if (who == null || !s.live || s.phase != Phase.READY) return out

        val offRefs = s.protectedOff
        val nowOff = offRefs.map { it.id }.toSet()
        off?.let { prev ->
            if ((nowOff - prev).isNotEmpty()) out += Alert.ProtectedOff(offRefs.map { it.fn.name })
            else if (nowOff.isEmpty() && prev.isNotEmpty()) out += Alert.ProtectedClear
        }
        off = nowOff

        locked?.let { prev ->
            if (s.appLocked && !prev) out += Alert.Locked
            else if (!s.appLocked && prev) out += Alert.LockedClear
        }
        locked = s.appLocked

        val q = s.quality
        voltageStart?.let { prev ->
            if (q != null && q.start != prev) out += Alert.Voltage(s.houseName, q)
            else if (q == null && prev != 0L) out += Alert.VoltageClear
        }
        voltageStart = q?.start ?: 0L

        // Power cut / back, after the same short grace as the top bar (MainsState).
        if (s.mains == null) power = PowerAlerts()
        else when (power.next(s.mainsState)) {
            PowerAlerts.Kind.CUT -> out += Alert.PowerCut(s.houseName, s.mainsDownSince)
            PowerAlerts.Kind.RESTORED -> out += Alert.PowerBack(s.houseName)
            null -> Unit
        }
        return out
    }
}

object Alerts {
    /** Ask for POST_NOTIFICATIONS once, after the house is on screen (never on a cold first launch). */
    fun shouldAsk(s: HomeState, sdk: Int, granted: Boolean, asked: Boolean): Boolean =
        sdk >= 33 && !granted && !asked && s.phase == Phase.READY && s.session != null && s.rooms.isNotEmpty()
}
