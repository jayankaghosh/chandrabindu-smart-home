package com.chandrabindu.home.ui.sleek

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.JsonValue
import com.chandrabindu.home.data.RoutineDef
import com.chandrabindu.home.data.Rule
import com.chandrabindu.home.data.RuleKind
import com.chandrabindu.home.data.RuleText
import com.chandrabindu.home.data.RulesStore
import com.chandrabindu.home.data.SleekApi
import com.chandrabindu.home.data.SwitchGroup
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.launch

// Routines, Automations, Shortcuts and Switch Groups: run them, and in Edit Mode
// author, duplicate, export, import and delete them (one shared RulesStore).

/** Save a .cnbdu export where the user picks (the system file picker), and pick one to import. */
private class ItemFiles(val export: (ByteArray, String) -> Unit, val import: () -> Unit)

@Composable
private fun rememberItemFiles(onImport: (ByteArray) -> Unit): ItemFiles {
    val context = LocalContext.current
    var pending by remember { mutableStateOf<ByteArray?>(null) }
    val saver = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        val bytes = pending ?: return@rememberLauncherForActivityResult
        pending = null
        uri ?: return@rememberLauncherForActivityResult
        val ok = runCatching { context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } }.isSuccess
        Toast.makeText(context, if (ok) "Exported" else "Couldn't save the file", Toast.LENGTH_SHORT).show()
    }
    val opener = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri ?: return@rememberLauncherForActivityResult
        runCatching { context.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()?.let(onImport)
    }
    return remember { ItemFiles({ bytes, name -> pending = bytes; saver.launch(name) }, { opener.launch(arrayOf("*/*")) }) }
}

/** "New …" and "Import" above an Edit Mode list, plus the last import's notice. */
@Composable
private fun EditToolbar(newLabel: String, notice: Pair<String, Boolean>?, onImport: (() -> Unit)?, onNew: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
            onImport?.let { BtnGhost(onClick = it) { BtnIcon(Lucide.Upload); BtnText("Import") } }
            BtnPrimary(onClick = onNew) { BtnIcon(Lucide.Plus); BtnText(newLabel) }
        }
        notice?.let { (text, ok) -> if (ok) OkNote(text) else ErrorNote(text) }
    }
}

/** Edit / Duplicate / Export / Delete icons on a card. */
@Composable
private fun CardActions(onEdit: () -> Unit, onDuplicate: () -> Unit, onExport: (() -> Unit)?, onDelete: () -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        IconBtn(Lucide.Pencil, "Edit", onClick = onEdit)
        IconBtn(Lucide.Copy, "Duplicate", onClick = onDuplicate)
        onExport?.let { IconBtn(Lucide.Download, "Export", onClick = it) }
        IconBtn(Lucide.Trash2, "Delete", onClick = onDelete)
    }
}

private data class Deleting(val name: String, val noun: String, val run: suspend () -> String?)

@Composable
private fun DeleteConfirm(d: Deleting?, onDone: () -> Unit) {
    d ?: return
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    ConfirmDialog("Delete ${d.noun} \"${d.name}\"?", error ?: "This can't be undone.", "Delete", busy, onCancel = onDone) {
        busy = true
        scope.launch {
            error = d.run()
            busy = false
            if (error == null) onDone()
        }
    }
}

private suspend fun exportTo(store: RulesStore, files: ItemFiles, context: Context, kind: String, id: String) {
    store.export(kind, id).onSuccess { (bytes, name) -> files.export(bytes, name) }
        .onFailure { Toast.makeText(context, it.message ?: "Export failed", Toast.LENGTH_SHORT).show() }
}

// region Routines

@Composable
fun SleekRoutinesScreen(repo: HomeRepository, s: HomeState, store: RulesStore) {
    val sk = LocalSleek.current
    val rs by store.state.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var builder by remember { mutableStateOf<Pair<RoutineDef?, Boolean>?>(null) }
    var deleting by remember { mutableStateOf<Deleting?>(null) }
    var notice by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    val files = rememberItemFiles { bytes -> scope.launch { notice = store.import("routine", bytes) } }

    if (s.editing) EditToolbar("New routine", notice, files.import) { builder = Pair(null, false) }
    if (s.routines.isEmpty()) CenterNote(Lucide.WandSparkles, "No routines yet")
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        for (r in s.routines) {
            val busy = s.isPending("routine:${r.id}")
            val done = s.routineResult[r.id]
            val def = rs.routines.firstOrNull { it.id == r.id }
            Column(Modifier.fillMaxWidth().glass(sk).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Row(verticalAlignment = Alignment.Top) {
                    Column(Modifier.weight(1f)) {
                        Text(r.name, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title, letterSpacing = (-0.3).sp)
                        Text("${r.actionCount} action${if (r.actionCount == 1) "" else "s"}", fontSize = 14.sp, color = sk.muted, modifier = Modifier.padding(top = 2.dp))
                    }
                    if (s.editing && def != null) {
                        CardActions(
                            onEdit = { builder = def to false }, onDuplicate = { builder = def to true },
                            onExport = { scope.launch { exportTo(store, files, context, "routine", r.id) } },
                            onDelete = { deleting = Deleting(r.name, "routine") { store.deleteRoutine(r.id) } },
                        )
                    }
                }
                BtnPrimary(
                    Modifier.fillMaxWidth(), enabled = !busy && !s.appLocked && !s.setupIncomplete,
                    padding = PaddingValues(vertical = 16.dp), onClick = { repo.run(r) },
                ) {
                    when {
                        busy -> Spinner(18.dp, LocalContentColor.current)
                        done != null -> BtnIcon(Lucide.Check, 18.dp)
                        else -> BtnIcon(Lucide.Play, 18.dp)
                    }
                    BtnText(done ?: "Run", 16)
                }
            }
        }
    }
    builder?.let { (def, dup) -> RoutineBuilderSheet(store, s, def, dup) { builder = null } }
    DeleteConfirm(deleting) { deleting = null }
}

// endregion

// region Automations and shortcuts

@Composable
private fun ClauseBox(rule: Rule, text: RuleText) {
    val sk = LocalSleek.current
    val line = if (sk.dark) Tw.slate300 else Tw.slate600
    Column(
        Modifier.fillMaxWidth().clip(Rounded2xl).background(if (sk.dark) Color.White.copy(alpha = 0.05f) else Color.White.copy(alpha = 0.4f)).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        val triggers = rule.conditions.filter { it.isTrigger }
        val guards = rule.conditions.filter { !it.isTrigger }
        if (triggers.isNotEmpty()) {
            Text("WHEN", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = if (sk.dark) Tw.amber300 else Tw.amber600)
            for (c in triggers) Text(text.describe(c), fontSize = 14.sp, color = line)
        }
        if (guards.isNotEmpty() || rule.kind == RuleKind.SHORTCUT) {
            Text(
                if (guards.isEmpty()) "ALWAYS" else "IF ${if (rule.match == "all") "ALL MATCH" else "ANY MATCH"}", fontSize = 11.sp, fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.4.sp, color = if (sk.dark) Tw.slate300 else Tw.brand600, modifier = Modifier.padding(top = if (triggers.isEmpty()) 0.dp else 6.dp),
            )
            for (c in guards) Text(text.describe(c), fontSize = 14.sp, color = line)
        }
        SIcon(Lucide.ArrowRight, 14.dp, if (sk.dark) Tw.slate600 else Tw.slate300, Modifier.padding(vertical = 6.dp))
        Text("THEN", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = if (sk.dark) Tw.emerald300 else Tw.emerald600)
        for (a in rule.actions) Text(text.describe(a), fontSize = 14.sp, color = line)
    }
}

@Composable
fun SleekAutomationsScreen(s: HomeState, store: RulesStore) {
    val sk = LocalSleek.current
    val rs by store.state.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var builder by remember { mutableStateOf<Rule?>(null) }
    var deleting by remember { mutableStateOf<Deleting?>(null) }
    var notice by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    val files = rememberItemFiles { bytes -> scope.launch { notice = store.import("automation", bytes) } }
    val text = RuleText(s.rooms, rs.routines)

    if (s.editing) EditToolbar("New automation", notice, files.import) { builder = Rule(RuleKind.AUTOMATION) }
    if (!rs.loaded) return Loading()
    if (rs.automations.isEmpty()) CenterNote(Lucide.Zap, "No automations yet")
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        for (a in rs.automations) {
            Column(Modifier.fillMaxWidth().alpha(if (a.enabled) 1f else 0.6f).glass(sk).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.Top) {
                    Column(Modifier.weight(1f)) {
                        Text(a.name, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis, letterSpacing = (-0.3).sp)
                        Text(if (a.enabled) "Active" else "Disabled", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = sk.faint)
                    }
                    Box(
                        Modifier.size(44.dp).pressable(s.isAdmin, 0.92f) { scope.launch { store.setAutomationEnabled(a.id!!, !a.enabled) } }
                            .alpha(if (s.isAdmin) 1f else 0.4f).clip(Rounded2xl)
                            .background(if (sk.dark) Color.White.copy(alpha = 0.1f) else if (a.enabled) Tw.emerald500.copy(alpha = 0.15f) else Tw.slate200.copy(alpha = 0.7f)),
                        contentAlignment = Alignment.Center,
                    ) { SIcon(Lucide.Power, 18.dp, if (a.enabled) (if (sk.dark) Tw.emerald300 else Tw.emerald600) else Tw.slate500) }
                }
                ClauseBox(a, text)
                if (s.editing) {
                    CardActions(
                        onEdit = { builder = a }, onDuplicate = { builder = a.duplicate() },
                        onExport = { scope.launch { exportTo(store, files, context, "automation", a.id!!) } },
                        onDelete = { deleting = Deleting(a.name, "automation") { store.deleteRule(RuleKind.AUTOMATION, a.id!!) } },
                    )
                }
            }
        }
    }
    builder?.let { RuleBuilderSheet(store, s, it, rs.routines) { builder = null } }
    DeleteConfirm(deleting) { deleting = null }
}

@Composable
fun SleekShortcutsScreen(api: SleekApi, s: HomeState, store: RulesStore) {
    val sk = LocalSleek.current
    val rs by store.state.collectAsState()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var builder by remember { mutableStateOf<Rule?>(null) }
    var deleting by remember { mutableStateOf<Deleting?>(null) }
    var notice by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    val busy = remember { mutableStateMapOf<String, Boolean>() }
    val result = remember { mutableStateMapOf<String, Pair<String, Boolean>>() }
    val files = rememberItemFiles { bytes -> scope.launch { notice = store.import("shortcut", bytes) } }
    val text = RuleText(s.rooms, rs.routines)

    if (s.editing) EditToolbar("New shortcut", notice, files.import) { builder = Rule(RuleKind.SHORTCUT) }
    if (!rs.loaded) return Loading()
    if (rs.shortcuts.isEmpty()) {
        CenterNote(
            Lucide.Command, "No shortcuts yet",
            "A shortcut checks its IF when you run it, and only then does its THEN. Run it here or from a URL, e.g. a phone automation when you get home.",
        )
    }
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        for (sc in rs.shortcuts) {
            val id = sc.id ?: continue
            val r = result[id]
            Column(Modifier.fillMaxWidth().glass(sk).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.Top) {
                    Text(sc.name, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis, letterSpacing = (-0.3).sp, modifier = Modifier.weight(1f))
                    if (sc.apiEnabled) {
                        Row(
                            Modifier.clip(CircleShape).background(Tw.sky500.copy(alpha = 0.15f)).padding(horizontal = 10.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            val c = if (sk.dark) Tw.sky300 else Tw.sky700
                            SIcon(Lucide.Globe, 12.dp, c)
                            Text("API", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = c)
                        }
                    }
                }
                ClauseBox(sc, text)
                if (s.editing) {
                    ToggleRow("Accessible via API", sc.apiEnabled, accent = Tw.emerald500) { on -> scope.launch { store.setShortcutApi(id, on) } }
                    if (sc.apiEnabled) store.runUrl(id)?.let { url -> RunUrl(context, url) }
                    CardActions(
                        onEdit = { builder = sc }, onDuplicate = { builder = sc.duplicate() },
                        onExport = { scope.launch { exportTo(store, files, context, "shortcut", id) } },
                        onDelete = { deleting = Deleting(sc.name, "shortcut") { store.deleteRule(RuleKind.SHORTCUT, id) } },
                    )
                }
                BtnPrimary(
                    Modifier.fillMaxWidth(), enabled = busy[id] != true && !s.appLocked, padding = PaddingValues(vertical = 16.dp),
                    onClick = {
                        busy[id] = true
                        scope.launch {
                            result[id] = try {
                                api.runShortcut(id).let { it.message to it.ran }
                            } catch (e: Exception) {
                                (e.message ?: "Failed") to false
                            }
                            busy[id] = false
                        }
                    },
                ) {
                    when {
                        busy[id] == true -> Spinner(18.dp, LocalContentColor.current)
                        r != null -> if (r.second) BtnIcon(Lucide.Check, 18.dp)
                        else -> BtnIcon(Lucide.Play, 18.dp)
                    }
                    BtnText(r?.first ?: "Run", 16)
                }
            }
        }
    }
    builder?.let { RuleBuilderSheet(store, s, it, rs.routines) { builder = null } }
    DeleteConfirm(deleting) { deleting = null }
}

/** The copyable run URL (it carries the shortcut token, so it is only shown to admins in Edit Mode). */
@Composable
private fun RunUrl(context: Context, url: String) {
    val sk = LocalSleek.current
    Row(
        Modifier.fillMaxWidth().glass(sk, RoundedXl).pressable {
            (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Run URL", url))
            Toast.makeText(context, "Run URL copied", Toast.LENGTH_SHORT).show()
        }.padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(url, fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = sk.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        Spacer(Modifier.size(8.dp))
        SIcon(Lucide.Copy, 14.dp, sk.faint)
    }
}

// endregion

// region Switch groups

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SleekSwitchGroupsScreen(repo: HomeRepository, s: HomeState, store: RulesStore) {
    val sk = LocalSleek.current
    val rs by store.state.collectAsState()
    val scope = rememberCoroutineScope()
    var builder by remember { mutableStateOf<Pair<SwitchGroup?, Boolean>?>(null) }
    var deleting by remember { mutableStateOf<Deleting?>(null) }
    var busy by remember { mutableStateOf<String?>(null) }

    if (s.editing) EditToolbar("New group", null, null) { builder = Pair(null, false) }
    if (!rs.loaded) return Loading()
    if (rs.groups.isEmpty()) CenterNote(Lucide.Link2, "No switch groups yet")
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        for (g in rs.groups) {
            Column(Modifier.fillMaxWidth().glass(sk, Rounded3xl, if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.5f)).padding(20.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 8.dp)) {
                    Text(g.name, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title, modifier = Modifier.weight(1f))
                    if (s.editing) {
                        CardActions(
                            onEdit = { builder = g to false }, onDuplicate = { builder = g to true }, onExport = null,
                            onDelete = { deleting = Deleting(g.name, "switch group") { store.deleteGroup(g.id) } },
                        )
                    }
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (m in g.members) {
                        val ref = s.findRef(m.deviceId, m.code)
                        Text(
                            "${ref?.device?.name ?: "?"} · ${ref?.fn?.name ?: m.code}", fontSize = 14.sp, color = if (sk.dark) Tw.slate200 else Tw.slate700,
                            modifier = Modifier.glass(sk, CircleShape, if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.5f)).padding(horizontal = 12.dp, vertical = 4.dp),
                        )
                    }
                }
                val targets = s.groupTargets(g.members)
                Row(Modifier.padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    val enabled = busy != g.id && !s.appLocked && targets.isNotEmpty()
                    // The gateway keeps members in step anyway; this sends each switchable member at once.
                    fun set(on: Boolean) {
                        busy = g.id
                        scope.launch {
                            targets.mapNotNull { s.findRef(it.deviceId, it.code) }.map { async { repo.setValueNow(it, JsonValue.Bool(on)) } }.awaitAll()
                            busy = null
                        }
                    }
                    BtnGhost(enabled = enabled, onClick = { set(false) }) { BtnIcon(Lucide.PowerOff); BtnText("All off") }
                    BtnPrimary(enabled = enabled, onClick = { set(true) }) {
                        if (busy == g.id) Spinner(16.dp, LocalContentColor.current) else BtnIcon(Lucide.Power)
                        BtnText("All on")
                    }
                }
            }
        }
    }
    builder?.let { (g, dup) -> GroupEditorSheet(store, s, g, dup) { builder = null } }
    DeleteConfirm(deleting) { deleting = null }
}

// endregion

/** Loads the rule lists when a rules screen opens. */
@Composable
fun LoadRules(store: RulesStore, key: Any) {
    LaunchedEffect(key) { store.load() }
}
