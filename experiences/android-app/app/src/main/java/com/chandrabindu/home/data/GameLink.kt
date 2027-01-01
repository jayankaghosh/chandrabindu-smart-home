package com.chandrabindu.home.data

import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.net.URI
import java.net.URLDecoder

/**
 * "Open in the app" on the page a Game Nights QR opens: chandrabindu://play?hub=http://192.168.68.68&c=1234. Any web page
 * can open such a link, so it only ever leads to a hub at home, and only to the page to play on.
 */
object GameLink {
    /** The page to open, or null for a link that isn't to be trusted. [ownHub]: the address this app uses. */
    fun page(link: String?, ownHub: String?): HttpUrl? {
        val u = runCatching { URI(link ?: return null) }.getOrNull() ?: return null
        if (u.scheme != "chandrabindu" || u.host != "play") return null
        val said = u.rawQuery?.split('&')?.associate { it.substringBefore('=') to (runCatching { URLDecoder.decode(it.substringAfter('=', ""), "UTF-8") }.getOrNull() ?: "") } ?: return null
        val code = said["c"]?.takeIf { it.matches(Regex("[0-9]{4}")) } ?: return null
        val hub = said["hub"]?.toHttpUrlOrNull() ?: return null
        if (hub.username.isNotEmpty() || hub.password.isNotEmpty() || hub.encodedPath != "/" || hub.query != null || hub.fragment != null) return null
        if (!atHome(hub.host) && hub.host != ownHub?.toHttpUrlOrNull()?.host) return null
        return hub.newBuilder().encodedPath("/play").addQueryParameter("c", code).build()
    }

    /** Still on that hub's page to play on? */
    fun stays(url: String, page: HttpUrl): Boolean =
        url.toHttpUrlOrNull()?.let { it.scheme == page.scheme && it.host == page.host && it.port == page.port && it.encodedPath == "/play" } == true

    private fun atHome(host: String): Boolean {
        if (host.endsWith(".local")) return true
        // Four plain numbers, so that a name like 10.0.0.1.example.com isn't taken for one.
        val n = host.split('.').map { it.toIntOrNull()?.takeIf { b -> b in 0..255 && b.toString() == it } ?: return false }
        return n.size == 4 && (n[0] == 10 || (n[0] == 172 && n[1] in 16..31) || (n[0] == 192 && n[1] == 168))
    }
}
