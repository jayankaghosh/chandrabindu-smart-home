package com.chandrabindu.home.ui.sleek

import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.HubException
import com.chandrabindu.home.data.HubUser
import com.chandrabindu.home.data.SettingsLogic
import com.chandrabindu.home.data.TwoFactorStep
import kotlinx.coroutines.launch
import org.json.JSONObject

// The Settings panels (components/Settings.tsx and its children), each a page inside Settings.

/** A one-line result under a panel's action: the success text, or the hub's error in red. */
typealias Outcome = Pair<String, Boolean>

fun outcome(error: String?, success: String): Outcome = if (error == null) success to true else error to false

@Composable
fun OutcomeNote(o: Outcome?) {
    o ?: return
    if (o.second) OkNote(o.first) else ErrorNote(o.first)
}

/** A row in the Settings list that opens a panel. */
@Composable
fun PanelRow(icon: ImageVector, title: String, onClick: () -> Unit) {
    val sk = LocalSleek.current
    Row(Modifier.fillMaxWidth().pressable(onClick = onClick).padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        SIcon(icon, 18.dp, sk.muted)
        Spacer(Modifier.width(12.dp))
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = sk.title, modifier = Modifier.weight(1f))
        SIcon(Lucide.ChevronRight, 16.dp, sk.faint)
    }
}

/** A panel page: back to Settings, its title, then its cards. */
@Composable
fun PanelPage(title: String, onBack: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val sk = LocalSleek.current
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.pressable(onClick = onBack).padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            SIcon(Lucide.ChevronLeft, 18.dp, if (sk.dark) Tw.slate200 else Tw.brand600)
            Text("Settings", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = if (sk.dark) Tw.slate200 else Tw.brand600)
        }
        Text(title, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = sk.title, letterSpacing = (-0.4).sp)
        content()
    }
}

/** A confirm over everything: panels sit inside the screen's scroll, so it gets its own window. */
@Composable
fun PanelConfirm(title: String, message: String, confirm: String, danger: Boolean = true, onCancel: () -> Unit, onConfirm: () -> Unit) {
    Dialog(onDismissRequest = onCancel, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        ConfirmDialog(title, message, confirm, danger = danger, onCancel = onCancel, onConfirm = { onCancel(); onConfirm() })
    }
}

@Composable
fun ActionButton(text: String, busy: Boolean, enabled: Boolean = true, modifier: Modifier = Modifier, onClick: () -> Unit) {
    BtnPrimary(modifier, enabled = enabled && !busy, onClick = onClick) {
        if (busy) Spinner(15.dp, LocalContentColor.current)
        BtnText(text)
    }
}

@Composable
fun InfoRow(label: String, value: String) {
    val sk = LocalSleek.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, fontSize = 15.sp, color = sk.title, modifier = Modifier.weight(1f))
        Text(value, fontSize = 15.sp, color = sk.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

/** A Settings panel; [admin] ones are hidden from standard users. */
class SettingsPanel(val key: String, val title: String, val icon: ImageVector)

/** Settings.tsx order: your own account first, then the house, then the hub. */
val accountPanels = listOf(
    SettingsPanel("security", "Sign-in security", Lucide.Shield),
)
val housePanels = listOf(
    SettingsPanel("users", "Users", Lucide.Users),
)
val hubPanels = listOf<SettingsPanel>()

@Composable
fun PanelContent(key: String, repo: HomeRepository, s: HomeState) {
    when (key) {
        "security" -> SignInSecurityPanel(repo, s)
        "users" -> UsersPanel(repo, s)
    }
}

private fun userPath(name: String) = "/api/users/" + Uri.encode(name)

// region Sign-in security and users

/**
 * TwoFactorSettings.tsx: your own authenticator (set up, or move to a new phone), and for
 * admins the switch that requires one for every account. Both hand back a fresh session.
 */
@Composable
fun SignInSecurityPanel(repo: HomeRepository, s: HomeState) {
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<JSONObject?>(null) }
    var step by remember { mutableStateOf<TwoFactorStep?>(null) }
    var codes by remember { mutableStateOf<List<String>?>(null) }
    var busy by remember { mutableStateOf(false) }
    var confirmRequire by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    suspend fun reload() {
        status = repo.call("/api/auth/2fa/settings", "GET").getOrNull()
    }
    LaunchedEffect(Unit) { reload() }

    fun enroll() {
        busy = true
        result = null
        scope.launch {
            repo.call("/api/auth/2fa/enroll").fold(
                { step = TwoFactorStep.of(it) ?: run { result = "Unexpected response from the hub." to false; null } },
                { result = (it.message ?: "Something went wrong.") to false },
            )
            busy = false
        }
    }

    /** The code for the new authenticator. Its session replaces ours (the stamp changed). */
    suspend fun confirm(code: String): String? {
        val st = step ?: return "Try again."
        return repo.call("/api/auth/2fa", body = JSONObject().put("challenge", st.challenge).put("code", code), signOutOn401 = false).fold(
            { r ->
                r.optString("token").ifEmpty { null }?.let(repo::replaceToken)
                step = null
                codes = TwoFactorStep.backupCodes(r)
                if (codes == null) reload()
                null
            },
            { e ->
                if (e is HubException.Unauthorized) {
                    step = null
                    result = "That took too long. Try again." to false
                    null
                } else {
                    e.message ?: "Something went wrong."
                }
            },
        )
    }

    fun setRequired(on: Boolean) {
        busy = true
        result = null
        scope.launch {
            repo.call("/api/auth/2fa/settings", "PUT", JSONObject().put("required", on)).fold(
                { r ->
                    r.optString("token").ifEmpty { null }?.let(repo::replaceToken)
                    result = (if (on) "Required. Everyone else was signed out." else "No longer required.") to true
                },
                { result = (it.message ?: "Something went wrong.") to false },
            )
            reload()
            busy = false
        }
    }

    val c = codes
    val st = step
    val st0 = status
    when {
        c != null -> Card { BackupCodesForm(c) { codes = null; scope.launch { reload() } } }
        st != null -> Card { TwoFactorCodeForm(st, submit = ::confirm, cancel = { step = null }) }
        st0 == null -> Loading()
        else -> {
            val enrolled = st0.optBoolean("enrolled")
            Card {
                InfoRow("Authenticator app", if (enrolled) "Set up" else "Not set up")
                if (enrolled) InfoRow("Backup codes left", st0.optInt("backupLeft").toString())
                Note(if (enrolled) "Setting up a new phone signs out your other devices." else "Sign-in will ask for a 6-digit code from an authenticator app.")
                ActionButton(if (enrolled) "Set up a new phone" else "Set up authenticator", busy, onClick = ::enroll)
            }
            if (s.isAdmin) {
                Card {
                    ToggleRow(
                        "Require for everyone", st0.optBoolean("required"), enabled = !busy,
                        sub = "Every account signs in with a password and a code, on the web and in the apps. People without an authenticator set one up at their next sign-in.",
                    ) { on -> if (on) confirmRequire = true else setRequired(false) }
                }
            }
        }
    }
    OutcomeNote(result)
    if (confirmRequire) {
        PanelConfirm(
            "Require an authenticator?", "Everyone, you included on other devices, will need to sign in again with a code.", "Require",
            danger = false, onCancel = { confirmRequire = false },
        ) { setRequired(true) }
    }
}

/**
 * UsersManager.tsx: standard users view, run routines and control devices; admins can do
 * everything the super admin can. Nobody changes their own role or deletes themselves,
 * and nobody touches the super admin.
 */
@Composable
fun UsersPanel(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var users by remember { mutableStateOf<List<HubUser>?>(null) }
    var me by remember { mutableStateOf(s.session?.username ?: "") }
    var name by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var newRole by remember { mutableStateOf("user") }
    var resetting by remember { mutableStateOf<String?>(null) }
    var resetPassword by remember { mutableStateOf("") }
    var removing by remember { mutableStateOf<String?>(null) }
    var resettingAuth by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    suspend fun reload() {
        repo.call("/api/users", "GET").getOrNull()?.let { o ->
            val (u, m) = SettingsLogic.users(o)
            users = u
            m?.let { me = it }
        }
    }
    LaunchedEffect(Unit) { reload() }
    fun write(path: String, method: String, body: JSONObject?, success: String, after: () -> Unit = {}) {
        busy = true
        scope.launch {
            val err = repo.write(path, method, body)
            if (err == null) after()
            result = outcome(err, success)
            reload()
            busy = false
        }
    }

    val list = users
    Card {
        when {
            list == null -> Loading()
            list.isEmpty() -> Note("No users yet. Only the super admin can sign in.")
            else -> for (u in list) {
                val manage = SettingsLogic.canManage(u.username, me)
                val isMe = u.username.equals(me, ignoreCase = true)
                Column(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SIcon(if (u.isAdmin) Lucide.ShieldCheck else Lucide.User, 18.dp, sk.muted)
                        Spacer(Modifier.width(10.dp))
                        Text(u.username + if (isMe) " (you)" else "", fontSize = 15.sp, fontWeight = FontWeight.Medium, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (u.twoFactor) {
                            Spacer(Modifier.width(6.dp))
                            SIcon(Lucide.Shield, 14.dp, Tw.emerald500)
                        }
                        Spacer(Modifier.weight(1f))
                        if (u.twoFactor && manage) IconBtn(Lucide.PhoneOff, "Reset authenticator for ${u.username}") { resettingAuth = u.username }
                        if (!u.username.equals(SettingsLogic.SUPER_ADMIN, ignoreCase = true)) {
                            IconBtn(Lucide.KeyRound, "Reset password for ${u.username}") {
                                resetting = if (resetting == u.username) null else u.username
                                resetPassword = ""
                            }
                        }
                        if (manage) IconBtn(Lucide.Trash2, "Remove ${u.username}") { removing = u.username }
                    }
                    if (manage) {
                        Segments(listOf("user" to "Standard", "admin" to "Admin"), u.role) { role ->
                            if (role != u.role) write(userPath(u.username), "PUT", JSONObject().put("role", role), "Role updated.")
                        }
                    } else {
                        Text(if (u.isAdmin) "Admin" else "Standard", fontSize = 13.sp, color = sk.muted)
                    }
                    if (resetting == u.username) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            GlassField(resetPassword, { resetPassword = it }, "New password (min 6 chars)", Modifier.weight(1f), password = true)
                            Spacer(Modifier.width(8.dp))
                            ActionButton("Set", busy, enabled = resetPassword.length >= 6) {
                                write(userPath(u.username), "PUT", JSONObject().put("password", resetPassword), "Password updated.") { resetting = null }
                            }
                        }
                    }
                }
            }
        }
        Note("Standard users can view rooms, run routines and control devices, but can't add or change anything. Admins can do everything the super admin can, including managing users. A role change applies on that person's next refresh; nobody is signed out.")
    }
    Card {
        FieldLabel("Add a user")
        GlassField(name, { name = it }, "Username", Modifier.fillMaxWidth())
        GlassField(password, { password = it }, "Password (min 6 chars)", Modifier.fillMaxWidth(), password = true)
        Segments(listOf("user" to "Standard", "admin" to "Admin"), newRole) { newRole = it }
        ActionButton("Add user", busy, enabled = name.isNotBlank() && password.length >= 6) {
            write("/api/users", "POST", JSONObject().put("username", name.trim()).put("password", password).put("role", newRole), "User added.") {
                name = ""
                password = ""
                newRole = "user"
            }
        }
    }
    OutcomeNote(result)
    removing?.let { n ->
        PanelConfirm("Remove $n?", "They can no longer sign in.", "Remove", onCancel = { removing = null }) {
            write(userPath(n), "DELETE", null, "User removed.")
        }
    }
    resettingAuth?.let { n ->
        PanelConfirm(
            "Reset $n's authenticator?", "They'll be signed out and set up a new one at their next sign-in.", "Reset authenticator",
            onCancel = { resettingAuth = null },
        ) { write(userPath(n) + "/2fa", "DELETE", null, "Authenticator reset.") }
    }
}

// endregion
