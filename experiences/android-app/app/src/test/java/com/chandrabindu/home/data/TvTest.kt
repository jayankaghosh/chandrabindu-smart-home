package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TvTest {
    @Test fun aTvsOwnScreensaverTimesWinOverTheHouses() {
        val house = com.chandrabindu.home.ui.sleek.ScreensaverConfig(idleSec = 10, imageSec = 120)
        assertEquals(house, house.with(null, null))
        assertEquals(house.copy(idleSec = 300), house.with(300, null))
        assertEquals(house.copy(imageSec = 30), house.with(null, 30))
    }

    // region Detection

    @Test fun televisionUiModeIsTv() = assertTrue(Tv.decide(uiModeTelevision = true, leanback = false, fireTv = false))
    @Test fun leanbackFeatureIsTv() = assertTrue(Tv.decide(uiModeTelevision = false, leanback = true, fireTv = false))
    @Test fun fireTvFeatureIsTv() = assertTrue(Tv.decide(uiModeTelevision = false, leanback = false, fireTv = true))
    @Test fun phoneIsNotTv() = assertFalse(Tv.decide(uiModeTelevision = false, leanback = false, fireTv = false))

    // endregion

    // region Select key: tap toggles, hold opens the menu

    @Test fun shortPressClicks() {
        val k = TvKeys.Select()
        assertEquals(TvKeys.Act.NONE, k.down(0))
        assertEquals(TvKeys.Act.CLICK, k.up())
    }

    @Test fun holdOpensMenuOnceAndReleaseDoesNotClick() {
        val k = TvKeys.Select()
        k.down(0)
        assertEquals(TvKeys.Act.MENU, k.down(1))
        assertEquals(TvKeys.Act.NONE, k.down(2))
        assertEquals(TvKeys.Act.NONE, k.up())
    }

    @Test fun releaseWithoutPressDoesNothing() {
        // The key that woke the screensaver, or focus arriving mid-press.
        assertEquals(TvKeys.Act.NONE, TvKeys.Select().up())
    }

    @Test fun nextPressAfterMenuClicksAgain() {
        val k = TvKeys.Select()
        k.down(0); k.down(1); k.up()
        k.down(0)
        assertEquals(TvKeys.Act.CLICK, k.up())
    }

    // endregion

    // region Grid columns

    @Test fun columnsFitTheWidth() {
        assertEquals(3, TvKeys.columns(widthDp = 640f, tileDp = 200f, gapDp = 16f))
        assertEquals(1, TvKeys.columns(widthDp = 120f, tileDp = 200f, gapDp = 16f))
        assertEquals(4, TvKeys.columns(widthDp = 848f, tileDp = 200f, gapDp = 16f))
    }

    // endregion

    // region Stepping fans and dimmers with left / right

    private val fan = DeviceFunction("fan_speed", "Fan", "Enum", listOf("0", "25", "50", "75", "100"), null, null, null, null, false, false)
    private val dimmer = DeviceFunction("bright", "Dimmer", "Integer", emptyList(), 10.0, 1000.0, 1.0, null, false, false)

    @Test fun fanStepsUpAndDown() {
        assertEquals(JsonValue.Str("50"), TvStep.next(fan, JsonValue.Str("25"), +1))
        assertEquals(JsonValue.Str("0"), TvStep.next(fan, JsonValue.Str("25"), -1))
    }

    @Test fun fanAtTheEndLetsFocusMove() {
        assertNull(TvStep.next(fan, JsonValue.Str("100"), +1))
        assertNull(TvStep.next(fan, JsonValue.Str("0"), -1))
    }

    @Test fun unknownFanValueStartsFromOff() {
        assertEquals(JsonValue.Str("25"), TvStep.next(fan, null, +1))
        assertNull(TvStep.next(fan, null, -1))
    }

    @Test fun dimmerStepsATenthOfItsRange() {
        assertEquals(JsonValue.Num(599.0), TvStep.next(dimmer, JsonValue.Num(500.0), +1))
        assertEquals(JsonValue.Num(401.0), TvStep.next(dimmer, JsonValue.Num(500.0), -1))
    }

    @Test fun dimmerClampsThenStops() {
        assertEquals(JsonValue.Num(1000.0), TvStep.next(dimmer, JsonValue.Num(950.0), +1))
        assertNull(TvStep.next(dimmer, JsonValue.Num(1000.0), +1))
        assertEquals(JsonValue.Num(10.0), TvStep.next(dimmer, JsonValue.Num(50.0), -1))
        assertNull(TvStep.next(dimmer, JsonValue.Num(10.0), -1))
    }

    @Test fun dimmerStepRespectsItsGrid() {
        val coarse = dimmer.copy(min = 0.0, max = 100.0, step = 5.0)
        assertEquals(JsonValue.Num(10.0), TvStep.next(coarse, JsonValue.Num(0.0), +1))
        assertEquals(JsonValue.Num(15.0), TvStep.next(coarse, JsonValue.Num(7.0), +1))
    }

    @Test fun switchesDoNotStep() = assertNull(TvStep.next(fan.copy(type = "Boolean", range = emptyList()), JsonValue.Bool(true), +1))

    // endregion

    // region Pairing code sign-in

    @Test fun codeKeepsSixDigits() {
        assertEquals("012345", Pairing.clean(" 012-345 9"))
        assertEquals("12", Pairing.clean("1a2"))
    }

    @Test fun onlyFullCodesAreReady() {
        assertTrue(Pairing.ready("000123"))
        assertFalse(Pairing.ready("12345"))
    }

    @Test fun requestCarriesTheCodeAndClient() {
        val body = Pairing.body("123456")
        assertEquals("123456", body.getString("code"))
        assertEquals("android-tv", body.getString("client"))
    }

    @Test fun errorsReadPlainly() {
        assertEquals("That code didn't work. Codes last 5 minutes and work once; make a new one.", Pairing.error(401, "Invalid or expired pairing code"))
        assertEquals("Too many attempts. Wait a minute and try again.", Pairing.error(429, "Too many attempts. Wait a minute and try again."))
        assertEquals("This hub doesn't take pairing codes from a TV yet. Update the hub first.", Pairing.error(503, "Device pairing is not configured on the server."))
        assertEquals("This hub doesn't take pairing codes from a TV yet. Update the hub first.", Pairing.error(403, "Forbidden"))
        assertEquals("Boom", Pairing.error(500, "Boom"))
    }

    @Test fun aScannedQrGivesItsRequestAndNothingElseDoes() {
        val id = "Ab3_-".repeat(4) + "xy"
        assertEquals(id, LinkQr.idIn("http://192.168.68.68/link/$id"))
        assertEquals(id, LinkQr.idIn("chandrabindu://link/$id"))
        assertEquals(null, LinkQr.idIn("http://192.168.68.68/link/$id/more"))
        assertEquals(null, LinkQr.idIn("http://192.168.68.68/rooms"))
        assertEquals(null, LinkQr.idIn("WIFI:S:home;T:WPA;P:secret;;"))
        assertEquals(null, LinkQr.idIn(null))
    }

    @Test fun qrRowsComeFromTheHubsAnswer() {
        assertEquals(listOf("10", "01"), LinkQr.rows(org.json.JSONObject("""{"qr":["10","01"]}""")))
        assertEquals(null, LinkQr.rows(org.json.JSONObject("{}")))
    }

    // endregion

    // region Launcher sides and Back

    @Test fun driveNoteSaysWhyDriveCantBePicked() {
        assertEquals("Checking the drive", TvSides.driveNote(null))
        assertEquals("The drive isn't set up on this hub", TvSides.driveNote(false))
        assertEquals("Films and series", TvSides.driveNote(true))
        assertEquals("Films, series and your files", TvSides.driveNote(true, phone = true))
    }

    @Test fun homeBackGoesContentRailHomeLauncher() {
        assertEquals(TvSides.HomeBack.TO_RAIL, TvSides.homeBack(railFocused = false, atHome = false))
        assertEquals(TvSides.HomeBack.TO_RAIL, TvSides.homeBack(railFocused = false, atHome = true))
        assertEquals(TvSides.HomeBack.TO_HOME_VIEW, TvSides.homeBack(railFocused = true, atHome = false))
        assertEquals(TvSides.HomeBack.TO_LAUNCHER, TvSides.homeBack(railFocused = true, atHome = true))
    }

    @Test fun driveBackGoesHomeThenMenuThenLauncher() {
        for (inMenu in listOf(false, true)) assertEquals(TvSides.DriveBack.TO_DRIVE_HOME, TvSides.driveBack(menuFocused = inMenu, atHome = false))
        assertEquals(TvSides.DriveBack.TO_MENU, TvSides.driveBack(menuFocused = false, atHome = true))
        assertEquals(TvSides.DriveBack.TO_LAUNCHER, TvSides.driveBack(menuFocused = true, atHome = true))
    }

    // endregion

    @Test
    fun gamesStayOnTheirOwnPage() {
        val hub = "http://192.168.68.68"
        for (u in listOf("/games", "/games?g=liar", "/games?g=liar&how", "/games#x", "/games/")) assertTrue(u, TvSides.inGames(hub + u, hub))
        for (u in listOf("/", "/login?next=/games", "/gamesroom", "/home")) assertFalse(u, TvSides.inGames(hub + u, hub))
        assertFalse(TvSides.inGames("$hub.example.com/games", hub))
    }
}
