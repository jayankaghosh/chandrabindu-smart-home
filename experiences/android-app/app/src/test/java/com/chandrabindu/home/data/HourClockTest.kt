package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Calendar

class HourClockTest {
    private fun at(h: Int, m: Int) = Calendar.getInstance().apply { set(2026, 11, 25, h, m, 0) }.timeInMillis

    @Test
    fun followsTheHubsChoice() {
        HourClock.h24 = Parse.rooms(JSONObject("""{"rooms":[],"timeFormat":"24"}""")).hours24
        assertEquals("18:30", HourClock.time(at(18, 30)))
        assertEquals("00:05", HourClock.time(at(0, 5)))
        // An older hub says nothing.
        HourClock.h24 = Parse.rooms(JSONObject("""{"rooms":[]}""")).hours24
        assertEquals("6:30 pm", HourClock.time(at(18, 30)).lowercase())
        assertEquals("12:05 am", HourClock.time(at(0, 5)).lowercase())
    }
}
