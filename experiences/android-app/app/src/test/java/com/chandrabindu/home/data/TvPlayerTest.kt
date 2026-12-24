package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TvPlayerTest {
    private fun panel(id: String, vararg fns: DeviceFunction, bluetooth: Boolean = false) = UiDevice(id, id, null, bluetooth, fns.toList())
    private fun room(id: String, vararg d: UiDevice, locked: Boolean = false) = Room(id, id, d.toList(), locked = locked, unlocked = false)

    private val lounge = room(
        "lounge",
        panel("d1", fn("switch_1"), fn("fan_speed", "Enum", range = listOf("0", "50")), fn("switch_2", protected = true), fn("switch_3", superProtected = true), fn("child_lock")),
        panel("bt", fn("switch_1"), bluetooth = true),
    )
    private val kitchen = room("kitchen", panel("d2", fn("switch_1"), fn("switch_2"), fn("switch_3", protected = true)))
    private val study = room("study", panel("d3", fn("switch_1")), locked = true)
    private val house = HomeState(
        rooms = listOf(lounge, kitchen, study, room("empty")),
        favourites = listOf(Favourite("d2", "switch_2"), Favourite("d1", "switch_1"), Favourite("d3", "switch_1"), Favourite("d2", "switch_3")),
    )
    private fun ids(l: List<ControlRef>) = l.map { it.id }

    @Test fun lightsAreTheRoomsOwnThenFavouritesFromOtherRooms() {
        val l = TvLights.of(house, "lounge")
        assertEquals("lounge", l.room?.id)
        assertEquals(listOf("d1::switch_1", "d1::fan_speed"), ids(l.here))
        assertEquals(listOf("d2::switch_2"), ids(l.favourites))
    }

    @Test fun withoutARoomOnlyFavouritesAreOffered() {
        for (id in listOf(null, "gone", "study")) {
            val l = TvLights.of(house, id)
            assertNull(l.room)
            assertTrue(l.here.isEmpty())
            assertEquals(listOf("d2::switch_2", "d1::switch_1"), ids(l.favourites))
        }
    }

    @Test fun aLockedOrEmptyRoomCannotBePicked() = assertEquals(listOf("lounge", "kitchen"), TvLights.rooms(house).map { it.id })

    @Test fun tracksAreNamedByLanguageNotByTheirOwnTitle() {
        assertEquals(
            listOf("English", "English, commentary", "English 2", "French (SDH)", "Spanish (forced)", "Track 6"),
            TrackNames.of(listOf("en" to "DTS @ 1.5 mbps", "en" to "Commentary by the cast", "en" to null, "fr" to "SDH", "es" to "Forced", null to null)),
        )
        assertEquals(listOf("Track 1", "Track 2"), TrackNames.of(listOf("und" to null, "und" to "x")))
    }

    @Test fun aFinishedFilmStaysSavedSoItShowsAsWatched() {
        assertFalse(Resume.keeps(29_999))
        assertTrue(Resume.keeps(30_000))
        assertTrue(Resume.watched(1_190_000, 1_200_000))
        assertFalse(Resume.watched(600_000, 1_200_000))
        assertFalse("too short to say", Resume.watched(10_000, 10_000))
        assertFalse(Resume.watched(40_000, 0))
    }

    @Test fun tapsInARowAddUp() {
        val a = SeekRun.after(null, 10_000, 1_000)
        val b = SeekRun.after(a, 10_000, 1_800)
        assertEquals("+20 s", b.text)
        assertEquals("a pause starts afresh", "+10 s", SeekRun.after(b, 10_000, 2_800).text)
        assertEquals("so does the other way", "−10 s", SeekRun.after(b, -10_000, 1_900).text)
    }

    @Test fun anEpisodeIsSpelledOut() {
        val e = DriveEntry("a", "a", "", "joy", DriveKind.VIDEO, 1, 0)
        assertEquals("Season 1, episode 2", Episode(1, 2, "Pilot", e).long)
        assertEquals("Special 3", Episode(0, 3, null, e).long)
    }

    @Test fun `a decoder that dies mid film is started again, but not over and over`() {
        assertTrue(Trouble.mends(4003, opened = true, lately = 0))
        // The picture and the sound can each fail on their own.
        assertTrue(Trouble.mends(4003, opened = true, lately = 2))
        assertFalse(Trouble.mends(4003, opened = true, lately = 3))
        assertFalse(Trouble.mends(4003, opened = false, lately = 0))
        assertFalse(Trouble.mends(2001, opened = true, lately = 0))
    }

    @Test fun `only a film that never opened is called unplayable`() {
        assertEquals(Trouble.FORMAT, Trouble.of(4003, opened = false))
        assertEquals(Trouble.FORMAT, Trouble.of(3003, opened = false))
        assertEquals(Trouble.OTHER, Trouble.of(4003, opened = true))
        assertEquals(Trouble.HUB, Trouble.of(2001, opened = true))
        assertEquals(Trouble.HUB, Trouble.of(2002, opened = false))
        assertEquals(Trouble.OTHER, Trouble.of(2004, opened = false))
    }

    @Test fun `a plug offers only its switch`() {
        val plug = UiDevice("p", "p", "cz", false, listOf(fn("switch_1"), fn("countdown_1", "Integer")), plug = true)
        assertEquals(listOf("switch_1"), TvLights.of(HomeState(rooms = listOf(room("den", plug))), "den").here.map { it.fn.code })
    }
}
