package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

fun fn(code: String, type: String = "Boolean", name: String = code, range: List<String> = emptyList(), protected: Boolean = false, superProtected: Boolean = false) =
    DeviceFunction(code, name, type, range, null, null, null, null, protected, superProtected)

class ControlsTest {
    private val fan = fn("fan_speed", "Enum", "Fan", listOf("0", "25", "50", "75", "100"))

    @Test fun fansRunningCountAsOn() {
        assertTrue(Controls.countsAsOn(fan, JsonValue.Str("50")))
        assertFalse(Controls.countsAsOn(fan, JsonValue.Str("0")))
        assertFalse("a bulb mode is a setting", Controls.countsAsOn(fn("work_mode", "Enum", range = listOf("white", "colour")), JsonValue.Str("colour")))
        assertFalse(Controls.countsAsOn(fn("switch_1", protected = true), JsonValue.Bool(true)))
        assertFalse(Controls.countsAsOn(fn("child_lock"), JsonValue.Bool(true)))
        assertTrue(Controls.countsAsOn(fn("switch_1"), JsonValue.Bool(true)))
    }

    @Test fun kindMatchesTheWeb() {
        assertEquals(Controls.Kind.SOCKET, Controls.kind(fn("switch_1", name = "Power strip")))
        assertEquals(Controls.Kind.LIGHT, Controls.kind(fn("switch_2", name = "Downlights")))
        assertEquals(Controls.Kind.POWER, Controls.kind(fn("switch_3", name = "Infant room")))
        assertEquals(Controls.Kind.FAN, Controls.kind(fn("switch_4", name = "Ceiling fan")))
    }

    @Test fun groupAllOnOffSkipsWhatItMustNotTouch() {
        val ok = fn("switch_1")
        val room = Room("r1", "Hall", listOf(
            UiDevice("d1", "Panel", null, false, listOf(ok, fn("switch_2", protected = true), fn("switch_3", superProtected = true), fn("child_lock"), fan)),
            UiDevice("bt", "BLE", null, true, listOf(fn("switch_1"))),
        ), locked = false, unlocked = false)
        val locked = Room("r2", "Study", listOf(UiDevice("d2", "Panel", null, false, listOf(fn("switch_1")))), locked = true, unlocked = false)
        val s = HomeState(rooms = listOf(room, locked))
        val members = listOf("d1" to "switch_1", "d1" to "switch_2", "d1" to "switch_3", "d1" to "child_lock", "d1" to "fan_speed",
            "bt" to "switch_1", "d2" to "switch_1", "gone" to "switch_1").map { Favourite(it.first, it.second) }
        assertEquals(listOf(Favourite("d1", "switch_1")), s.groupTargets(members))
    }
}
