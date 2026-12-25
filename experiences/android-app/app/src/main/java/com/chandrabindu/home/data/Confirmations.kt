package com.chandrabindu.home.data

import org.json.JSONArray
import org.json.JSONObject

/** Something to agree to before a film or series starts. The hub says what (its data/confirmations.json), in blocks and never as HTML. */
data class Confirmation(val id: String, val title: String, val blocks: List<Block>, val accept: String, val deny: String) {
    data class Run(val text: String, val bold: Boolean, val italic: Boolean, val underline: Boolean, /** "#rrggbb" or "#rgb". */ val color: String?)

    sealed interface Block {
        val centered: Boolean

        data class Words(val size: String, override val centered: Boolean, val bullet: String?, val runs: List<Run>) : Block

        /** [src] is a path on the hub. */
        data class Picture(val src: String, val width: Int, override val centered: Boolean, val alt: String) : Block
    }

    companion object {
        private fun JSONArray?.objects() = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

        fun parse(o: JSONObject): List<Confirmation> = o.optJSONArray("confirmations").objects().map { c ->
            Confirmation(c.getString("id"), c.optString("title"), c.optJSONArray("blocks").objects().mapNotNull(::block), c.optString("accept", "Continue"), c.optString("deny", "Go back"))
        }

        private fun block(b: JSONObject): Block? {
            val centered = b.optString("align") == "center"
            return when (b.optString("type")) {
                "image" -> Block.Picture(b.optString("src"), b.optInt("width", 160), centered, b.optString("alt")).takeIf { it.src.startsWith("/") }
                "text" -> Block.Words(
                    b.optString("size"), centered, b.optString("bullet").ifEmpty { null },
                    b.optJSONArray("runs").objects().map { Run(it.optString("text"), it.optBoolean("bold"), it.optBoolean("italic"), it.optBoolean("underline"), it.optString("color").ifEmpty { null }) },
                )
                else -> null
            }
        }
    }
}
