package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WattageTest {
    private val est = Wattage.parseEstimates(
        JSONObject(
            """{"estimates":{
              "d1::switch_1":{"watts":40,"source":"learned","count":9},
              "d1::switch_2":{"watts":null,"source":"learning","count":0},
              "d2::fan_speed::1":{"watts":30,"source":"learned","count":6},
              "d2::fan_speed::3":{"watts":70,"source":"manual","count":2}}}""",
        ),
    )

    @Test fun parsesEstimates() {
        assertEquals(WattEstimate(40.0, "learned"), est["d1::switch_1"])
        assertEquals(WattEstimate(null, "learning"), est["d1::switch_2"])
        assertEquals("manual", est["d2::fan_speed::3"]?.source)
        assertTrue(Wattage.parseEstimates(JSONObject("{}")).isEmpty())
    }

    @Test fun parsesTheSwitchCostReport() {
        val r = Wattage.parseCost(
            JSONObject(
                """{"from":0,"to":1,"rate":7.5,"switchesKwh":0.4,"switchesCost":3,
                "rooms":[{"id":"hall","name":"Hall","kwh":0.4,"cost":3,"switches":[
                  {"deviceId":"d1","deviceName":"Panel","code":"switch_1","name":"Light","onMs":7500000,"watts":40,"kwh":0.083,"cost":0.62,"learning":false,"averaged":false},
                  {"deviceId":"d2","deviceName":"Fan","code":"fan_speed","name":"Fan","onMs":600000,"watts":null,"kwh":0,"cost":0,"learning":true,"averaged":true}]}],
                "other":{"kwh":1.2,"cost":9}}""",
            ),
        )
        assertEquals(7.5, r.rate, 0.0)
        assertEquals("Hall", r.rooms.single().name)
        assertEquals(40.0, r.rooms[0].switches[0].watts)
        assertNull(r.rooms[0].switches[1].watts)
        assertEquals(1.2 to 9.0, r.other)
        assertTrue(r.anyLearning)
        assertTrue(r.anyFan)
        assertEquals("2h 5m on · ≈ 40 W", Wattage.rowNote(r.rooms[0].switches[0]))
        assertEquals("10m on · wattage not known yet · fan average", Wattage.rowNote(r.rooms[0].switches[1]))
        assertNull(Wattage.parseCost(JSONObject("""{"rate":1,"rooms":[],"switchesKwh":0,"switchesCost":0,"other":null}""")).other)
    }

    @Test fun rupeesKeepPaiseOnlyUnderTen() {
        assertEquals("₹0.62", Wattage.rupees(0.62))
        assertEquals("₹1,235", Wattage.rupees(1234.6))
    }

    @Test fun usingNowAddsWhatIsOnAndLeavesTheRestToOther() {
        val values = mapOf(
            "d1" to mapOf("switch_1" to JsonValue.Bool(true), "switch_2" to JsonValue.Bool(true), "child_lock" to JsonValue.Bool(true)),
            "d2" to mapOf("fan_speed" to JsonValue.Str("2")), // no reading at 2: the fan's average (50)
            "d3" to mapOf("switch_1" to JsonValue.Bool(false)),
            "mains" to mapOf("switch_1" to JsonValue.Bool(true)),
        )
        val u = Wattage.usingNow(values, est, "mains", 400.0)
        assertEquals(90L, u.watts)
        assertEquals("switch_2 has no wattage yet", 1, u.unknown)
        assertEquals(310L, u.other)
        assertNull(Wattage.usingNow(values, est, "mains", null).other)
        assertEquals("never below zero", 0L, Wattage.usingNow(values, est, "mains", 10.0).other)
    }

    @Test fun manualWattageFields() {
        val d = UiDevice("d2", "Fan", null, false, listOf(fn("switch_1"), fn("fan_speed", "Enum", range = listOf("0", "1", "3")), fn("bright", "Integer"), fn("child_lock")))
        assertEquals(listOf("switch_1", "fan_speed::1", "fan_speed::3"), Wattage.fieldKeys(d))
        assertEquals("only an admin's figure is shown", "", Wattage.seed(est, "d2", "fan_speed::1"))
        assertEquals("70", Wattage.seed(est, "d2", "fan_speed::3"))
        val b = Wattage.body("d2", "fan_speed::3", " 65.5 ")!!
        assertEquals("fan_speed", b.getString("code"))
        assertEquals("3", b.getString("level"))
        assertEquals(65.5, b.getDouble("watts"), 0.0)
        val clear = Wattage.body("d1", "switch_1", "")!!
        assertTrue(clear.isNull("watts"))
        assertTrue(clear.isNull("level"))
        assertNull(Wattage.body("d1", "switch_1", "abc"))
    }
}
