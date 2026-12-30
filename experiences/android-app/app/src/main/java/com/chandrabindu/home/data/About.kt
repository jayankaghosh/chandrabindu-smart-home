package com.chandrabindu.home.data

import org.json.JSONArray
import org.json.JSONObject

/** About, in the player: who made a film or episode, who is in it, its story and some trivia. The hub puts it together (lib/driveAbout.ts). */
data class About(val year: Int?, val directors: List<String>, val description: String, val cast: List<Person>, val trivia: List<String>) {
    data class Person(val name: String, val character: String?, /** On the drive. */ val photo: String?)

    /** "1999  ·  Directed by Ann Lee, Bo Chen". */
    val madeLine: String
        get() = listOfNotNull(year?.toString(), directors.takeIf { it.isNotEmpty() }?.let { "Directed by ${it.joinToString(", ")}" }).joinToString("  ·  ")

    val bare: Boolean get() = madeLine.isEmpty() && description.isEmpty() && cast.isEmpty() && trivia.isEmpty()

    /** What there is to open, in order. About starts with the first one open. */
    enum class Part { Story, Cast, Trivia }

    val parts: List<Part>
        get() = Part.entries.filter {
            when (it) {
                Part.Story -> madeLine.isNotEmpty() || description.isNotEmpty()
                Part.Cast -> cast.isNotEmpty()
                Part.Trivia -> trivia.isNotEmpty()
            }
        }

    companion object {
        const val NONE = "Nothing more is known about this one yet."
        const val LOST = "The hub didn't answer. Open About again to try once more."

        fun parse(reply: JSONObject): About? {
            val o = reply.optJSONObject("about") ?: return null
            return About(
                o.optInt("year").takeIf { it > 0 }, words(o.optJSONArray("directors")), o.optString("description"),
                o.optJSONArray("cast").let { a -> (0 until (a?.length() ?: 0)).mapNotNull { a!!.optJSONObject(it) } }
                    .map { Person(it.optString("name"), it.optString("character").ifEmpty { null }, it.optString("photo").ifEmpty { null }) },
                words(o.optJSONArray("trivia")),
            )
        }

        private fun words(a: JSONArray?) = (0 until (a?.length() ?: 0)).map { a!!.optString(it) }
    }
}
