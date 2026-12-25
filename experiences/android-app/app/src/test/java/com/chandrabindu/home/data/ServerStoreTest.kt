package com.chandrabindu.home.data

import okhttp3.Cookie
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class MemoryKV : KeyValue {
    val map = mutableMapOf<String, String>()
    override fun get(name: String) = map[name]
    override fun put(name: String, value: String?) {
        if (value == null) map.remove(name) else map[name] = value
    }
}

class ServerStoreTest {
    private val plain = MemoryKV()
    private val secret = MemoryKV()
    private fun store() = ServerStore(plain, secret)
    private val session = StoredSession("t", "joy", "admin")

    @Test fun historyIsMostRecentFirstWithoutDuplicates() {
        val s = store()
        s.remember("192.168.68.68")
        s.remember("hub.local/")
        s.remember("http://192.168.68.68")
        assertEquals(listOf("http://192.168.68.68", "http://hub.local"), s.history)
        assertEquals("http://192.168.68.68", s.current)
    }

    @Test fun forgetRemovesOnlyThatAddress() {
        val s = store()
        s.remember("a.lan"); s.remember("b.lan")
        s.forget("http://a.lan")
        assertEquals(listOf("http://b.lan"), s.history)
        assertEquals("history survives a new store", listOf("http://b.lan"), store().history)
    }

    @Test fun normaliseLowercasesHostAndDropsDefaultPorts() {
        assertEquals("http://hub.local", HubClient.normalize("Hub.Local:80/"))
        assertEquals("https://home.example.com", HubClient.normalize("https://Home.Example.com:443"))
        assertEquals("http://10.0.2.2:3157", HubClient.normalize("10.0.2.2:3157"))
    }

    @Test fun sessionsAreKeyedByHubIdElseAddress() {
        val s = store()
        assertEquals("hub:h1", s.sessionKey("http://a.lan", "h1"))
        assertEquals("addr:http://a.lan", s.sessionKey("http://a.lan", null))
        s.setSession("hub:h1", session)
        assertEquals(session, s.session("hub:h1"))
        assertNull("another hub never gets it", s.session("hub:h2"))
        s.setSession("hub:h1", null)
        assertNull(s.session("hub:h1"))
    }

    @Test fun legacySingleSessionMovesToItsAddressKey() {
        plain.put("server", "http://192.168.68.68")
        secret.put("session", JSONObject().put("token", "old").put("username", "joy").put("role", "user")
            .put("server", "http://192.168.68.68").toString())
        val s = store()
        assertEquals(listOf("http://192.168.68.68"), s.history)
        assertEquals("old", s.session("addr:http://192.168.68.68")?.token)
        assertNull(secret.get("session"))
    }

    @Test fun addressSessionMovesToTheHubIdOnceKnown() {
        val s = store()
        s.setSession("addr:http://a.lan", session)
        assertEquals(session, s.adopt("http://a.lan", "h1"))
        assertEquals(session, s.session("hub:h1"))
        assertNull(s.session("addr:http://a.lan"))
    }

    @Test fun aTvKeepsSeveralPeoplePerHubAndSignsOutOneAtATime() {
        val s = store()
        // The one session from before there could be several is the first person.
        s.setSession("hub:h1", session)
        assertEquals(listOf(session), s.people("hub:h1"))
        val mia = StoredSession("m", "mia", "user", "Mia R", "fox", 5)
        s.savePerson("hub:h1", mia)
        assertNull("not kept twice", s.session("hub:h1"))
        assertEquals("they survive a new store", listOf(session, mia), store().people("hub:h1"))
        assertEquals("Mia R", mia.label)
        assertEquals("joy", session.label)
        // Signed in again: replaced in place, and the old token no longer removes them.
        s.savePerson("hub:h1", session.copy(token = "t2"))
        s.removePerson("hub:h1", "t")
        assertEquals(listOf("t2", "m"), s.people("hub:h1").map { it.token })
        s.removePerson("hub:h1", "t2")
        assertEquals(listOf(mia), s.people("hub:h1"))
        s.removePerson("hub:h1", "m")
        assertEquals(emptyList<StoredSession>(), s.people("hub:h1"))
        assertEquals("another hub never gets them", emptyList<StoredSession>(), s.people("hub:h2"))
    }

    @Test fun cookieJarNeverKeepsTheSessionToken() {
        val jar = PersistentCookieJar(MemoryKV())
        val url = "http://hub.local/".toHttpUrl()
        jar.saveFromResponse(url, listOf(
            Cookie.parse(url, "shc_session=secret; Path=/; Max-Age=31536000")!!,
            Cookie.parse(url, "shc_unlocks=u; Path=/; Max-Age=3600")!!,
        ))
        val names = jar.loadForRequest(url).map { it.name }
        assertFalse(names.contains("shc_session"))
        assertTrue(names.contains("shc_unlocks"))
    }

    @Test fun metadataOfAnOldHubStillCounts() {
        val old = Parse.meta(JSONObject("""{"name":"Chandrabindu Smart Home"}"""))!!
        assertNull(old.hubId)
        assertTrue(old.onboarded)
        val fresh = Parse.meta(JSONObject("""{"name":"Chandrabindu Smart Home","hubId":"h1","onboarded":false}"""))!!
        assertEquals("h1", fresh.hubId)
        assertFalse(fresh.onboarded)
        assertNull(Parse.meta(JSONObject("""{"name":"Router"}""")))
    }
}
