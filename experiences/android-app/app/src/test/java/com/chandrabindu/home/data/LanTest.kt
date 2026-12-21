package com.chandrabindu.home.data

import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test

class LanTest {
    @Test fun pickUsesTheAdvertisedAddressOnlyWhenItAnswered() {
        assertEquals("http://192.168.68.68", Lan.pick("http://192.168.68.68", true))
        assertNull(Lan.pick("http://192.168.68.68", false))
        assertNull(Lan.pick(null, true))
        assertNull(Lan.pick("", true))
    }

    @Test fun anUnknownHubIdNeverMatches() = runBlocking {
        assertFalse(Lan.probe(OkHttpClient(), "http://127.0.0.1:1", null))
        assertFalse("nothing listening", Lan.probe(OkHttpClient(), "http://127.0.0.1:1", "abc"))
    }
}
