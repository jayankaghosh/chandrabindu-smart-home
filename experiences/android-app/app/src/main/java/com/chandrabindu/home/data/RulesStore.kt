package com.chandrabindu.home.data

import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

/** Routines, automations, shortcuts and switch groups in full, for the Edit Mode screens. */
data class RulesState(
    val routines: List<RoutineDef> = emptyList(),
    val automations: List<Rule> = emptyList(),
    val shortcuts: List<Rule> = emptyList(),
    val groups: List<SwitchGroup> = emptyList(),
    val shortcutToken: String? = null,
    val loaded: Boolean = false,
)

class RulesStore(private val repo: HomeRepository) {
    private val client get() = repo.client
    private val _state = MutableStateFlow(RulesState())
    val state: StateFlow<RulesState> = _state.asStateFlow()

    suspend fun load() = coroutineScope {
        val r = async { runCatching { client.get("/api/routines").optJSONArray("routines").objects(RoutineDef::parse) }.getOrNull() }
        val a = async { runCatching { client.get("/api/automations").optJSONArray("automations").objects { Rule.parse(RuleKind.AUTOMATION, it) } }.getOrNull() }
        val s = async { runCatching { client.get("/api/shortcuts").optJSONArray("shortcuts").objects { Rule.parse(RuleKind.SHORTCUT, it) } }.getOrNull() }
        val g = async {
            runCatching {
                client.get("/api/switch-groups").optJSONArray("groups").objects { o ->
                    val id = o.optString("id").ifEmpty { return@objects null }
                    SwitchGroup(id, o.optString("name", id), o.optJSONArray("members").objects { m -> Favourite(m.optString("deviceId"), m.optString("code")) })
                }
            }.getOrNull()
        }
        val token = if (repo.current.isAdmin && _state.value.shortcutToken == null) {
            async { runCatching { client.get("/api/shortcuts/token").optString("token").ifEmpty { null } }.getOrNull() }
        } else null
        val routines = r.await()
        val autos = a.await()
        val shorts = s.await()
        val groups = g.await()
        val t = token?.await()
        _state.update {
            it.copy(
                routines = routines ?: it.routines,
                automations = autos ?: it.automations,
                shortcuts = shorts ?: it.shortcuts,
                groups = groups ?: it.groups,
                shortcutToken = t ?: it.shortcutToken,
                loaded = true,
            )
        }
    }

    private suspend fun write(path: String, method: String = "POST", body: JSONObject? = null): String? =
        repo.write(path, method, body).also { if (it == null) load() }

    suspend fun saveRoutine(id: String?, name: String, actions: List<Act.Device>): String? {
        if (name.isBlank()) return "Give the routine a name"
        if (actions.isEmpty()) return "Add at least one action"
        val body = RoutineDef.body(name, actions)
        return if (id != null) write("/api/routines/$id", "PUT", body) else write("/api/routines", body = body)
    }

    suspend fun deleteRoutine(id: String) = write("/api/routines/$id", "DELETE")

    suspend fun saveRule(rule: Rule): String? {
        rule.problem?.let { return it }
        return if (rule.id != null) write("${rule.kind.path}/${rule.id}", "PUT", rule.body()) else write(rule.kind.path, body = rule.body())
    }

    suspend fun deleteRule(kind: RuleKind, id: String) = write("${kind.path}/$id", "DELETE")
    suspend fun setAutomationEnabled(id: String, on: Boolean) = write("/api/automations/$id", "PUT", JSONObject().put("enabled", on))
    suspend fun setShortcutApi(id: String, on: Boolean) = write("/api/shortcuts/$id", "PUT", JSONObject().put("apiEnabled", on))

    suspend fun saveGroup(id: String?, name: String, members: List<Favourite>): String? {
        if (name.isBlank()) return "Give the group a name"
        if (members.size < 2) return "Add at least two switches"
        val body = JSONObject().put("name", name.trim())
            .put("members", JSONArray(members.map { JSONObject().put("deviceId", it.deviceId).put("code", it.code) }))
        return if (id != null) write("/api/switch-groups/$id", "PUT", body) else write("/api/switch-groups", body = body)
    }

    suspend fun deleteGroup(id: String) = write("/api/switch-groups/$id", "DELETE")

    /** The shortcut's run URL for "Accessible via API" (only admins have the token). */
    fun runUrl(shortcutId: String): String? {
        val token = _state.value.shortcutToken ?: return null
        return "${client.base}/api/shortcuts/$shortcutId/run?shortcut_token=${java.net.URLEncoder.encode(token, "UTF-8")}"
    }

    /** One routine / automation / shortcut as `<timestamp>.cnbdu`: bytes and the hub's file name. */
    suspend fun export(kind: String, id: String): Result<Pair<ByteArray, String>> = runCatching {
        val (bytes, name) = client.download("/api/items/export?kind=$kind&id=${java.net.URLEncoder.encode(id, "UTF-8")}")
        bytes to (name ?: "${System.currentTimeMillis()}.cnbdu")
    }

    /** Imports a .cnbdu item as a new record; the text matches the web's notice. */
    suspend fun import(kind: String, bytes: ByteArray): Pair<String, Boolean> = try {
        val r = client.sendBody("/api/items/import?kind=$kind", bytes.toRequestBody("application/json".toMediaType()))
        load()
        repo.reloadQuietly()
        val warnings = r.optJSONArray("warnings")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
        (listOf("Imported \"${r.optString("name", "item")}\".") + warnings).joinToString(" ") to true
    } catch (e: Exception) {
        (e.message ?: "Import failed") to false
    }

    private inline fun <T> JSONArray?.objects(f: (JSONObject) -> T?): List<T> {
        this ?: return emptyList()
        return (0 until length()).mapNotNull { i -> optJSONObject(i)?.let(f) }
    }
}
