package com.chandrabindu.home.data

import kotlinx.coroutines.CancellationException
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** Home Drive only answers on the home Wi-Fi, so the app talks to the hub's LAN address for it. */
object Lan {
    /** The LAN address to use: the one the hub advertised, and only if it answered as our hub. */
    fun pick(metaLanUrl: String?, probeOk: Boolean): String? = metaLanUrl?.takeIf { probeOk && it.isNotBlank() }

    /**
     * Does [lanUrl] answer /api/metadata with our hub's id? Sends no token or cookies, so a
     * stranger at that address learns nothing. An unknown [hubId] never matches.
     */
    suspend fun probe(client: OkHttpClient, lanUrl: String, hubId: String?): Boolean {
        if (hubId == null) return false
        val quick = client.newBuilder().cookieJar(okhttp3.CookieJar.NO_COOKIES)
            .connectTimeout(2, TimeUnit.SECONDS).readTimeout(2, TimeUnit.SECONDS).callTimeout(2, TimeUnit.SECONDS).build()
        return try {
            val req = Request.Builder().url("${HubClient.normalize(lanUrl)}/api/metadata").header("Cache-Control", "no-cache").build()
            val r = quick.newCall(req).awaitText()
            r.code == 200 && Parse.meta(JSONObject(r.text))?.hubId == hubId
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            false
        }
    }
}
