package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SettingsLogicTest {
    @Test fun nobodyManagesThemselvesOrTheSuperAdmin() {
        assertFalse(SettingsLogic.canManage("Priya", "priya"))
        assertFalse(SettingsLogic.canManage("Admin", "priya"))
        assertTrue(SettingsLogic.canManage("ravi", "priya"))
        // The super admin manages everyone else.
        assertTrue(SettingsLogic.canManage("ravi", "admin"))
    }

    @Test fun usersAreRead() {
        val (users, me) = SettingsLogic.users(JSONObject("""{"users":[{"username":"ravi","role":"admin","twoFactor":true},{"username":"mia"}],"me":"admin"}"""))
        assertEquals(listOf(HubUser("ravi", "admin", true), HubUser("mia", "user", false)), users)
        assertEquals("admin", me)
    }

    @Test fun theLiveRoleReplacesTheStoredOne() {
        val s = StoredSession("t", "Ravi", "user")
        assertEquals(s.copy(role = "admin"), SettingsLogic.liveRole(s, JSONObject("""{"me":{"username":"ravi","role":"admin"}}""")))
        assertNull(SettingsLogic.liveRole(s, JSONObject("""{"me":{"username":"ravi","role":"user"}}""")))
        assertNull(SettingsLogic.liveRole(s, JSONObject("""{"me":{"username":"mia","role":"admin"}}""")))
        assertNull(SettingsLogic.liveRole(s, JSONObject("""{"rooms":[]}""")))
        assertNull(SettingsLogic.liveRole(null, JSONObject("""{"me":{"username":"ravi","role":"admin"}}""")))
    }

    @Test fun locationBody() {
        assertEquals(true, SettingsLogic.locationBody(" ", "")!!.getBoolean("clear"))
        val b = SettingsLogic.locationBody("12.97", "77.59")!!
        assertEquals(12.97, b.getDouble("lat"), 0.0)
        assertEquals(77.59, b.getDouble("lng"), 0.0)
        assertNull(SettingsLogic.locationBody("91", "0"))
        assertNull(SettingsLogic.locationBody("12", ""))
        assertNull(SettingsLogic.locationBody("x", "1"))
    }

    @Test fun goodnightRowsFollowTheSavedOrderWithNewRoomsLast() {
        val d = UiDevice("d", "D", null, false, emptyList())
        fun room(id: String, devices: Boolean = true) = Room(id, id, if (devices) listOf(d) else emptyList(), false, false)
        val rows = SettingsLogic.goodnightRows(listOf(room("a"), room("b"), room("empty", false), room("c"), room("new")), listOf("c", "gone", "a"))
        assertEquals(listOf("c", "a", "b", "new"), rows.map { it.id })
    }

    @Test fun lifelineLabel() {
        val opts = mapOf("d1::switch_1" to "Hall · Panel · Router")
        assertEquals("Not set yet", SettingsLogic.lifelineLabel(JSONObject("""{"configured":false,"value":null}"""), opts))
        assertEquals("Main switch is not a smart switch", SettingsLogic.lifelineLabel(JSONObject("""{"configured":true,"value":{"none":true}}"""), opts))
        assertEquals("Hall · Panel · Router", SettingsLogic.lifelineLabel(JSONObject("""{"configured":true,"value":{"deviceId":"d1","code":"switch_1"}}"""), opts))
        assertEquals("A switch that is no longer in the catalog", SettingsLogic.lifelineLabel(JSONObject("""{"configured":true,"value":{"deviceId":"x","code":"y"}}"""), opts))
    }

    @Test fun pairingCountdown() {
        assertEquals(90, SettingsLogic.remaining(100_000.0, 10_000))
        assertEquals(1, SettingsLogic.remaining(100_000.0, 99_500))
        assertEquals(0, SettingsLogic.remaining(100_000.0, 200_000))
        assertEquals("1:30", SettingsLogic.mmss(90))
        assertEquals("0:05", SettingsLogic.mmss(5))
    }

    @Test fun keysReadInGroupsOfFour() {
        assertEquals("ABCD EFGH IJ", SettingsLogic.chunked("ABCDEFGHIJ"))
    }

    @Test fun dataUrlPngIsDecoded() {
        assertEquals(listOf<Byte>(1, 2, 3), SettingsLogic.dataUrlBytes("data:image/png;base64,AQID")!!.toList())
        assertNull(SettingsLogic.dataUrlBytes("https://example.com/a.png"))
    }

    @Test fun qrSvgRunsAreRead() {
        // The shape the hub's qrcode package writes: a background path, then one stroke path of runs.
        val svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 5" shape-rendering="crispEdges"><path fill="#ffffff" d="M0 0h5v5H0z"/><path stroke="#000000" d="M1 1.5h3M1 2.5h1m1 0h1M1 3.5h3"/></svg>"""
        val qr = QrSvg.parse(svg)!!
        assertEquals(5, qr.size)
        assertEquals(listOf(listOf(1, 1, 3), listOf(1, 2, 1), listOf(3, 2, 1), listOf(1, 3, 3)), qr.runs.map { it.toList() })
        assertNull(QrSvg.parse("<svg></svg>"))
    }
}
