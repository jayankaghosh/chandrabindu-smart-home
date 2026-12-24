package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class DrivePlacesTest {
    @Test fun whatChangedHereMeanwhileStays() {
        val got = DrivePlaces.news(mapOf("a" to "1", "b" to "1"), mapOf("a" to "1", "b" to "2", "d" to "4"), mapOf("a" to "9", "b" to "9", "c" to "9", "d" to "9"))
        assertEquals(mapOf("a" to "9", "c" to "9"), got)
        assertEquals(emptyMap<String, String>(), DrivePlaces.news(mapOf("a" to "1"), mapOf("a" to "1"), mapOf("a" to "1")))
    }

    @Test fun goesToTheHubAndBack() {
        val p = Places(mapOf("Films/a: b.mkv" to "1:2:3"), mapOf("Lost" to "1:2:3:Lost/e.mkv"))
        assertEquals(p, DrivePlaces.parse(JSONObject(DrivePlaces.json(p).toString())))
        assertEquals(Places(), DrivePlaces.parse(JSONObject("{}")))
    }

    @Test fun aFilmStartedOverIsKeptAsTheBeginning() {
        assertEquals("40000:100000:7", Resume.toKeep(40_000, 100_000, 7))
        assertEquals("0:100000:7", Resume.toKeep(9_000, 100_000, 7))
        val (pos, dur) = Resume.parse("0:100000:7")!!
        assertFalse(Resume.shouldOffer(pos, dur))
        assertFalse(Resume.watched(pos, dur))
    }
}
