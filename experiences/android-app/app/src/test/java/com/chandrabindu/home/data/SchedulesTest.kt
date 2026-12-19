package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SchedulesTest {
    private fun dev(vararg fns: DeviceFunction, bt: Boolean = false) = UiDevice("d1", "Panel", null, bt, fns.toList())
    private val fan = fn("fan_speed", "Enum", "Fan", listOf("0", "1", "2", "3"))

    @Test fun parsesTheListSoonestFirst() {
        val o = JSONObject(
            """{"schedules":[
              {"id":"sch-b","deviceId":"d1","code":"fan_speed","value":"2","runAt":2000,"createdBy":"joy","createdAt":1},
              {"id":"sch-a","deviceId":"d1","code":"switch_1","value":false,"runAt":1000,"createdBy":"admin","createdAt":1},
              {"deviceId":"broken"}]}""",
        )
        val list = Schedules.parse(o)
        assertEquals(listOf("sch-a", "sch-b"), list.map { it.id })
        assertEquals(JsonValue.Bool(false), list[0].value)
        assertEquals(JsonValue.Str("2"), list[1].value)
        assertEquals("joy", list[1].createdBy)
        assertEquals(mapOf("d1::switch_1" to 1, "d1::fan_speed" to 1), Schedules.counts(list))
        assertTrue(Schedules.parse(JSONObject("{}")).isEmpty())
    }

    @Test fun onlySwitchesAndFanSpeedsCanBeScheduled() {
        val sw = fn("switch_1")
        assertEquals(sw, Schedules.target(dev(sw), sw))
        assertEquals(fan, Schedules.target(dev(fan), fan))
        assertNull("protected", Schedules.target(dev(fn("switch_1", protected = true)), fn("switch_1", protected = true)))
        assertNull("super-protected", Schedules.target(dev(fn("s", superProtected = true)), fn("s", superProtected = true)))
        assertNull("panel lock", Schedules.target(dev(fn("child_lock")), fn("child_lock")))
        assertNull("Bluetooth", Schedules.target(dev(sw, bt = true), sw))
        val modes = fn("mode", "Enum", range = listOf("auto", "sleep"))
        assertNull("a non-speed enum", Schedules.target(dev(modes), modes))
        val noOff = fn("level", "Enum", range = listOf("1", "2"))
        assertNull("speeds without an off", Schedules.target(dev(noOff), noOff))
    }

    @Test fun aDimmerUsesItsPairedSwitch() {
        val led1 = fn("switch_led_1")
        val led2 = fn("switch_led_2")
        val bright2 = fn("bright_value_2", "Integer")
        assertEquals(led2, Schedules.target(dev(led1, led2, bright2), bright2))
        assertNull("no switch on that channel", Schedules.target(dev(led1, bright2), bright2))
        val bright = fn("bright_value", "Integer")
        assertEquals("the only switch", led1, Schedules.target(dev(led1, bright), bright))
        assertNull("two switches, no channel", Schedules.target(dev(led1, led2, bright), bright))
        assertNull("a protected switch isn't offered", Schedules.target(dev(fn("switch_led", protected = true), bright), bright))
    }

    @Test fun relativeTimes() {
        val now = 1_000_000L
        assertEquals("any moment", Schedules.relTime(now + 20_000, now))
        assertEquals("any moment", Schedules.relTime(now - 60_000, now))
        assertEquals("in 15 min", Schedules.relTime(now + 15 * 60_000, now))
        assertEquals("in 1 h", Schedules.relTime(now + 60 * 60_000, now))
        assertEquals("in 1 h 20 min", Schedules.relTime(now + 80 * 60_000, now))
        assertEquals("in 2 d 3 h", Schedules.relTime(now + (2 * 1440 + 3 * 60 + 10) * 60_000L, now))
        assertEquals("in 1 d", Schedules.relTime(now + 1440 * 60_000L, now))
    }

    @Test fun actionsAndOptions() {
        val label = { v: String, _: DeviceFunction -> "L$v" }
        assertEquals("Turn on", Schedules.actionLabel(null, JsonValue.Bool(true), label))
        assertEquals("Turn off", Schedules.actionLabel(fan, JsonValue.Str("0"), label))
        assertEquals("On at L2", Schedules.actionLabel(fan, JsonValue.Str("2"), label))
        assertEquals("On at 2", Schedules.actionLabel(null, JsonValue.Str("2"), label))
        assertEquals(listOf("Turn on", "Turn off"), Schedules.options(fn("s")) { it }.map { it.second })
        assertEquals(listOf("Off", "On · L1", "On · L2", "On · L3"), Schedules.options(fan) { "L$it" }.map { it.second })
    }

    @Test fun delaysAndTheRequestBody() {
        assertEquals(90, Schedules.customMinutes("1", "30"))
        assertEquals(5, Schedules.customMinutes("", "5"))
        assertEquals(0, Schedules.customMinutes("x", ""))
        assertFalse(Schedules.validDelay(0))
        assertTrue(Schedules.validDelay(1))
        assertFalse(Schedules.validDelay(7 * 24 * 60 + 1))
        val b = Schedules.body("d1", "switch_1", JsonValue.Bool(false), 60)
        assertEquals("""{"deviceId":"d1","code":"switch_1","value":false,"delayMin":60}""", JSONObject(b.toString()).let { o ->
            """{"deviceId":"${o.getString("deviceId")}","code":"${o.getString("code")}","value":${o.get("value")},"delayMin":${o.getInt("delayMin")}}"""
        })
        assertEquals("2", Schedules.body("d1", "fan_speed", JsonValue.Str("2"), 15).get("value"))
    }
}
