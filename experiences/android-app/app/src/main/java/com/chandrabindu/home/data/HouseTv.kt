package com.chandrabindu.home.data

import org.json.JSONObject

/** One of the house's TVs (GET /api/tvs), with a remote at POST /api/tvs/{id}/key. */
data class HouseTv(val id: String, val name: String, val model: String, val roomId: String?) {
    companion object {
        fun list(d: JSONObject): List<HouseTv> {
            val all = d.optJSONArray("tvs") ?: return emptyList()
            return (0 until all.length()).mapNotNull(all::optJSONObject).map {
                HouseTv(it.optString("id"), it.optString("name"), it.optString("model"), if (it.isNull("roomId")) null else it.optString("roomId"))
            }
        }
    }
}
