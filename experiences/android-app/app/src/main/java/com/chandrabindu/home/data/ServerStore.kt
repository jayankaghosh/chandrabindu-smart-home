package com.chandrabindu.home.data

import org.json.JSONArray

/**
 * Every hub address used (most recent first) and the sign-ins, kept per hub:
 * by the hub's own id when it reports one (so a hub at a new address keeps you
 * signed in and a different hub never gets the token), else by address.
 */
class ServerStore(private val plain: KeyValue, private val secret: KeyValue) {
    init {
        // Before the history existed there was one address and one session.
        if (plain.get(HISTORY) == null) plain.get(CURRENT)?.let { plain.put(HISTORY, JSONArray().put(it).toString()) }
        secret.get(LEGACY_SESSION)?.let { raw ->
            val address = plain.get(CURRENT)
            StoredSession.fromJson(raw)?.let { if (address != null) setSession(sessionKey(address, null), it) }
            secret.put(LEGACY_SESSION, null)
        }
    }

    val current: String? get() = plain.get(CURRENT)

    val history: List<String>
        get() = try {
            val a = JSONArray(plain.get(HISTORY) ?: "[]")
            (0 until a.length()).map { a.getString(it) }
        } catch (_: Exception) {
            emptyList()
        }

    /** Makes the address current and puts it first in the history. */
    fun remember(address: String): String {
        val a = HubClient.normalize(address)
        plain.put(CURRENT, a)
        save(listOf(a) + history.filter { it != a })
        return a
    }

    fun forget(address: String) = save(history.filter { it != HubClient.normalize(address) })

    private fun save(list: List<String>) = plain.put(HISTORY, JSONArray(list).toString())

    fun hubIdFor(address: String): String? = plain.get("hubid:" + HubClient.normalize(address))
    fun setHubId(address: String, id: String?) = plain.put("hubid:" + HubClient.normalize(address), id)

    fun sessionKey(address: String, hubId: String?) = hubId?.let { "hub:$it" } ?: "addr:" + HubClient.normalize(address)

    fun session(key: String): StoredSession? = StoredSession.fromJson(secret.get("session:$key"))
    fun setSession(key: String, s: StoredSession?) = secret.put("session:$key", s?.toJson())

    /**
     * The hub at this address reported its id: a session saved under the address
     * (signed in before the hub had ids) moves to the id. Returns the hub's session.
     */
    fun adopt(address: String, hubId: String): StoredSession? {
        val byAddress = sessionKey(address, null)
        session(byAddress)?.let { old ->
            if (session("hub:$hubId") == null) setSession("hub:$hubId", old)
            setSession(byAddress, null)
        }
        return session("hub:$hubId")
    }

    /** Everyone signed in on this TV. The one session a TV had before there could be several is the first of them. */
    fun people(key: String): List<StoredSession> {
        val raw = secret.get("people:$key") ?: return listOfNotNull(session(key))
        return try {
            val a = JSONArray(raw)
            (0 until a.length()).mapNotNull { StoredSession.fromJson(a.optJSONObject(it)?.toString()) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun setPeople(key: String, list: List<StoredSession>) {
        secret.put("people:$key", if (list.isEmpty()) null else JSONArray(list.map { it.json() }).toString())
        setSession(key, null)
    }

    /** Adds this person, or replaces what is kept of them, in their place. */
    fun savePerson(key: String, p: StoredSession) {
        val all = people(key)
        setPeople(key, if (all.any { it.username.equals(p.username, true) }) all.map { if (it.username.equals(p.username, true)) p else it } else all + p)
    }

    /** By token: the same person may have signed in again meanwhile. */
    fun removePerson(key: String, token: String) = setPeople(key, people(key).filter { it.token != token })

    private companion object {
        const val CURRENT = "server"
        const val HISTORY = "servers"
        const val LEGACY_SESSION = "session"
    }
}
