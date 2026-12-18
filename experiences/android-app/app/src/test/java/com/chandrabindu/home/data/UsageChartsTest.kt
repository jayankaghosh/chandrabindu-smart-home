package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UsageChartsTest {
    private val report = """"isMains":true,"recordingSince":null,"cuts":[],
        "cycle":{"start":"2026-12-01","end":"2026-12-31","units":1,"projectedUnits":2,"bill":{},"projectedBill":{}}"""

    @Test fun rangeDecodesSeriesAndPower() {
        val e = EnergyResponse.parse(
            JSONObject(
                """{"report":{$report,"range":{"from":0,"to":100,"days":[],"units":0,"bill":{},
                "series":[{"at":10,"w":400,"maxW":900,"v":231,"minV":226,"maxV":238},{"at":20,"w":0,"maxW":0,"v":null,"minV":null,"maxV":null}],
                "power":{"gridSec":3000,"batterySec":600,"cuts":[{"start":50,"end":null,"minutes":12},{"start":30,"end":40,"minutes":3}],"longestMin":12}}},
                "hubDown":[{"down":5,"up":9,"back":10,"minutes":42}]}""",
            ),
        )
        val r = e.report!!.range!!
        assertEquals(listOf(EnergyReport.Sample(10, 400.0, 900.0, 231.0, 226.0, 238.0), EnergyReport.Sample(20, 0.0, 0.0, null, null, null)), r.series)
        val p = r.power!!
        assertEquals(3000L, p.gridSec)
        assertEquals(600L, p.batterySec)
        assertEquals(12, p.longestMin)
        assertEquals(EnergyReport.RangeCut(50, null, 12), p.cuts[0])
        assertEquals(EnergyReport.RangeCut(30, 40, 3), p.cuts[1])
        assertEquals(listOf(HubOutage(5, 9, 10, 42)), e.hubDown)
    }

    @Test fun anOlderHubLeavesTheNewPartsOut() {
        val e = EnergyResponse.parse(JSONObject("""{"report":{$report,"range":{"from":0,"to":100,"days":[],"units":0,"bill":{}}}}"""))
        val r = e.report!!.range!!
        assertNull(r.series)
        assertNull(r.power)
        assertNull("no hubDown field: hide the card", e.hubDown)
        assertNull(EnergyResponse.parse(JSONObject("""{"report":null,"hubDown":null}""")).hubDown)
    }

    @Test fun hubDowntimeShowsWithoutAPlugAndWhenEmpty() {
        val e = EnergyResponse.parse(JSONObject("""{"report":null,"hubDown":[]}"""))
        assertNull(e.report)
        assertEquals(emptyList<HubOutage>(), e.hubDown)
    }

    @Test fun cutStripPositionsAreFractionsOfTheRange() {
        val cuts = listOf(
            EnergyReport.RangeCut(750, null, 0), // still out: runs to the end
            EnergyReport.RangeCut(200, 300, 0),
            EnergyReport.RangeCut(-100, 50, 0), // began before the range: clamped
        )
        val s = Energy.stripSpans(0, 1000, cuts)
        assertEquals(listOf(0.75f to 1f, 0.2f to 0.3f, 0f to 0.05f), s)
        assertTrue(Energy.stripSpans(0, 0, cuts).isEmpty())
    }

    @Test fun voltageAxisIsZoomedToTheDataInFives() {
        assertEquals(220.0 to 245.0, Energy.voltAxis(listOf(226.0, null, 238.0, 231.0)))
        assertEquals("a round reading still gets room", 225.0 to 240.0, Energy.voltAxis(listOf(230.0, 235.0)))
        assertNull(Energy.voltAxis(listOf(null, null)))
    }

    @Test fun niceMaxRoundsUpToAFriendlyTop() {
        assertEquals(1.0, Energy.niceMax(0.0), 0.0)
        assertEquals(1000.0, Energy.niceMax(910.0), 0.0)
        assertEquals(250.0, Energy.niceMax(210.0), 0.0)
        assertEquals(5.0, Energy.niceMax(4.2), 0.0)
    }

    private fun ctl(code: String, onMs: Long, toggles: Int = 1) = UsageControl(code, code.uppercase(), false, onMs, 0, toggles, true)

    @Test fun topSwitchesAreTheEightLongestOn() {
        val rooms = listOf(
            UsageRoom("k", "Kitchen", listOf(UsageDevice("d1", "Panel", (1..6).map { ctl("s$it", it * 1000L) }))),
            UsageRoom("h", "Hall", listOf(UsageDevice("d2", "Board", listOf(ctl("fan", 50_000, 4), ctl("off", 0), ctl("lamp", 2500), ctl("tv", 7000))))),
        )
        val top = Energy.topSwitches(rooms)
        assertEquals(8, top.size)
        assertEquals(Energy.TopSwitch("d2:fan", "Hall · Board · FAN", 50_000, 4), top[0])
        assertEquals("d2:tv", top[1].key)
        assertTrue("never-on switches are left out", top.none { it.key == "d2:off" })
        assertEquals(listOf(50_000L, 7000, 6000, 5000, 4000, 3000, 2500, 2000), top.map { it.onMs })
    }
}
