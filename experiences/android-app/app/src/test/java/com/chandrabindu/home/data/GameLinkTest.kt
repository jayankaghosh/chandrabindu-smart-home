package com.chandrabindu.home.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.net.URLEncoder

class GameLinkTest {
    private fun page(hub: String, code: String = "1234", own: String? = null) =
        GameLink.page("chandrabindu://play?hub=${URLEncoder.encode(hub, "UTF-8")}&c=$code", own)?.toString()

    @Test fun opensAHubAtHome() {
        assertEquals("http://192.168.68.68/play?c=1234", page("http://192.168.68.68"))
        assertEquals("http://10.0.2.2:3182/play?c=0042", page("http://10.0.2.2:3182", "0042"))
        assertEquals("https://hub.local/play?c=1234", page("https://hub.local/"))
        assertEquals("http://172.31.0.1/play?c=1234", page("http://172.31.0.1"))
        assertEquals("https://home.example.com/play?c=1234", page("https://home.example.com", own = "https://home.example.com:8443"))
    }

    @Test fun refusesEverythingElse() {
        for (h in listOf(
            "https://evil.com", "http://8.8.8.8", "http://172.32.0.1", "http://192.169.1.1", "http://192.168.1.1.evil.com", "http://10.evil.com",
            "http://192.168.1.1@evil.com", "http://me:pw@192.168.1.1", "http://evil.com/192.168.1.1", "http://192.168.1.1/login", "http://192.168.1.1/?x=1",
            "http://192.168.1.1#x", "javascript:alert(1)", "file:///sdcard/x", "ftp://192.168.1.1", "192.168.1.1", "http://local", "http://evil.com\\.local", "",
        )) assertNull(h, page(h, own = "http://192.168.68.68"))
        for (c in listOf("", "123", "12345", "12a4", "1234%26x%3D1", "١٢٣٤")) assertNull(c, page("http://192.168.1.1", c))
        for (l in listOf(null, "", "chandrabindu://play", "chandrabindu://link?hub=http://10.0.0.1&c=1234", "https://play?hub=http://10.0.0.1&c=1234", "%%%")) assertNull(GameLink.page(l, null))
    }

    @Test fun staysOnThePageToPlayOn() {
        val p = GameLink.page("chandrabindu://play?hub=http%3A%2F%2F192.168.68.68&c=1234", null)!!
        assertTrue(GameLink.stays("http://192.168.68.68/play?c=9999", p))
        for (u in listOf("http://192.168.68.68/", "http://192.168.68.68/login", "http://192.168.68.68:81/play", "https://192.168.68.68/play", "http://evil.com/play", "intent://x")) assertFalse(u, GameLink.stays(u, p))
    }
}
