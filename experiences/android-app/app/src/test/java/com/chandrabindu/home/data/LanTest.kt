package com.chandrabindu.home.data

import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertTrue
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

    private fun hub(id: String) = OkHttpClient.Builder().addInterceptor { c ->
        okhttp3.Response.Builder().request(c.request()).protocol(okhttp3.Protocol.HTTP_1_1).code(200).message("ok")
            .body("""{"name":"Chandrabindu Smart Home","hubId":"$id"}""".toResponseBody("application/json".toMediaType())).build()
    }.build()

    @Test fun probeChecksTheHubId() = runBlocking {
        assertTrue(Lan.probe(hub("a"), "http://192.168.68.68", "a"))
        assertFalse(Lan.probe(hub("b"), "http://192.168.68.68", "a"))
    }
}
