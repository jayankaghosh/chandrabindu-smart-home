package com.chandrabindu.home.data

import kotlin.math.roundToLong

/**
 * Hold left or right in the TV's film player: the film pauses and a marker runs along the bar, faster the longer
 * the key is held. Nothing jumps until the marker is accepted. [tick] measures the hold between the first press
 * and the release. The Vega app's scan.ts follows the same rules and numbers.
 */
class TvScan {
    data class Film(val posMs: Long, val durMs: Long, val playing: Boolean)

    /** [gear] is null once the key is released; [dir] is 1 or -1. */
    data class View(val fromMs: Long, val markerMs: Long, val gear: Int?, val dir: Int)
    data class End(val markerMs: Long, val wasPlaying: Boolean)

    private class Scan(val fromMs: Long, val durMs: Long, val wasPlaying: Boolean, var dir: Int) {
        var markerMs = fromMs.toDouble()

        fun move(deltaMs: Double) {
            markerMs = (markerMs + deltaMs).coerceAtMost((durMs - END_GAP_MS).toDouble()).coerceAtLeast(0.0)
        }
    }

    /** [since]: when the marker began to run. [spent]: the scan ended with the key still down. */
    private class Held(val key: Long, val dir: Int, val downAt: Long) {
        var since: Long? = null
        var lastAt = downAt
        var spent = false
    }

    private var scan: Scan? = null
    private var held: Held? = null

    val active get() = scan != null
    val holding get() = held != null

    /** Only a first press counts. One for a key still thought held means its release was lost, so it starts afresh. */
    fun down(key: Long, dir: Int, repeat: Int, nowMs: Long) {
        if (repeat == 0) held = Held(key, dir, nowMs)
    }

    /** True for a tap that asks for a jump; while scanning a tap moves the marker instead. */
    fun up(key: Long): Boolean {
        val h = held?.takeIf { it.key == key } ?: return false
        held = null
        if (h.since != null || h.spent) return false
        val s = scan ?: return true
        s.dir = h.dir
        s.move(h.dir * TAP_MS.toDouble())
        return false
    }

    /** The release was cancelled or won't come: the marker stops where it is, and it is not a tap. */
    fun letGo() {
        held = null
    }

    /** Call every [TICK_MS] while [holding]. True when scan mode begins: pause the film then. */
    fun tick(nowMs: Long, film: () -> Film): Boolean {
        val h = held?.takeUnless { it.spent } ?: return false
        val since = h.since
        if (since == null) {
            if (nowMs - h.downAt < HOLD_MS) return false
            h.since = nowMs
            h.lastAt = nowMs
            scan?.let {
                it.dir = h.dir
                return false
            }
            val f = film()
            // No known end to stop at (still loading, say): this hold does nothing.
            if (f.durMs <= 0) {
                h.spent = true
                return false
            }
            scan = Scan(f.posMs, f.durMs, f.playing, h.dir)
            return true
        }
        val dt = (nowMs - h.lastAt).coerceAtMost(MAX_TICK_MS)
        h.lastAt = nowMs
        scan?.let { it.move(h.dir * dt * rate(gear(nowMs - since), it.durMs)) }
        return false
    }

    fun view(): View? = scan?.let { s ->
        View(s.fromMs, s.markerMs.roundToLong(), held?.let { h -> h.since?.let { gear(h.lastAt - it) } }, s.dir)
    }

    /** Leaves scan mode, accepted or not; null when it wasn't on. A key still down is ignored until released. */
    fun end(): End? {
        val s = scan ?: return null
        scan = null
        held?.spent = true
        return End(s.markerMs.roundToLong(), s.wasPlaying)
    }

    /** Forgets everything, the held key included. */
    fun reset() {
        scan = null
        held = null
    }

    /** The gear is the label. Its speed is the film's length / [cross] a second, but at least [min] seconds a second. */
    private class Gear(val gear: Int, val afterMs: Long, val cross: Int, val min: Double)

    companion object {
        const val TAP_MS = 10_000L
        const val TICK_MS = 50L
        private const val HOLD_MS = 500L
        // The marker stops short of the end, so accepting it never ends the film.
        private const val END_GAP_MS = 3_000L
        // A late tick must not make the marker leap.
        private const val MAX_TICK_MS = 200L

        private val GEARS = listOf(Gear(4, 5_000, 25, 16.0), Gear(3, 2_000, 50, 8.0), Gear(2, 0, 120, 4.0))

        fun gear(scanningMs: Long): Int = GEARS.first { scanningMs >= it.afterMs }.gear

        /** Film seconds the marker covers in a second. */
        fun rate(gear: Int, durMs: Long): Double = GEARS.first { it.gear == gear }.let { maxOf(durMs / 1000.0 / it.cross, it.min) }
    }
}
