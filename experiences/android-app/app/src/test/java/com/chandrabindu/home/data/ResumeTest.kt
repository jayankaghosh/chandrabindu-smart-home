package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ResumeTest {
    @Test fun offersPartWayThrough() = assertTrue(Resume.shouldOffer(30_000, 600_000))
    @Test fun notNearTheStart() = assertFalse(Resume.shouldOffer(10_000, 600_000))
    @Test fun notNearTheEnd() = assertFalse(Resume.shouldOffer(590_000, 600_000))
    @Test fun notWithoutADuration() = assertFalse(Resume.shouldOffer(60_000, 0))

    @Test fun savedRoundTrips() {
        assertEquals(41_000L to 600_000L, Resume.parse(Resume.format(41_000, 600_000)))
        assertNull(Resume.parse("junk"))
        assertNull(Resume.parse(null))
    }

    @Test fun clock() {
        assertEquals("41:20", Resume.clock(2_480_000))
        assertEquals("0:05", Resume.clock(5_000))
        assertEquals("1:02:03", Resume.clock(3_723_000))
    }

    @Test fun tapSeeksTenSeconds() = assertEquals(10_000L, TvSeek.step(0))

    @Test fun holdSeeksThirtySecondsEveryFewRepeats() {
        assertEquals(0L, TvSeek.step(1))
        assertEquals(30_000L, TvSeek.step(TvSeek.HOLD_EVERY))
        assertEquals(0L, TvSeek.step(TvSeek.HOLD_EVERY + 1))
    }

    @Test fun seekStaysInsideTheFile() {
        assertEquals(0L, TvSeek.target(5_000, 600_000, -10_000))
        assertEquals(600_000L, TvSeek.target(595_000, 600_000, 30_000))
        assertEquals(40_000L, TvSeek.target(10_000, 0, 30_000))
    }

    private fun e(name: String) = DriveEntry("f/$name", name, "f", "joy", kindOf(name, false), 1, 0)

    @Test fun nextImageSkipsOtherFilesAndStopsAtTheEnds() {
        val list = listOf(e("a.jpg"), e("b.mp4"), e("c.png"), e("d.txt"))
        assertEquals("f/c.png", DriveNav.neighbour(list, "f/a.jpg", 1)?.path)
        assertEquals("f/a.jpg", DriveNav.neighbour(list, "f/c.png", -1)?.path)
        assertNull(DriveNav.neighbour(list, "f/c.png", 1))
        assertNull(DriveNav.neighbour(list, "f/a.jpg", -1))
    }
}
