package com.chandrabindu.home.data

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneOffset

class PowerTest {
    private val t0 = 1_800_000_000_000L

    private fun fn(code: String, type: String = "Boolean", unit: String? = null, scale: Double? = null, protected: Boolean = false, superProtected: Boolean = false) =
        DeviceFunction(code, code, type, emptyList(), null, null, null, unit, protected, superProtected, scale)

    // region Mains state

    @Test fun mainsIsGridOffOrCheckingWhileUnknown() {
        val w = MainsWatch()
        assertEquals(MainsState.GRID, w.state(true, true, t0))
        assertEquals("no switch value yet still means the grid is there", MainsState.GRID, w.state(true, null, t0))
        assertEquals(MainsState.OFF, w.state(true, false, t0))
        assertEquals(MainsState.CHECKING, w.state(null, true, t0))
    }

    @Test fun mainsIsOutOnlyAfterThirtySecondsUnreachable() {
        val w = MainsWatch()
        w.observe(false, t0)
        assertEquals(MainsState.CHECKING, w.state(false, true, t0 + 29_000))
        w.observe(false, t0 + 20_000)
        assertEquals("staying down keeps the first time it went down", t0, w.downSince)
        assertEquals(t0 + 30_000, w.outAt)
        assertEquals(MainsState.OUT, w.state(false, true, t0 + 30_000))
        w.observe(true, t0 + 40_000)
        assertNull(w.downSince)
        assertEquals(MainsState.GRID, w.state(true, true, t0 + 40_000))
    }

    @Test fun aBlipShorterThanTheGraceStartsOver() {
        val w = MainsWatch()
        w.observe(false, t0)
        w.observe(true, t0 + 10_000)
        w.observe(false, t0 + 25_000)
        assertEquals(MainsState.CHECKING, w.state(false, true, t0 + 40_000))
        assertEquals(MainsState.OUT, w.state(false, true, t0 + 55_000))
    }

    // endregion

    // region Power notifications

    @Test fun firstSettledStateIsTheBaseline() {
        val a = PowerAlerts()
        assertNull(a.next(MainsState.CHECKING))
        assertNull("opening the app during a cut doesn't announce it", a.next(MainsState.OUT))
        assertEquals(PowerAlerts.Kind.RESTORED, a.next(MainsState.GRID))
    }

    @Test fun cutAndRestoreFireOnceEachIgnoringChecking() {
        val a = PowerAlerts()
        assertNull(a.next(MainsState.GRID))
        assertNull(a.next(MainsState.CHECKING))
        assertNull("a blip inside the grace is not a cut", a.next(MainsState.GRID))
        assertNull(a.next(MainsState.CHECKING))
        assertEquals(PowerAlerts.Kind.CUT, a.next(MainsState.OUT))
        assertNull(a.next(MainsState.OUT))
        assertNull(a.next(MainsState.CHECKING))
        assertEquals(PowerAlerts.Kind.RESTORED, a.next(MainsState.GRID))
        assertNull(a.next(MainsState.GRID))
    }

    @Test fun switchingThePlugOffIsNotAPowerCut() {
        val a = PowerAlerts()
        assertNull(a.next(MainsState.GRID))
        assertNull(a.next(MainsState.OFF))
        assertNull(a.next(MainsState.GRID))
    }

    private val user = StoredSession("t", "joy", "user")

    private fun live(state: MainsState, since: Long? = null, session: StoredSession? = user, live: Boolean = true) = HomeState(
        phase = Phase.READY, session = session, live = live, houseName = "Chandrabindu",
        mains = Favourite("m", "switch_1"), mainsState = state, mainsDownSince = since,
    )

    @Test fun alertsAnnounceACutAndTheReturnFromTheLiveStream() {
        val d = AlertDecider()
        assertTrue(d.update(live(MainsState.GRID)).isEmpty())
        assertTrue(d.update(live(MainsState.CHECKING)).isEmpty())
        assertEquals(listOf(Alert.PowerCut("Chandrabindu", t0)), d.update(live(MainsState.OUT, t0)))
        assertTrue(d.update(live(MainsState.OUT, t0)).isEmpty())
        assertEquals(listOf(Alert.PowerBack("Chandrabindu")), d.update(live(MainsState.GRID)))
    }

    @Test fun noPowerAlertsWithoutTheLiveStreamOrAMainsPlug() {
        val d = AlertDecider()
        d.update(live(MainsState.GRID, live = false))
        assertTrue("not live: no baseline, no alert", d.update(live(MainsState.OUT, live = false)).isEmpty())
        assertTrue("first live state is the baseline", d.update(live(MainsState.OUT)).isEmpty())
        assertTrue(d.update(live(MainsState.OUT).copy(mains = null)).isEmpty())
        assertTrue("choosing the plug again starts a new baseline", d.update(live(MainsState.GRID)).isEmpty())
    }

    @Test fun anotherAccountStartsANewPowerBaseline() {
        val d = AlertDecider()
        d.update(live(MainsState.GRID))
        val other = d.update(live(MainsState.OUT, session = StoredSession("t", "admin", "admin")))
        assertFalse(other.any { it is Alert.PowerCut })
    }

    // endregion

    // region Readings and the superadmin

    @Test fun readingFormatting() {
        assertEquals("45.6 W", Power.format(fn("cur_power", "Reading", "W", 1.0), JsonValue.Num(456.0)))
        assertEquals("457 W", Power.format(fn("cur_power", "Reading", "W", 1.0), JsonValue.Num(4567.0)))
        assertEquals("413 W", Power.format(fn("cur_power", "Reading", "W", 1.0), JsonValue.Num(4125.0)))
        assertEquals("12,345 W", Power.format(fn("cur_power", "Reading", "W", 0.0), JsonValue.Num(12345.0)))
        assertEquals("0 W", Power.format(fn("cur_power", "Reading", "W", 1.0), JsonValue.Num(0.0)))
        assertEquals("231 V", Power.format(fn("cur_voltage", "Reading", "V", 1.0), JsonValue.Num(2312.0)))
        assertEquals("210 mA", Power.format(fn("cur_current", "Reading", "mA", 0.0), JsonValue.Num(210.0)))
        assertEquals("1.24 A", Power.format(fn("cur_current", "Reading", "mA", 0.0), JsonValue.Num(1240.0)))
        assertEquals("–", Power.format(fn("cur_power", "Reading", "W", 1.0), null))
        assertEquals("–", Power.format(fn("cur_power", "Reading", "W", 1.0), JsonValue.Str("x")))
    }

    @Test fun readingsLeaveOutEnergyAndThePlugSwitchSkipsItsLock() {
        val plug = UiDevice("p", "Plug", "cz", false, listOf(fn("child_lock"), fn("switch_1"), fn("cur_power", "Reading"), fn("add_ele", "Reading")), plug = true)
        assertEquals(listOf("cur_power"), Power.readings(plug).map { it.code })
        assertTrue(Power.hasReadings(plug))
        assertEquals("switch_1", Power.switchFn(plug)?.code)
    }

    @Test fun onlyTheSuperadminMaySwitchTheMainsOff() {
        assertTrue(Power.canSwitchMains("admin"))
        assertFalse("another admin account", Power.canSwitchMains("joy"))
        assertFalse("the username must match exactly", Power.canSwitchMains("Admin"))
        assertFalse(Power.canSwitchMains(null))
        assertTrue(HomeState(session = StoredSession("t", "admin", "admin")).canSwitchMains)
        assertFalse(HomeState(session = StoredSession("t", "joy", "admin")).canSwitchMains)
    }

    // endregion

    // region The mains plug leaves the rooms and every surface

    private val mainsPlug = UiDevice("m", "Mains", "cz", false, listOf(fn("switch_1", protected = true, superProtected = true), fn("cur_power", "Reading")), plug = true)
    private val light = UiDevice("l", "Panel", "kg", false, listOf(fn("switch_1"), fn("switch_2", protected = true)))
    private val allRooms = listOf(
        Room("hall", "Hall", listOf(light, mainsPlug), false, false),
        Room("meter", "Meter", listOf(mainsPlug.copy()), false, false),
        Room("new", "New", emptyList(), false, false),
    )

    @Test fun roomsLeaveOutTheMainsAndARoomItEmptied() {
        val rooms = Power.withoutMains(allRooms, "m")
        assertEquals(listOf("hall", "new"), rooms.map { it.id })
        assertEquals(listOf("l"), rooms[0].devices.map { it.id })
        assertEquals("no mains: unchanged", allRooms, Power.withoutMains(allRooms, null))
    }

    @Test fun noSurfaceListsTheMainsPlug() {
        val mains = Favourite("m", "switch_1")
        val values = mapOf("m" to mapOf("switch_1" to JsonValue.Bool(false)), "l" to mapOf("switch_1" to JsonValue.Bool(true), "switch_2" to JsonValue.Bool(false)))
        val s = HomeState(
            phase = Phase.READY, session = StoredSession("t", "admin", "admin"),
            rooms = Power.withoutMains(allRooms, "m"), allRooms = allRooms, mains = mains, values = values,
            favourites = listOf(Favourite("m", "switch_1"), Favourite("l", "switch_1")),
        )
        assertEquals("the top bar still finds it", "m", s.mainsDevice?.id)
        assertNull(s.findRef("m", "switch_1"))
        assertFalse("Device Controls", s.allControls.any { it.device.id == "m" })
        assertEquals("widget and favourite tiles", listOf("l"), s.favouriteRefs.map { it.device.id })
        assertEquals("counts", 1, s.onCount)
        assertEquals("protected alert", listOf("l::switch_2"), s.protectedOff.map { it.id })
        assertTrue(s.searchHits("mains").isEmpty())
        assertTrue(s.groupTargets(listOf(mains)).isEmpty())
    }

    @Test fun roomsResponseCarriesTheMainsPlugAndReadings() {
        val r = Parse.rooms(
            JSONObject(
                """{"rooms":[{"id":"hall","name":"Hall","devices":[{"id":"m","name":"Mains","plug":true,"mains":true,
                "functions":[{"code":"switch_1","type":"Boolean"},{"code":"cur_power","type":"Reading","scale":1,"unit":"W"}]}]}],
                "mains":{"deviceId":"m","code":"switch_1"},"me":{"username":"admin","role":"admin"}}""",
            ),
        )
        assertEquals(Favourite("m", "switch_1"), r.mains)
        assertTrue(r.rooms[0].devices[0].plug)
        assertEquals(1.0, r.rooms[0].devices[0].functions[1].scale)
        assertNull(Parse.rooms(JSONObject("""{"rooms":[],"mains":null}""")).mains)
    }

    @Test fun reachability() {
        val s = HomeState(values = mapOf("a" to emptyMap(), "b" to emptyMap()), offline = setOf("b"))
        assertEquals(true, s.reachable("a"))
        assertEquals(false, s.reachable("b"))
        assertNull(s.reachable("c"))
    }

    // endregion

    // region Usage ranges

    private val utc = ZoneOffset.UTC

    @Test fun presetRangesEndNow() {
        val now = t0
        assertEquals(now - Energy.DAY to now, Energy.span("1d", LocalDate.now(), LocalDate.now(), now, utc))
        assertEquals(now - 7 * Energy.DAY to now, Energy.span("7d", LocalDate.now(), LocalDate.now(), now, utc))
        assertEquals(now - 30 * Energy.DAY to now, Energy.span("30d", LocalDate.now(), LocalDate.now(), now, utc))
    }

    @Test fun customDatesRunWholeDaysInEitherOrderAndStopAtNow() {
        val a = LocalDate.of(2026, 12, 1)
        val b = LocalDate.of(2026, 12, 3)
        val start = a.atStartOfDay(utc).toInstant().toEpochMilli()
        val end = b.plusDays(1).atStartOfDay(utc).toInstant().toEpochMilli()
        val later = end + Energy.DAY
        assertEquals(start to end, Energy.span("custom", a, b, later, utc))
        assertEquals("either order", start to end, Energy.span("custom", b, a, later, utc))
        val midDay = start + 2 * Energy.DAY + 3_600_000
        assertEquals("ends at now when that is sooner", start to midDay, Energy.span("custom", a, b, midDay, utc))
    }

    @Test fun spanDaysDecidesPerDayAndBars() {
        assertEquals(3.0, Energy.spanDays(0, 3 * Energy.DAY), 1e-9)
        assertEquals("never under an hour", 1.0 / 24, Energy.spanDays(0, 1000), 1e-9)
        assertTrue(Energy.spanDays(0, Energy.DAY) < 2)
        assertTrue(Energy.spanDays(0, 7 * Energy.DAY) >= 2)
    }

    @Test fun energyFormatting() {
        assertEquals("₹1,234", Energy.rupees(1234.4))
        assertEquals("₹1,23,457", Energy.rupees(123456.5))
        assertEquals("0", Energy.number(0.0))
        assertEquals("100", Energy.number(100.0))
        assertEquals("1,234.5", Energy.number(1234.46, 1))
        assertEquals("1.25 kWh", Energy.kwh(1.249))
        assertEquals("12.5 kWh", Energy.kwh(12.46))
        assertEquals("45 min", Energy.minutes(45))
        assertEquals("2 h 5 m", Energy.minutes(125))
        assertEquals("18 Dec", Energy.dateLabel("2026-12-18"))
    }

    @Test fun energyReportParses() {
        val r = EnergyReport.parse(
            JSONObject(
                """{"report":{"isMains":true,"recordingSince":null,
                "cycle":{"start":"2026-12-01","end":"2026-12-31","units":120.5,"projectedUnits":300,"bill":{"energy":700,"fixed":300,"tax":90,"total":1090,"free":false},"projectedBill":{"energy":1800,"fixed":300,"tax":189,"total":2289,"free":false}},
                "cuts":[{"start":1800000000000,"minutes":42}],
                "range":{"from":1,"to":2,"days":[{"date":"2026-12-17","kwh":4.2}],"units":4.2,"bill":{"energy":25,"fixed":10,"tax":3,"total":38,"free":false}}}}""",
            ),
        )!!
        assertTrue(r.isMains)
        assertNull(r.recordingSince)
        assertEquals(1090.0, r.cycle.bill.total, 0.0)
        assertEquals(listOf(EnergyReport.Cut(1_800_000_000_000L, 42)), r.cuts)
        assertEquals(4.2, r.range!!.days.single().kwh, 0.0)
        assertNull(EnergyReport.parse(JSONObject("""{"report":null}""")))
    }

    // endregion

    // region Tariff

    private val bescom = Tariff(listOf(Tariff.Slab(null, 6.15)), 150.0, 1.0, 9.0, 1.0, 0.0)

    @Test fun oneSlabReadsAllUnitsAtRupees() {
        assertEquals("All units", bescom.slabLabel(0))
        assertEquals("no doubled \"units units\"", "All units at ₹", "${bescom.slabLabel(0)} ${bescom.rateLabel(0)}")
    }

    @Test fun slabsAddAndRemoveKeepingTheLastOpen() {
        val two = bescom.addSlab()
        assertEquals(listOf(Tariff.Slab(100.0, 6.15), Tariff.Slab(null, 6.15)), two.slabs)
        val three = two.addSlab()
        assertEquals(200.0, three.slabs[1].upTo)
        assertEquals("0 to", three.slabLabel(0))
        assertEquals("100 to", three.slabLabel(1))
        assertEquals("Above 200", three.slabLabel(2))
        assertEquals("units at ₹", three.rateLabel(0))
        val back = three.removeSlab(2)
        assertEquals(listOf(Tariff.Slab(100.0, 6.15), Tariff.Slab(null, 6.15)), back.slabs)
        assertEquals("the last one can't go", bescom, bescom.removeSlab(0))
    }

    @Test fun tariffValidationMatchesTheHub() {
        assertNull(bescom.problem)
        assertNull(bescom.addSlab().problem)
        val msg = "Check the tariff: every rate and limit must be a number, and slab limits must go up."
        assertEquals(msg, bescom.copy(taxPct = 101.0).problem)
        assertEquals(msg, bescom.copy(cycleDay = 0.0).problem)
        assertEquals(msg, bescom.copy(slabs = listOf(Tariff.Slab(null, Double.NaN))).problem)
        assertEquals("limits must go up", msg, bescom.copy(slabs = listOf(Tariff.Slab(200.0, 5.0), Tariff.Slab(100.0, 6.0), Tariff.Slab(null, 7.0))).problem)
        assertEquals("a middle slab needs a limit", msg, bescom.copy(slabs = listOf(Tariff.Slab(null, 5.0), Tariff.Slab(null, 6.0))).problem)
        assertEquals(msg, bescom.copy(slabs = emptyList()).problem)
    }

    @Test fun tariffSerialisesWithAnOpenLastSlabAndParsesBack() {
        val t = bescom.addSlab().copy(slabs = listOf(Tariff.Slab(100.0, 5.8), Tariff.Slab(150.0, 7.0)))
        val json = t.toJson()
        assertTrue(json.getJSONArray("slabs").getJSONObject(1).isNull("upTo"))
        assertEquals(100.0, json.getJSONArray("slabs").getJSONObject(0).getDouble("upTo"), 0.0)
        val back = Tariff.parse(JSONObject().put("tariff", json))!!
        assertEquals(listOf(Tariff.Slab(100.0, 5.8), Tariff.Slab(null, 7.0)), back.slabs)
        assertEquals(150.0, back.fixedPerKw, 0.0)
        assertEquals(9.0, back.taxPct, 0.0)
    }

    // endregion
}
