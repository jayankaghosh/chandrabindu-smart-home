package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GoodnightTest {
    private val fan = fn("fan_speed", "Enum", "Fan", listOf("0", "25", "50"))
    private fun room(id: String, vararg fns: DeviceFunction, bt: Boolean = false) =
        Room(id, id.uppercase(), listOf(UiDevice("d$id", "Panel $id", null, bt, fns.toList())), false, false)

    private val hall = room("hall", fn("switch_1", name = "Light"), fan)
    private val store = room("store", fn("switch_1", protected = true), fn("child_lock"))
    private val ble = room("ble", fn("switch_1"), bt = true)
    private val bed = room("bed", fn("switch_1", name = "Lamp"))

    @Test fun roundFollowsTheSavedOrderAndSkipsEmptyRooms() {
        val r = Goodnight.round(listOf(hall, store, ble, bed), order = listOf("bed"), skip = emptyList())
        assertEquals("saved first, new rooms after; protected-only and Bluetooth rooms dropped", listOf("bed", "hall"), r.map { it.id })
        assertEquals(listOf("bed"), Goodnight.round(listOf(hall, bed), emptyList(), skip = listOf("hall")).map { it.id })
    }

    @Test fun aRoomIsCheckedOnlyWhenConfirmedAnsweredAndOff() {
        val values = mapOf("dhall" to mapOf("switch_1" to JsonValue.Bool(false), "fan_speed" to JsonValue.Str("25")))
        assertEquals(listOf("Fan"), Goodnight.onIn(hall, values).map { it.name })
        assertFalse(Goodnight.roomChecked(hall, values, confirmed = true, unreachable = emptyList(), leftAlone = false))
        val off = mapOf("dhall" to mapOf("fan_speed" to JsonValue.Str("0")))
        assertFalse("not confirmed yet", Goodnight.roomChecked(hall, off, false, emptyList(), false))
        assertFalse("a panel didn't answer", Goodnight.roomChecked(hall, off, true, listOf("Panel hall"), false))
        assertTrue("left alone tonight", Goodnight.roomChecked(hall, off, true, listOf("Panel hall"), true))
        assertEquals(listOf("dhall:fan_speed"), Goodnight.onKeys(listOf(hall), values))
    }

    @Test fun summarySaysWhatChangedSinceTheLastRound() {
        val time = { ms: Double -> "t${ms.toLong()}" }
        assertEquals("Turn the dial to walk through the house, one room at a time.", Goodnight.summary(null, emptyList(), listOf(hall), emptyMap(), true, time).first)
        val last = Goodnight.LastCheck(1000.0, emptyList())
        val changes = listOf(Goodnight.Change("dhall", "switch_1", true, 2000.0), Goodnight.Change("dhall", "switch_1", false, 3000.0))
        val values = mapOf("dhall" to mapOf("fan_speed" to JsonValue.Str("50")))
        val (lead, lines) = Goodnight.summary(last, changes, listOf(hall), values, true, time)
        assertEquals("Since your last check at t1000:", lead)
        assertEquals(listOf("Light (HALL) turned off at t3000", "Fan (HALL) is on now"), lines)
        assertEquals("Everything is the same as at t1000, when you last checked.", Goodnight.summary(last, emptyList(), listOf(hall), emptyMap(), false, time).first)
    }
}
