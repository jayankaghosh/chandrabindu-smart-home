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

    @Test fun aFilmThatCannotSeekRefusesAJumpOnlyOnceThatIsKnown() {
        assertTrue(TvSeek.refuses(loaded = true, seekable = false))
        assertFalse(TvSeek.refuses(loaded = true, seekable = true))
        assertFalse(TvSeek.refuses(loaded = false, seekable = false))
    }

    @Test fun aRefusedResumeKeepsTheSavedPlaceUntilTheFilmPassesIt() {
        assertFalse(Resume.counts(posMs = 5_000, resumedMs = 600_000, refuses = true))
        assertTrue(Resume.counts(posMs = 600_000, resumedMs = 600_000, refuses = true))
        // Started over, or a film that can seek: every place counts.
        assertTrue(Resume.counts(posMs = 5_000, resumedMs = 0, refuses = true))
        assertTrue(Resume.counts(posMs = 5_000, resumedMs = 600_000, refuses = false))
    }

    @Test fun theBoxTakesBothHalvesOfBackWhileTheFocusIsInsideAndStepsBackOnRelease() {
        assertEquals(TvBack.TAKE, TvBack.key(inside = true, up = false, canceled = false))
        assertEquals(TvBack.STEP, TvBack.key(inside = true, up = true, canceled = false))
        assertEquals(TvBack.TAKE, TvBack.key(inside = true, up = true, canceled = true))
        for (up in listOf(false, true)) assertEquals(TvBack.LEAVE, TvBack.key(inside = false, up = up, canceled = false))
    }

    @Test fun eachPersonHasTheirOwnPlaces() {
        val all = mapOf(Resume.key("h", "joy", "f/a|b.mkv") to "1:2:3", Resume.key("h", "ann", "f/a|b.mkv") to "4:5:6", Resume.key("h2", "joy", "c.mkv") to "7:8:9")
        assertEquals(mapOf("f/a|b.mkv" to "1:2:3"), Resume.of(all, "h", "joy"))
        assertEquals(mapOf("f/a|b.mkv" to "4:5:6"), Resume.of(all, "h", "ann"))
        assertEquals(emptyMap<String, String>(), Resume.of(all, "h", "jo"))
    }

    @Test fun placesFromBeforeGoToWhoeverOpensTheDriveFirstAndNeverOverNewerOnes() {
        val now = mapOf(Resume.key("h", "joy", "a.mkv") to "9:9:9")
        assertEquals(mapOf("h|joy|b.mkv" to "4:5:6"), Resume.adopted(mapOf("a.mkv" to "1:2:3", "b.mkv" to "4:5:6"), now, "h", "joy"))
    }

    @Test fun timeLeft() {
        assertEquals("28 min left", Resume.timeLeft(600_000, 2_280_000))
        assertEquals("1 h 2 min left", Resume.timeLeft(0, 62 * 60_000))
        assertEquals("1 min left", Resume.timeLeft(59_990, 60_000))
    }
}
