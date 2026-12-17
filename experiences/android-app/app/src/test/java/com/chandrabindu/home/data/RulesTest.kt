package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RulesTest {
    private val room = Room("r1", "Hall", listOf(UiDevice("d1", "Panel", null, false, listOf(fn("switch_1", name = "Hall light")))), false, false)
    private val text = RuleText(listOf(room), listOf(RoutineDef("rt1", "Bedtime", emptyList())))

    @Test fun legacyConditionWithoutTypeIsADeviceGuard() {
        val c = Cond.parse(JSONObject("""{"deviceId":"d1","code":"switch_1","value":true}"""))
        assertEquals(Cond.Device("d1", "switch_1", JsonValue.Bool(true)), c)
        assertEquals("Hall light is On", text.describe(c!!))
    }

    @Test fun automationRoundTripsWhatTheWebWrites() {
        val raw = JSONObject(
            """{"id":"a1","name":"Evening","enabled":false,"match":"any","conditions":[
              {"type":"sun","event":"sunset","offsetMin":-15},{"type":"device","deviceId":"d1","code":"switch_1","value":false}],
              "actions":[{"type":"routine","routineId":"rt1"},{"type":"device","deviceId":"d1","code":"switch_1","value":true}]}""",
        )
        val r = Rule.parse(RuleKind.AUTOMATION, raw)!!
        assertEquals("At Sunset −15m", text.describe(r.conditions[0]))
        assertEquals("Run Bedtime", text.describe(r.actions[0]))
        val again = Rule.parse(RuleKind.AUTOMATION, r.body().put("id", "a1").put("enabled", false))
        assertEquals(r, again)
    }

    @Test fun shortcutBodyKeepsItsKindsAndApiFlag() {
        val r = Rule(
            RuleKind.SHORTCUT, name = " Home ", apiEnabled = true,
            conditions = listOf(Cond.Time("07:00"), Cond.Group("house", "lights", "allOff"), Cond.Window(Point.Sun("sunset"), Point.Time("23:00"))),
            actions = listOf(Act.Routine("rt1")),
        )
        val b = r.body()
        assertEquals("Home", b.getString("name"))
        assertTrue(b.getBoolean("apiEnabled"))
        assertEquals("a trigger can't go in a shortcut", 2, b.getJSONArray("conditions").length())
        assertEquals("All lights in the house off", text.describe(r.conditions[1]))
        assertEquals("Between Sunset and 23:00", text.describe(r.conditions[2]))
    }

    @Test fun problemsMatchTheWebBuilder() {
        assertEquals("Give the automation a name", Rule(RuleKind.AUTOMATION).problem)
        assertEquals("Add at least one IF condition", Rule(RuleKind.AUTOMATION, name = "x").problem)
        assertEquals("Add at least one THEN action", Rule(RuleKind.SHORTCUT, name = "x").problem)
        assertNull(Rule(RuleKind.SHORTCUT, name = "x", actions = listOf(Act.Routine("rt1"))).problem)
    }

    @Test fun duplicateIsANewRecordAndRowsEditInPlace() {
        val d = Rule(RuleKind.SHORTCUT, id = "s1", name = "Away").duplicate()
        assertNull(d.id)
        assertEquals("Copy of Away", d.name)
        assertEquals(listOf("a", "X", "c"), listOf("a", "b", "c").put("X", 1))
        assertEquals(listOf("a", "b", "X"), listOf("a", "b").put("X", null))
    }

    @Test fun routineActionsKeepTheirDelay() {
        val b = RoutineDef.body("Night", listOf(Act.Device("d1", "switch_1", JsonValue.Bool(false), 500)))
        val a = b.getJSONArray("actions").getJSONObject(0)
        assertEquals(500, a.getInt("delayMs"))
        assertTrue("routine actions carry no type", !a.has("type"))
    }

    @Test fun builderPickersNeverOfferProtectedOrBluetooth() {
        val rooms = listOf(
            Room("r1", "Hall", listOf(
                UiDevice("d1", "Panel", null, false, listOf(fn("switch_1"), fn("switch_2", protected = true), fn("child_lock"))),
                UiDevice("bt", "BLE", null, true, listOf(fn("switch_1"))),
            ), false, false),
            Room("r2", "Store", listOf(UiDevice("d2", "Modem", null, false, listOf(fn("switch_1", superProtected = true)))), false, false),
        )
        val usable = usableRooms(rooms)
        assertEquals(listOf("r1"), usable.map { it.id })
        assertEquals(listOf("d1"), usable[0].devices.map { it.id })
        assertEquals(listOf("switch_1"), usable[0].devices[0].functions.filter(::actionable).map { it.code })
    }
}
