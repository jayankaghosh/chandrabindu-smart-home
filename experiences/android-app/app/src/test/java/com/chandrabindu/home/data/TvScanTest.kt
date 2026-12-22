package com.chandrabindu.home.data

import com.chandrabindu.home.data.TvScan.Film
import com.chandrabindu.home.data.TvScan.View
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private const val HOUR = 3_600_000L
private const val RIGHT = 1L
private const val LEFT = 2L

class TvScanTest {
    private fun film(pos: Long = 600_000, dur: Long = 2 * HOUR, playing: Boolean = true) = { Film(pos, dur, playing) }

    /** Ticks every 50 ms over (from, to]; how many times scan mode began. */
    private fun TvScan.run(from: Long, to: Long, f: () -> Film = film()) = (from + 50..to step 50).count { tick(it, f) }

    /** Held right for 1.5 s, then let go. */
    private fun scanning(f: () -> Film = film()) = TvScan().apply {
        down(RIGHT, 1, 0, 0)
        run(0, 1_500, f)
        up(RIGHT)
    }

    @Test fun startsAt2xAndStepsUpTheLongerItIsHeld() =
        assertEquals(listOf(2, 2, 3, 3, 4, 4), listOf(0L, 1_999, 2_000, 4_999, 5_000, 60_000).map { TvScan.gear(it) })

    @Test fun speedScalesWithTheFilmButNeverCrawls() {
        assertEquals(288.0, TvScan.rate(4, 2 * HOUR), 0.0)
        assertEquals(60.0, TvScan.rate(2, 2 * HOUR), 0.0)
        assertEquals(listOf(4.0, 8.0, 16.0), listOf(2, 3, 4).map { TvScan.rate(it, 60_000) })
        assertEquals(4.0, TvScan.rate(2, 0), 0.0)
    }

    @Test fun crossesATwoHourFilmInWellUnderAMinute() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        s.run(0, 30_000, film(0))
        assertEquals(2 * HOUR - 3_000, s.view()!!.markerMs)
    }

    @Test fun aShortPressIsATapOnRelease() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        assertEquals(0, s.run(0, 450))
        assertTrue(s.up(RIGHT))
        assertNull(s.view())
    }

    @Test fun aHoldBeginsOnceWhetherTheKeyRepeatsOrNot() {
        for (repeats in listOf(false, true)) {
            val s = TvScan()
            s.down(RIGHT, 1, 0, 0)
            var began = 0
            for (t in 50L..2_500 step 50) {
                if (repeats) s.down(RIGHT, 1, (t / 50).toInt(), t)
                if (s.tick(t, film())) began++
            }
            assertEquals(1, began)
            // 39 ticks at 60 s a second, then one at 144.
            assertEquals(View(600_000, 724_200, 3, 1), s.view())
            assertFalse(s.up(RIGHT))
        }
    }

    @Test fun theOtherDirectionTakesOverAKeyWhoseReleaseNeverCame() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        s.down(LEFT, -1, 0, 100)
        assertFalse(s.up(RIGHT))
        assertTrue(s.up(LEFT))
    }

    @Test fun aFreshPressOfTheSameKeyMeansItsReleaseWasLost() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        s.run(0, 3_000)
        val at = s.view()!!.markerMs
        s.down(RIGHT, 1, 0, 3_050)
        assertNull(s.view()!!.gear)
        assertFalse(s.up(RIGHT))
        assertEquals(at + 10_000, s.view()!!.markerMs)
    }

    @Test fun aRepeatWithoutAFirstPressDoesNothing() {
        val s = TvScan()
        s.down(RIGHT, 1, 7, 0)
        assertFalse(s.holding)
        assertFalse(s.up(RIGHT))
    }

    @Test fun lettingGoStopsTheMarkerAndIsNeverATap() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        s.letGo()
        assertFalse(s.up(RIGHT))
        s.down(RIGHT, 1, 0, 1_000)
        s.run(1_000, 2_500)
        s.letGo()
        s.run(2_500, 5_000)
        assertEquals(View(600_000, 660_000, null, 1), s.view())
    }

    @Test fun releaseLeavesTheMarkerWhereItIs() {
        val s = scanning()
        s.run(1_500, 5_000)
        assertEquals(View(600_000, 660_000, null, 1), s.view())
        assertFalse(s.holding)
    }

    @Test fun aTapWhileScanningMovesTheMarkerAndNeverAsksForAJump() {
        val s = scanning()
        s.down(LEFT, -1, 0, 2_000)
        assertFalse(s.up(LEFT))
        assertEquals(650_000L, s.view()!!.markerMs)
    }

    @Test fun aSecondHoldRunsOnFromTheMarkerFrom2xWithoutBeginningAnew() {
        val s = scanning()
        s.down(LEFT, -1, 0, 2_000)
        assertEquals(0, s.run(2_000, 3_500, film(1, 1)))
        assertEquals(View(600_000, 600_000, 2, -1), s.view())
    }

    @Test fun staysBetweenTheStartAndJustBeforeTheEnd() {
        val s = TvScan()
        s.down(LEFT, -1, 0, 0)
        s.run(0, 5_000, film(5_000, 60_000))
        assertEquals(0L, s.view()!!.markerMs)
        s.up(LEFT)
        s.down(RIGHT, 1, 0, 6_000)
        s.run(6_000, 30_000)
        assertEquals(57_000L, s.view()!!.markerMs)
    }

    @Test fun aClipOf3SecondsOrLessKeepsTheMarkerAtTheStart() {
        for (dur in listOf(2_500L, 3_000L)) {
            val s = TvScan()
            s.down(RIGHT, 1, 0, 0)
            s.run(0, 5_000, film(1_000, dur))
            s.up(RIGHT)
            s.down(RIGHT, 1, 0, 6_000)
            s.up(RIGHT)
            assertEquals(0L, s.view()!!.markerMs)
        }
    }

    @Test fun aHoldWithAnUnknownDurationNeitherScansNorJumps() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        assertEquals(0, s.run(0, 5_000, film(1_000, 0)))
        assertFalse(s.active)
        assertFalse(s.up(RIGHT))
    }

    @Test fun aStalledAppDoesNotMakeTheMarkerLeap() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        s.run(0, 500)
        s.tick(60_000, film())
        // 200 ms at 4x, however late the tick.
        assertEquals(657_600L, s.view()!!.markerMs)
    }

    @Test fun endsOnceSayingWhereToGoAndWhetherTheFilmWasPlaying() {
        val s = scanning()
        assertEquals(TvScan.End(660_000, true), s.end())
        assertNull(s.end())
        assertFalse(scanning(film(playing = false)).end()!!.wasPlaying)
    }

    @Test fun aKeyStillDownWhenItEndsDoesNothingMoreUntilReleased() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        s.run(0, 1_000)
        s.end()
        s.down(RIGHT, 1, 5, 1_050)
        assertEquals(0, s.run(1_050, 3_000))
        assertFalse(s.up(RIGHT))
        s.down(RIGHT, 1, 0, 4_000)
        assertTrue(s.up(RIGHT))
    }

    @Test fun resetForgetsTheKeyAsWell() {
        val s = TvScan()
        s.down(RIGHT, 1, 0, 0)
        s.run(0, 1_000)
        s.reset()
        assertFalse(s.active || s.holding || s.up(RIGHT))
    }
}
