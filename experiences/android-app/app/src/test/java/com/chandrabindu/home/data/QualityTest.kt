package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QualityTest {
    @Test fun parsesTheLiveEvent() {
        assertEquals(QualityNow("low", 191, 1000), Quality.parseNow(JSONObject("""{"type":"low","start":1000,"active":true,"voltage":190.6}""")))
        assertNull("the end of a problem", Quality.parseNow(JSONObject("""{"active":false}""")))
        assertNull(Quality.parseNow(null))
        assertNull("an unknown kind", Quality.parseNow(JSONObject("""{"type":"odd","start":1,"active":true,"voltage":1}""")))
    }

    @Test fun parsesTheRangeList() {
        val r = EnergyResponse.parse(JSONObject("""{"report":null,"hubDown":[],"quality":[{"type":"sag","start":10,"end":12,"extremeV":180.4}]}"""))
        assertEquals(listOf(QualityEvent("sag", 10, 12, 180.4)), r.quality)
        assertNull("older hubs", EnergyResponse.parse(JSONObject("""{"report":null}""")).quality)
    }

    @Test fun labelsAndDurations() {
        assertEquals("Voltage dip", Quality.bannerLabel("sag"))
        assertEquals("Sudden dip", Quality.listLabel("sag"))
        assertEquals("High voltage", Quality.listLabel("high"))
        assertEquals("1 s", Quality.lasted(200))
        assertEquals("45 s", Quality.lasted(45_000))
        assertEquals("12 min", Quality.lasted(12 * 60_000))
        assertEquals("1 h 5 m", Quality.lasted(65 * 60_000))
    }

    @Test fun limitsAreCheckedLikeTheHub() {
        assertNull(Quality.problem(mapOf("lowV" to "200", "highV" to "250", "minSec" to "10", "sagV" to "20")))
        assertEquals("lowV must be between 150 and 229", Quality.problem(mapOf("lowV" to "230", "highV" to "250", "minSec" to "10", "sagV" to "20")))
        assertEquals("sagV must be between 5 and 100", Quality.problem(mapOf("lowV" to "200", "highV" to "250", "minSec" to "10", "sagV" to "")))
        assertEquals(QualityLimits(200, 250, 10, 20), Quality.parseLimits(JSONObject("""{"lowV":200,"highV":250,"minSec":10,"sagV":20}""")))
    }

    @Test fun aVoltageProblemNotifiesOnceWhenItStartsAndClearsWhenItEnds() {
        val d = AlertDecider()
        val base = HomeState(phase = Phase.READY, session = StoredSession("t", "joy", "user"), live = true, houseName = "Chandrabindu")
        val low = QualityNow("low", 190, 1000)
        assertTrue("a problem already running at the first live state is the baseline", d.update(base.copy(quality = low)).isEmpty())
        assertTrue("the same problem with a new reading", d.update(base.copy(quality = low.copy(voltage = 188))).isEmpty())
        assertEquals(listOf(Alert.VoltageClear), d.update(base))
        assertEquals(listOf(Alert.Voltage("Chandrabindu", QualityNow("sag", 180, 5000))), d.update(base.copy(quality = QualityNow("sag", 180, 5000))))
        assertTrue("a dropped stream keeps the baseline", d.update(base.copy(live = false, quality = null)).isEmpty())
        assertTrue("so a reconnect can't repeat it", d.update(base.copy(quality = QualityNow("sag", 179, 5000))).isEmpty())
    }
}
