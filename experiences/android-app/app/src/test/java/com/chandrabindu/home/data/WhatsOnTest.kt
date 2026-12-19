package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Test

class WhatsOnTest {
    private val fan = fn("fan_speed", "Enum", "Fan", listOf("0", "25", "50"))
    private val hall = Room(
        "hall", "Hall",
        listOf(
            UiDevice("d1", "Panel 1", null, false, listOf(fn("switch_1", name = "Light"), fan, fn("switch_2", name = "Modem", protected = true), fn("child_lock"))),
            UiDevice("bt", "BLE lamp", null, true, listOf(fn("switch_1"))),
        ),
        locked = false, unlocked = false,
    )
    private val bed = Room("bed", "Bed", listOf(UiDevice("d2", "Panel 2", null, false, listOf(fn("switch_1", name = "Lamp"), fn("switch_2", name = "Main", superProtected = true)))), locked = true, unlocked = false)
    private val empty = Room("store", "Store", listOf(UiDevice("d3", "Panel 3", null, false, listOf(fn("switch_1")))), false, false)

    private val on = JsonValue.Bool(true)
    private val state = HomeState(
        rooms = listOf(hall, bed, empty),
        values = mapOf(
            "d1" to mapOf("switch_1" to on, "fan_speed" to JsonValue.Str("25"), "switch_2" to on, "child_lock" to on),
            "bt" to mapOf("switch_1" to on),
            "d2" to mapOf("switch_1" to on, "switch_2" to on),
            "d3" to mapOf("switch_1" to JsonValue.Bool(false)),
        ),
    )

    @Test fun listsWhatCountsAsOnByRoomInHouseOrder() {
        val groups = WhatsOn.on(state)
        assertEquals("rooms with nothing on are left out", listOf("hall", "bed"), groups.map { it.room.id })
        assertEquals("protected, child lock and Bluetooth never listed", listOf("Light", "Fan"), groups[0].rows.map { it.ref.fn.name })
        assertEquals("super-protected never listed", listOf("Lamp"), groups[1].rows.map { it.ref.fn.name })
    }

    @Test fun lockedRoomsAndOfflinePanelsAreShownButNotActionable() {
        val groups = WhatsOn.on(state)
        assertEquals(listOf(true, true), groups[0].rows.map { it.actionable })
        assertEquals(listOf(false), groups[1].rows.map { it.actionable })
        assertEquals(listOf("Light", "Fan"), WhatsOn.actionable(groups).map { it.fn.name })
        assertEquals(emptyList<ControlRef>(), WhatsOn.actionable(WhatsOn.on(state.copy(offline = setOf("d1")))))
    }

    @Test fun offValueIsFalseForSwitchesAndZeroForFans() {
        assertEquals(JsonValue.Bool(false), WhatsOn.offValue(fn("switch_1")))
        assertEquals(JsonValue.Str("0"), WhatsOn.offValue(fan))
    }

    @Test fun nothingOnGivesAnEmptyList() {
        assertEquals(emptyList<WhatsOn.Group>(), WhatsOn.on(state.copy(values = emptyMap())))
    }
}

class OfflineListTest {
    private fun dev(id: String, vararg fns: DeviceFunction) = UiDevice(id, "Panel $id", null, false, fns.toList())
    private val p1 = dev("d1", fn("switch_1", name = "Elevation 1"), fn("switch_2", name = "Elevation 2"), fn("child_lock"))
    private val p2 = dev("d2", fn("switch_1", name = "Lamp"))
    private val p3 = dev("d3", fn("switch_1", name = "Fan"))
    private val state = HomeState(
        rooms = listOf(Room("hall", "Hall", listOf(p1, p2), false, false), Room("bed", "Bed", listOf(p3), false, false), Room("dup", "Dup", listOf(p1), false, false)),
        offline = setOf("d1", "d3", "mains"),
    )

    @Test fun listsOfflinePanelsByRoomOnceEach() {
        val groups = OfflineList.of(state)
        assertEquals("the mains plug and repeats are left out", listOf("hall", "bed"), groups.map { it.room.id })
        assertEquals(listOf("d1"), groups[0].devices.map { it.id })
        assertEquals(2, groups.sumOf { it.devices.size })
        assertEquals("Elevation 1 · Elevation 2", OfflineList.controls(p1))
    }

    @Test fun nothingOfflineGivesAnEmptyList() {
        assertEquals(emptyList<OfflineList.Group>(), OfflineList.of(state.copy(offline = emptySet())))
    }
}
