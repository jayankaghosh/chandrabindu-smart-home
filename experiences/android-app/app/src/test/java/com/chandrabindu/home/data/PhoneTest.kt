package com.chandrabindu.home.data

import com.chandrabindu.home.ui.sleek.accountPanels
import com.chandrabindu.home.ui.sleek.housePanels
import com.chandrabindu.home.ui.sleek.hubPanels
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PhoneTest {
    // region The start screen

    @Test fun aPlainLaunchAsksWhichSide() {
        val action = LaunchAction.of("android.intent.action.MAIN", null)
        assertNull(action)
        assertNull(PhoneSides.after(null, action))
        assertEquals(TvSides.Side.DRIVE, PhoneSides.after(TvSides.Side.DRIVE, action))
    }

    @Test fun openedFromANotificationOrTileSkipsTheStartScreenOnly() {
        val action = LaunchAction.of(null, null)
        assertEquals(LaunchAction.Open, action)
        assertEquals(TvSides.Side.HOME, PhoneSides.after(null, action))
        assertEquals(TvSides.Side.DRIVE, PhoneSides.after(TvSides.Side.DRIVE, action))
    }

    @Test fun aShortcutAlwaysGoesToHomeControl() {
        val run = LaunchAction.of(LaunchAction.RUN_ROUTINE, "r1")
        assertEquals(LaunchAction.RunRoutine("r1"), run)
        assertEquals(TvSides.Side.HOME, PhoneSides.after(TvSides.Side.DRIVE, run))
        assertEquals(TvSides.Side.HOME, PhoneSides.after(null, LaunchAction.of(LaunchAction.ALL_OFF, null)))
    }

    // endregion

    // region Touches on a film

    @Test fun doubleTapSkipsOnTheSidesOnly() {
        assertEquals(-1, FilmTouch.side(100f, 1000f))
        assertEquals(0, FilmTouch.side(500f, 1000f))
        assertEquals(1, FilmTouch.side(900f, 1000f))
    }

    @Test fun holdingTheLeftGoesBackTwoSecondsASecondAndStopsAtTheStart() {
        assertEquals(60_000L, FilmTouch.rewindTo(60_000, 0))
        assertEquals(57_000L, FilmTouch.rewindTo(60_000, 1_500))
        assertEquals(0L, FilmTouch.rewindTo(60_000, 30_000))
        assertEquals(0L, FilmTouch.rewindTo(60_000, 45_000))
    }

    @Test fun theLineCoversTheWholeFilmAndNoMore() {
        val dur = 7_200_000L
        assertEquals(0L, FilmTouch.placeAt(-20f, 1000f, dur))
        assertEquals(dur / 2, FilmTouch.placeAt(500f, 1000f, dur))
        assertEquals(dur, FilmTouch.placeAt(1100f, 1000f, dur))
        assertEquals(0L, FilmTouch.placeAt(10f, 0f, dur))
    }

    // endregion

    // region Settings

    @Test fun everyPanelIsInExactlyOneGroup() {
        val panels = (accountPanels + housePanels + hubPanels).map { it.key }
        assertEquals(panels.sorted(), SettingsGroup.entries.flatMap { it.panels }.sorted())
    }

    @Test fun standardUsersSeeNoAdminGroup() {
        val seen = SettingsGroup.visible(isAdmin = false)
        assertEquals(listOf(SettingsGroup.PHONE, SettingsGroup.ACCOUNT), seen)
        assertEquals(accountPanels.map { it.key }.toSet(), seen.flatMap { it.panels }.toSet())
        assertTrue(SettingsGroup.visible(isAdmin = true).containsAll(SettingsGroup.entries))
    }

    // endregion
}
