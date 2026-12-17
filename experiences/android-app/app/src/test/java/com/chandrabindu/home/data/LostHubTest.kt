package com.chandrabindu.home.data

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LostHubTest {
    private fun hub(id: String?) = Probe.Hub(HubMeta(HubClient.EXPECTED_NAME, id, true))

    @Test fun theSameHubAnsweringMeansNotLost() {
        assertTrue(sameHub(hub("h1"), "h1"))
        assertTrue("old hubs have no id on either side", sameHub(hub(null), null))
    }

    @Test fun anythingElseIsLost() {
        assertFalse("another hub at the address", sameHub(hub("h2"), "h1"))
        assertFalse(sameHub(Probe.NotHub, "h1"))
        assertFalse(sameHub(Probe.Unreachable, "h1"))
    }
}
