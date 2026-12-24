package com.chandrabindu.home.data

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject

/** Whose places: one person on one hub. */
data class PlacesOf(val hubId: String?, val username: String?)

/**
 * Where each person left the films and series. Kept on this TV, so a film still resumes when the hub can't be asked, and
 * the same on every device of theirs through the hub: the place saved last wins. Used from the main thread only.
 */
class DrivePlaces(context: Context, private val scope: CoroutineScope, private val who: () -> PlacesOf, private val send: suspend (Places) -> Places) {
    private val films = context.getSharedPreferences(Resume.PREFS, Context.MODE_PRIVATE)
    private val series = context.getSharedPreferences(SeriesProgress.PREFS, Context.MODE_PRIVATE)
    private var waiting = Places()
    private var waitingFor: PlacesOf? = null
    private var sending: Job? = null
    private var last = 0L

    /** As this TV knows them. */
    fun read(of: PlacesOf = who()) = Places(Resume.of(films.all, of.hubId, of.username), Resume.of(series.all, of.hubId, of.username))

    /** The latest from every device, or this TV's own when the hub doesn't answer. */
    suspend fun sync(): Places {
        withTimeoutOrNull(WAIT_MS) { exchange(who(), read()) }
        return read()
    }

    fun saveFilm(path: String, value: String) = save(films, path, value) { copy(films = this.films + (path to value)) }
    fun saveSeries(id: String, value: String) = save(series, id, value) { copy(series = this.series + (id to value)) }

    private fun save(prefs: SharedPreferences, key: String, value: String, add: Places.() -> Places) {
        val of = who()
        prefs.edit { putString(Resume.key(of.hubId, of.username, key), value) }
        if (waitingFor != of) waiting = Places()
        waitingFor = of
        waiting = waiting.add()
        if (sending?.isActive == true) return
        sending = scope.launch {
            while (waiting != Places()) {
                delay((last + EVERY_MS - System.currentTimeMillis()).coerceIn(GATHER_MS, EVERY_MS))
                last = System.currentTimeMillis()
                val sent = waiting
                val whose = waitingFor
                waiting = Places()
                // Someone else signed in meanwhile: the next sync sends what didn't get through.
                if (whose == who()) exchange(whose, sent)
            }
        }
    }

    private suspend fun exchange(of: PlacesOf, sent: Places) {
        val answer = try { send(sent) } catch (_: DriveException) { return }
        val now = read(of)
        fun keep(prefs: SharedPreferences, news: Map<String, String>) {
            if (news.isNotEmpty()) prefs.edit { news.forEach { (k, v) -> putString(Resume.key(of.hubId, of.username, k), v) } }
        }
        keep(films, news(sent.films, now.films, answer.films))
        keep(series, news(sent.series, now.series, answer.series))
    }

    companion object {
        /** A page waits for the places, so not for long. */
        private const val WAIT_MS = 2_500L

        /** While a film plays the hub hears of it this often. */
        private const val EVERY_MS = 30_000L

        /** A film and its series are saved one after the other: they go together. */
        private const val GATHER_MS = 1_000L

        /** What to take over from the hub: all but what changed here since it was sent. */
        fun news(sent: Map<String, String>, now: Map<String, String>, answer: Map<String, String>) =
            answer.filter { (k, v) -> now[k] == sent[k] && now[k] != v }

        fun json(p: Places): JSONObject = JSONObject().put("films", JSONObject(p.films)).put("series", JSONObject(p.series))

        fun parse(o: JSONObject): Places {
            fun map(key: String) = o.optJSONObject(key)?.let { m -> m.keys().asSequence().associateWith { m.optString(it) } }.orEmpty()
            return Places(map("films"), map("series"))
        }
    }
}
