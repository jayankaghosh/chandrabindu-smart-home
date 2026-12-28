package com.chandrabindu.home.data

import org.json.JSONObject

/**
 * One of the house's TVs (GET /api/tvs), with a remote at POST /api/tvs/{id}/key once the TV set it is plugged into
 * passed the hub's check. [check] is "unchecked", "ok" or "unsupported"; [note] says why there is no remote.
 */
data class HouseTv(
    val id: String, val name: String, val model: String, val roomId: String?,
    val check: String = "ok", val setName: String? = null, val note: String? = null,
) {
    companion object {
        private fun JSONObject.text(key: String) = if (isNull(key)) null else optString(key)

        fun from(d: JSONObject): HouseTv {
            // A hub from before the check has none: its remotes work as they did.
            val set = d.optJSONObject("set") ?: JSONObject()
            return HouseTv(d.optString("id"), d.optString("name"), d.optString("model"), d.text("roomId"), set.text("state") ?: "ok", set.text("name"), set.text("note"))
        }

        fun list(d: JSONObject): List<HouseTv> {
            val all = d.optJSONArray("tvs") ?: return emptyList()
            return (0 until all.length()).mapNotNull(all::optJSONObject).map(::from)
        }
    }
}

/** A TV set a stick could be plugged into (GET /api/tvs/{id}/set), already checked. */
data class SetChoice(val id: String, val name: String, val detail: String, val works: Boolean) {
    companion object {
        fun list(d: JSONObject): List<SetChoice> {
            val all = d.optJSONArray("choices") ?: return emptyList()
            return (0 until all.length()).mapNotNull(all::optJSONObject).map { SetChoice(it.optString("id"), it.optString("name"), it.optString("detail"), it.optBoolean("works")) }
        }
    }
}
