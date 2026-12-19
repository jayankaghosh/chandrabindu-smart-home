package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ExtrasTest {
    private val admin = StoredSession("t", "admin", "admin")
    private val user = StoredSession("t", "joy", "user")
    private val routines = (1..5).map { Routine("r$it", "Routine $it", 2) }

    // region App shortcuts

    @Test fun shortcutsAreThreeRoutinesThenAllOff() {
        val s = HomeState(phase = Phase.READY, session = user, routines = routines)
        val picked = AppShortcuts.pick(s)!!
        assertEquals(listOf("routine:r1", "routine:r2", "routine:r3", AppShortcuts.ALL_OFF), picked.map { it.id })
        assertEquals("Routine 1", picked[0].label)
        assertEquals("r1", picked[0].routineId)
        assertNull(picked.last().routineId)
        assertTrue(picked.size <= AppShortcuts.MAX)
    }

    @Test fun shortcutsWithoutRoutinesAreJustAllOff() {
        assertEquals(listOf(AppShortcuts.ALL_OFF), AppShortcuts.pick(HomeState(phase = Phase.READY, session = user))!!.map { it.id })
    }

    @Test fun shortcutsStayAsTheyAreUntilTheHouseLoads() {
        // Away from home the routines aren't loaded; that must not strip the routine shortcuts.
        assertNull(AppShortcuts.pick(HomeState(phase = Phase.UNREACHABLE, session = user)))
        assertNull(AppShortcuts.pick(HomeState(phase = Phase.CHECKING, session = user)))
    }

    @Test fun noShortcutsWhenSignedOut() {
        assertTrue(AppShortcuts.pick(HomeState(phase = Phase.NEEDS_LOGIN, routines = routines))!!.isEmpty())
        assertTrue(AppShortcuts.pick(HomeState(phase = Phase.SERVER))!!.isEmpty())
    }

    @Test fun launchIntentsParse() {
        assertEquals(LaunchAction.RunRoutine("r2"), LaunchAction.parse(LaunchAction.RUN_ROUTINE, "r2"))
        assertNull(LaunchAction.parse(LaunchAction.RUN_ROUTINE, null))
        assertEquals(LaunchAction.AllOff, LaunchAction.parse(LaunchAction.ALL_OFF, null))
        assertNull(LaunchAction.parse("android.intent.action.MAIN", null))
        assertNull(LaunchAction.parse(null, "r2"))
    }

    // endregion

    // region Routine tile

    @Test fun routineTileUsesItsBindingOrTheFirstRoutine() {
        val s = HomeState(phase = Phase.READY, session = user, routines = routines)
        assertEquals("r3", RoutineTile.routine(s, "r3")?.id)
        assertEquals("r1", RoutineTile.routine(s, null)?.id)
        assertNull("a deleted routine is not swapped for another", RoutineTile.routine(s, "gone"))
    }

    @Test fun routineTileLabel() {
        val ready = HomeState(phase = Phase.READY, session = user, routines = routines)
        assertEquals("Routine 3", RoutineTile.label(ready, "r3", "Old name"))
        // Cold start: routines aren't loaded yet, the saved name stands in.
        val cold = HomeState(phase = Phase.CHECKING, session = user)
        assertEquals("Movie night", RoutineTile.label(cold, "r9", "Movie night"))
        assertEquals("Routine", RoutineTile.label(cold, null, null))
        assertEquals("No routine", RoutineTile.label(HomeState(phase = Phase.READY, session = user), null, null))
    }

    // endregion

    // region Alerts

    private val modem = fn("switch_1", name = "Modem", protected = true)
    private val lamp = fn("switch_2", name = "Lamp")
    private val router = fn("switch_3", name = "Router", protected = true)
    private val room = Room("r1", "Hall", listOf(UiDevice("d1", "Panel", null, false, listOf(modem, lamp, router))), locked = false, unlocked = false)

    private fun state(modemOn: Boolean, routerOn: Boolean = true, live: Boolean = true, locked: Boolean = false, session: StoredSession? = admin, hubId: String = "h1") =
        HomeState(
            phase = Phase.READY, session = session, hubId = hubId, live = live, appLocked = locked, rooms = listOf(room),
            values = mapOf("d1" to mapOf("switch_1" to JsonValue.Bool(modemOn), "switch_2" to JsonValue.Bool(false), "switch_3" to JsonValue.Bool(routerOn))),
        )

    @Test fun protectedOffListsOnlyProtectedSwitchesForAdmins() {
        assertEquals(listOf("Modem"), state(modemOn = false).protectedOff.map { it.fn.name })
        assertTrue(state(modemOn = false, session = user).protectedOff.isEmpty())
    }

    @Test fun notifiesWhenAProtectedSwitchGoesOffNotWhatWasAlreadyOff() {
        val d = AlertDecider()
        assertTrue("first live state is the baseline", d.update(state(modemOn = false)).isEmpty())
        assertTrue(d.update(state(modemOn = false)).isEmpty())
        assertEquals(listOf(Alert.ProtectedOff(listOf("Modem", "Router"))), d.update(state(modemOn = false, routerOn = false)))
        assertTrue(d.update(state(modemOn = true, routerOn = false)).isEmpty())
        assertEquals(listOf(Alert.ProtectedClear), d.update(state(modemOn = true, routerOn = true)))
    }

    @Test fun noDuplicateAfterTheLiveStreamReconnects() {
        val d = AlertDecider()
        d.update(state(modemOn = true))
        assertEquals(1, d.update(state(modemOn = false)).size)
        assertTrue("stream dropped", d.update(state(modemOn = false, live = false)).isEmpty())
        assertTrue("same state after reconnect", d.update(state(modemOn = false)).isEmpty())
    }

    @Test fun nothingWhileNotLive() {
        val d = AlertDecider()
        d.update(state(modemOn = true, live = false))
        assertTrue(d.update(state(modemOn = false, live = false)).isEmpty())
        assertTrue("first live state is still only a baseline", d.update(state(modemOn = false)).isEmpty())
    }

    @Test fun notifiesWhenTheAppGetsLocked() {
        val d = AlertDecider()
        d.update(state(modemOn = true))
        assertEquals(listOf(Alert.Locked), d.update(state(modemOn = true, locked = true)))
        assertTrue(d.update(state(modemOn = true, locked = true)).isEmpty())
        assertEquals(listOf(Alert.LockedClear), d.update(state(modemOn = true)))
    }

    @Test fun signingOutClearsAndAnotherHubStartsFresh() {
        val d = AlertDecider()
        d.update(state(modemOn = true))
        d.update(state(modemOn = false, locked = true))
        assertEquals(listOf(Alert.ProtectedClear, Alert.LockedClear, Alert.VoltageClear), d.update(state(modemOn = false, session = null)))
        assertTrue(d.update(state(modemOn = false, session = null)).isEmpty())
        d.update(state(modemOn = true))
        d.update(state(modemOn = false))
        assertEquals(listOf(Alert.ProtectedClear, Alert.LockedClear, Alert.VoltageClear), d.update(state(modemOn = false, hubId = "h2")))
    }

    @Test fun asksForNotificationsOnlyOnceTheHouseIsShown() {
        val ready = state(modemOn = true)
        assertTrue(Alerts.shouldAsk(ready, sdk = 33, granted = false, asked = false))
        assertFalse(Alerts.shouldAsk(ready, sdk = 32, granted = false, asked = false))
        assertFalse(Alerts.shouldAsk(ready, sdk = 33, granted = true, asked = false))
        assertFalse(Alerts.shouldAsk(ready, sdk = 33, granted = false, asked = true))
        assertFalse(Alerts.shouldAsk(HomeState(phase = Phase.CHECKING, session = admin), sdk = 33, granted = false, asked = false))
    }

    // endregion
}
