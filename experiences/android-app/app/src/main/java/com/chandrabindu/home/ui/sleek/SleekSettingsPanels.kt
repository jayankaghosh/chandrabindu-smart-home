package com.chandrabindu.home.ui.sleek

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.HubException
import com.chandrabindu.home.data.HubUser
import com.chandrabindu.home.data.LinkQr
import com.chandrabindu.home.data.Power
import com.chandrabindu.home.data.Quality
import com.chandrabindu.home.data.SettingsGroup
import com.chandrabindu.home.data.SettingsLogic
import com.chandrabindu.home.data.Tariff
import com.chandrabindu.home.data.TwoFactorStep
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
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

/** A panel page: back to where it was opened from, its title, then its cards. */
@Composable
fun PanelPage(title: String, from: String, onBack: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val sk = LocalSleek.current
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.pressable(onClick = onBack).padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            SIcon(Lucide.ChevronLeft, 18.dp, if (sk.dark) Tw.slate200 else Tw.brand600)
            Text(from, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = if (sk.dark) Tw.slate200 else Tw.brand600)
        }
        Text(title, fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = sk.title, letterSpacing = (-0.4).sp)
        content()
    }
}

/** A confirm that closes itself before acting. */
@Composable
fun PanelConfirm(title: String, message: String, confirm: String, danger: Boolean = true, onCancel: () -> Unit, onConfirm: () -> Unit) {
    ConfirmDialog(title, message, confirm, danger = danger, onCancel = onCancel, onConfirm = { onCancel(); onConfirm() })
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

/** A Settings panel. Only [accountPanels] are for everyone. */
class SettingsPanel(val key: String, val title: String, val icon: ImageVector)

/** The TV's order: your own account first, then the house, then the hub. The phone groups them ([SettingsGroup]). */
val accountPanels = listOf(
    SettingsPanel("password", "Change password", Lucide.KeyRound),
    SettingsPanel("security", "Sign-in security", Lucide.Shield),
    SettingsPanel("link", "Link a device", Lucide.Link),
)
val housePanels = listOf(
    SettingsPanel("users", "Users", Lucide.Users),
    SettingsPanel("gateway", "Device gateway", Lucide.Server),
    SettingsPanel("protected", "Protected controls", Lucide.ShieldCheck),
    SettingsPanel("house", "Home name", Lucide.House),
    SettingsPanel("location", "Location", Lucide.Globe),
    SettingsPanel("goodnight", "Goodnight round", Lucide.Moon),
    SettingsPanel("lifeline", "Main network switch", Lucide.ShieldCheck),
    SettingsPanel("mains", "Main power (mains)", Lucide.Zap),
    SettingsPanel("tariff", "Electricity tariff", Lucide.Coins),
    SettingsPanel("quality", "Power quality", Lucide.Activity),
    SettingsPanel("homekit", "Apple Home", Lucide.HousePlug),
    SettingsPanel("shortcutToken", "Shortcut API", Lucide.Command),
    SettingsPanel("loop", "Loop protection", Lucide.RefreshCw),
)
val hubPanels = listOf(
    SettingsPanel("backup", "Backup & restore", Lucide.Download),
    SettingsPanel("sync", "Re-sync from cloud", Lucide.RefreshCw),
    SettingsPanel("scan", "Scan LAN for devices", Lucide.Activity),
    SettingsPanel("tuya", "Tuya credentials", Lucide.KeyRound),
    SettingsPanel("ai", "AI features", Lucide.Sparkles),
    SettingsPanel("voice", "Voice (Realtime)", Lucide.Mic),
    SettingsPanel("manual", "Add a device manually", Lucide.Plus),
)

fun panelsFor(isAdmin: Boolean) = accountPanels + if (isAdmin) housePanels + hubPanels else emptyList()

@Composable
fun PanelContent(key: String, repo: HomeRepository, s: HomeState) {
    when (key) {
        "password" -> ChangePasswordPanel(repo, s)
        "security" -> SignInSecurityPanel(repo, s)
        "link" -> LinkDevicePanel(repo)
        "users" -> UsersPanel(repo, s)
        "gateway" -> GatewayPanel(repo)
        "protected" -> ProtectedPanel(repo, s)
        "house" -> HomeNamePanel(repo, s)
        "location" -> LocationPanel(repo)
        "goodnight" -> GoodnightOrderPanel(repo, s)
        "lifeline" -> NetworkSwitchPanel(repo, s)
        "mains" -> MainsPanel(repo, s)
        "tariff" -> TariffPanel(repo)
        "quality" -> PowerQualityPanel(repo)
        "homekit" -> AppleHomePanel(repo)
        "shortcutToken" -> ShortcutTokenPanel(repo)
        "loop" -> LoopProtectionPanel(repo)
        "backup" -> BackupRestorePanel(repo)
        "sync" -> CloudSyncPanel(repo)
        "scan" -> ScanPanel(repo)
        "tuya" -> TuyaCredentialsPanel(repo)
        "ai" -> AiProviderPanel(repo)
        "voice" -> VoiceConfigPanel(repo)
        "manual" -> ManualDevicePanel(repo)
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

// region Account

/** ChangePassword.tsx. The hub re-issues this phone's session, so it stays signed in. */
@Composable
fun ChangePasswordPanel(repo: HomeRepository, s: HomeState) {
    val scope = rememberCoroutineScope()
    var current by remember { mutableStateOf("") }
    var new by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    val min = if (s.isAdmin) 4 else 6
    Card {
        GlassField(current, { current = it }, "Current password", Modifier.fillMaxWidth(), password = true, imeAction = ImeAction.Next)
        GlassField(new, { new = it }, "New password (min $min chars)", Modifier.fillMaxWidth(), password = true, imeAction = ImeAction.Next)
        GlassField(confirm, { confirm = it }, "Confirm new password", Modifier.fillMaxWidth(), password = true)
        Note("You'll stay signed in on this phone.")
        ActionButton("Update password", busy, enabled = current.isNotEmpty() && new.length >= min && confirm.isNotEmpty()) {
            if (new != confirm) {
                result = "New passwords don't match" to false
            } else {
                busy = true
                scope.launch {
                    val err = repo.changePassword(current, new)
                    if (err == null) { current = ""; new = ""; confirm = "" }
                    result = outcome(err, "Password updated.")
                    busy = false
                }
            }
        }
    }
    OutcomeNote(result)
}

/** DevicePairing.tsx: a 6-digit, 5-minute code for the Telegram bot, a TV or a till. */
@Composable
fun LinkDevicePanel(repo: HomeRepository) {
    val sk = LocalSleek.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf<Pair<String, Double>?>(null) }
    var left by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(code) {
        val c = code ?: return@LaunchedEffect
        while (true) {
            left = SettingsLogic.remaining(c.second, System.currentTimeMillis())
            if (left == 0) { code = null; break }
            delay(1000)
        }
    }
    Card {
        val c = code
        if (c != null) {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(c.first, fontSize = 44.sp, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, letterSpacing = 6.sp, color = sk.title)
                Text("expires in ${SettingsLogic.mmss(left)}", fontSize = 14.sp, color = sk.muted)
                BtnGhost(onClick = { copyText(context, c.first) }) { BtnIcon(Lucide.Copy); BtnText("Copy") }
            }
        } else {
            ActionButton("Generate pairing code", busy) {
                busy = true
                error = null
                scope.launch {
                    repo.call("/api/pairing/code").fold(
                        { code = it.optString("code") to it.optDouble("expiresAt") },
                        { error = it.message ?: "Could not generate a code" },
                    )
                    busy = false
                }
            }
        }
        if (!isTv()) BtnGhost(onClick = {
            error = null
            // Google's own scanner screen, which needs no camera permission from us.
            GmsBarcodeScanning.getClient(context, GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build()).startScan()
                .addOnSuccessListener {
                    val id = LinkQr.idIn(it.rawValue)
                    if (id != null) repo.linkRequest.value = id else error = "That isn't a sign-in QR code from a TV."
                }
                .addOnFailureListener { error = "The scanner isn't ready. Point your phone's own camera at the QR code instead." }
        }) { BtnIcon(Lucide.ScanLine); BtnText("Scan a QR") }
        ErrorNote(error)
        Note("Scan the QR code on a TV's sign-in screen, or make a code for the Telegram bot, a TV or a till. In Telegram, send /pair followed by the code. Each code works once and expires after 5 minutes.")
    }
}

/** Asks about the TV whose sign-in QR was scanned, here or with the phone's own camera ([HomeRepository.linkRequest]). */
@Composable
fun ApproveTv(repo: HomeRepository) {
    val id = repo.linkRequest.collectAsState().value ?: return
    val scope = rememberCoroutineScope()
    var tv by remember(id) { mutableStateOf<JSONObject?>(null) }
    var busy by remember(id) { mutableStateOf(false) }
    val close = { repo.linkRequest.value = null }
    fun failed(e: Throwable) {
        close()
        repo.show(e.message ?: "That didn't work. Try again.", error = true)
    }
    LaunchedEffect(id) { repo.call("/api/pairing/approve?id=$id", "GET").fold({ tv = it }, ::failed) }
    val t = tv ?: return
    ConfirmDialog(
        "Sign in this TV?",
        listOf(t.optString("device"), t.optString("ip").takeIf { !t.isNull("ip") }).filter { !it.isNullOrEmpty() }.joinToString(" · ") +
            "\n\nOnly do this for a TV in front of you. It can control the house and play films, but not change the setup.",
        "Sign it in", busy, danger = false, onCancel = close,
    ) {
        busy = true
        scope.launch {
            repo.call("/api/pairing/approve", body = JSONObject().put("id", id)).fold({ close(); repo.show("Signed in. The TV opens in a moment.") }, ::failed)
        }
    }
}

// endregion

// region House

/** GatewayControl.tsx. */
@Composable
fun GatewayPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var health by remember { mutableStateOf<JSONObject?>(null) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    suspend fun check() { health = repo.call("/api/gateway", "GET").getOrNull() }
    LaunchedEffect(Unit) { check() }
    Card {
        val h = health
        val ok = h != null && h.optBoolean("reachable") && h.optInt("connected") == h.optInt("total")
        Text(
            when {
                h == null -> "Checking…"
                !h.optBoolean("configured") -> "Not configured (GATEWAY_URL is not set), running in direct mode."
                !h.optBoolean("reachable") -> "Gateway not reachable. Is the device-gateway process running?"
                else -> "${h.optInt("connected")}/${h.optInt("total")} device connections active."
            },
            fontSize = 15.sp, color = if (h == null) LocalSleek.current.muted else if (ok) Tw.emerald500 else Tw.amber500,
        )
        ActionButton("Re-initialize connections", busy, enabled = h?.optBoolean("configured") == true) {
            busy = true
            scope.launch {
                repo.call("/api/gateway/reinit", timeoutSec = 30).fold(
                    {
                        result = "Rebuilding connections for ${it.optInt("total")} device(s), reconnecting…" to true
                        delay(5000)
                        check()
                    },
                    { result = (it.message ?: "Something went wrong.") to false },
                )
                busy = false
            }
        }
        Note("The gateway holds one live connection per device. Re-initialize after a cloud sync, a LAN scan, or an IP or key change. Automations reload on their own.")
    }
    OutcomeNote(result)
}

/** Settings.tsx "Protected controls": the gateway turns protected controls back on. */
@Composable
fun ProtectedPanel(repo: HomeRepository, s: HomeState) {
    val scope = rememberCoroutineScope()
    var enabled by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(Unit) { enabled = repo.call("/api/protected/auto-restore", "GET").getOrNull()?.optBoolean("enabled") }
    Card {
        ToggleRow(
            "Auto turn back on", enabled == true, enabled = enabled != null,
            sub = when (enabled) {
                null -> "…"
                true -> "On · protected controls are kept on automatically"
                false -> "Off · you'll only be warned when one is off"
            },
        ) { on ->
            val before = enabled
            enabled = on
            scope.launch { if (repo.write("/api/protected/auto-restore", "PUT", JSONObject().put("enabled", on)) != null) enabled = before }
        }
        Note("Protected controls (a modem, say) should stay on. When this is on, the gateway turns one back on the moment it's switched off, and logs it. Needs the gateway running. Mark controls as protected from a device's edit sheet.")
    }
    val names = s.rooms.flatMap { r -> r.devices.flatMap { d -> d.functions.filter { it.protected }.map { "${r.name} · ${d.name} · ${it.name}" } } }
    if (names.isNotEmpty()) Card {
        FieldLabel("Protected now")
        for (n in names) Text(n, fontSize = 14.sp, color = LocalSleek.current.title)
    }
}

/** Settings.tsx "Home name". */
@Composable
fun HomeNamePanel(repo: HomeRepository, s: HomeState) {
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(s.houseName) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    Card {
        GlassField(name, { name = it }, "e.g. Sharma Residence", Modifier.fillMaxWidth())
        Note("Shown in the header beside the logo.")
        ActionButton("Save", busy, enabled = name.isNotBlank()) {
            busy = true
            scope.launch { result = outcome(repo.write("/api/house", "PUT", JSONObject().put("name", name.trim())), "Saved."); busy = false }
        }
    }
    OutcomeNote(result)
}

/** Settings.tsx "Location": for sunrise and sunset triggers. */
@Composable
fun LocationPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var lat by remember { mutableStateOf("") }
    var lng by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    LaunchedEffect(Unit) {
        repo.call("/api/location", "GET").getOrNull()?.optJSONObject("location")?.let {
            lat = it.optDouble("lat").toString()
            lng = it.optDouble("lng").toString()
        }
    }
    Card {
        GlassField(lat, { lat = it }, "Latitude", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Next)
        GlassField(lng, { lng = it }, "Longitude", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Decimal)
        Note("Used for sunrise and sunset triggers. Leave both blank to clear.")
        ActionButton("Save", busy) {
            val body = SettingsLogic.locationBody(lat, lng)
            if (body == null) {
                result = "Valid lat (-90..90) and lng (-180..180) required" to false
            } else {
                busy = true
                scope.launch {
                    result = outcome(repo.write("/api/location", "PUT", body), if (body.has("clear")) "Cleared." else "Saved.")
                    busy = false
                }
            }
        }
    }
    OutcomeNote(result)
}

/** GoodnightSettings.tsx: the round's room order and which rooms it skips. */
@Composable
fun GoodnightOrderPanel(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var rows by remember { mutableStateOf<List<com.chandrabindu.home.data.Room>?>(null) }
    var skip by remember { mutableStateOf(emptySet<String>()) }
    var dirty by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    LaunchedEffect(Unit) {
        val cfg = repo.goodnightConfig()
        rows = SettingsLogic.goodnightRows(s.rooms, cfg?.order ?: emptyList())
        skip = cfg?.skip?.toSet() ?: emptySet()
    }
    fun move(i: Int, by: Int) {
        val r = rows?.toMutableList() ?: return
        val j = i + by
        if (j !in r.indices) return
        r.add(j, r.removeAt(i))
        rows = r
        dirty = true
    }
    Card {
        val list = rows
        if (list == null) Loading() else list.forEachIndexed { i, r ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    ToggleRow(r.name, r.id !in skip) { on -> skip = if (on) skip - r.id else skip + r.id; dirty = true }
                }
                Box(Modifier.rotate(180f)) { IconBtn(Lucide.ChevronDown, "Move ${r.name} up", enabled = i > 0) { move(i, -1) } }
                IconBtn(Lucide.ChevronDown, "Move ${r.name} down", enabled = i < list.lastIndex) { move(i, 1) }
            }
        }
        Text("The order the Goodnight round walks the house. Move a room with the arrows; switch one off to leave it out.", fontSize = 13.sp, color = sk.muted)
        ActionButton("Save order", busy, enabled = dirty) {
            val ids = rows?.map { it.id } ?: return@ActionButton
            busy = true
            scope.launch {
                val err = repo.write("/api/goodnight", "PUT", JSONObject().put("order", org.json.JSONArray(ids)).put("skip", org.json.JSONArray(ids.filter { it in skip })))
                result = outcome(err, "Saved.")
                if (err == null) dirty = false
                busy = false
            }
        }
    }
    OutcomeNote(result)
}

/** SuperProtectedSettings.tsx: the main network switch (the lifeline) that can never be turned off. */
@Composable
fun NetworkSwitchPanel(repo: HomeRepository, s: HomeState) {
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<JSONObject?>(null) }
    var choice by remember { mutableStateOf<String?>(null) }
    var confirmNone by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    val options = s.rooms.flatMap { room ->
        room.devices.filter { !it.bluetooth }.flatMap { d ->
            d.functions.filter { it.type == "Boolean" && !com.chandrabindu.home.data.Controls.isChildLock(it) }
                .map { "${d.id}::${it.code}" to "${room.name} · ${d.name} · ${it.name}" }
        }
    }
    suspend fun reload() { status = repo.call("/api/super-protected", "GET").getOrNull() }
    LaunchedEffect(Unit) { reload() }
    fun save(key: String?) {
        val body = key?.split("::", limit = 2)?.let { JSONObject().put("deviceId", it[0]).put("code", it[1]) } ?: JSONObject().put("none", true)
        busy = true
        scope.launch {
            val err = repo.write("/api/super-protected", "PUT", body)
            result = outcome(err, "Saved.")
            if (err == null) choice = null
            reload()
            busy = false
        }
    }
    Card {
        InfoRow("Current", status?.let { SettingsLogic.lifelineLabel(it, options.toMap()) } ?: "…")
        Note("The switch that powers your internet, router and this hub. It is locked so it can never be turned off. If that switch is a plain (non-smart) one, mark it as such so the app can run.")
    }
    Card {
        FieldLabel("Change network switch")
        Picker(if (options.isEmpty()) "No on/off switches found" else "Select a switch…", options, choice) { choice = it }
        ActionButton("Save", busy, enabled = choice != null) { save(choice) }
        BtnGhost(enabled = !busy, onClick = { confirmNone = true }) { BtnText("Not a smart switch") }
    }
    OutcomeNote(result)
    if (confirmNone) {
        PanelConfirm("Not a smart switch?", "The app then protects no switch from being turned off.", "Not a smart switch", onCancel = { confirmNone = false }) { save(null) }
    }
}

/**
 * MainsSettings.tsx: the mains power plug, a power-monitoring plug on a grid-only socket. It
 * leaves its room for the top bar; unreachable means the grid is out.
 */
@Composable
fun MainsPanel(repo: HomeRepository, s: HomeState) {
    val scope = rememberCoroutineScope()
    var choice by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    val options = s.allRooms.flatMap { room -> room.devices.filter(Power::hasReadings).map { it.id to "${room.name} · ${it.name}" } }
    fun save(deviceId: String?) {
        busy = true
        scope.launch {
            val err = repo.write("/api/mains", "PUT", JSONObject().put("deviceId", deviceId ?: JSONObject.NULL))
            result = outcome(err, "Saved.")
            if (err == null) choice = null
            busy = false
        }
    }
    Card {
        Note("A power-monitoring plug on a socket fed only by the grid. It leaves its room and lives in the top bar of every screen, with its voltage and power. When it stops answering for about 5 seconds, the grid is out and the house is on the inverter. It stays on: only the superadmin can switch it off, from the top bar, and nothing else (routines, automations, the assistant) ever can.")
        InfoRow("Current", s.mains?.let { m -> options.firstOrNull { it.first == m.deviceId }?.second ?: "A device that is no longer in the catalog" } ?: "None")
    }
    Card {
        FieldLabel("Mains power plug")
        Picker(if (options.isEmpty()) "No power-monitoring plugs found" else "Select a plug…", options, choice) { choice = it }
        ActionButton("Save", busy, enabled = choice != null) { save(choice) }
        if (s.mains != null) BtnGhost(enabled = !busy, onClick = { save(null) }) { BtnText("No mains plug") }
    }
    OutcomeNote(result)
}

/** TariffSettings.tsx: the electricity tariff behind the cost shown in Usage. */
@Composable
fun TariffPanel(repo: HomeRepository) {
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var t by remember { mutableStateOf<Tariff?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    // Bumped when the slabs are rebuilt (add, remove, saved), so the number fields re-read them.
    var version by remember { mutableIntStateOf(0) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    LaunchedEffect(Unit) {
        repo.call("/api/energy/tariff", "GET").fold({ t = Tariff.parse(it) }, { loadError = "Couldn't load the tariff." })
    }
    val tariff = t ?: return if (loadError != null) ErrorNote(loadError) else Loading()
    Card {
        Note("Used for the cost shown in Usage. Rates start as Bescom's standard domestic tariff for 2026-27 (₹5.80 a unit plus 35 paise pension surcharge, ₹150 per kW, 9% tax). Set your sanctioned load, meter reading day and any Gruha Jyothi free units from your bill.")
    }
    Card {
        FieldLabel("Energy charge per unit (kWh)")
        tariff.slabs.forEachIndexed { i, slab ->
            key(version, i) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(tariff.slabLabel(i), fontSize = 14.sp, color = sk.title)
                    if (i < tariff.slabs.lastIndex) {
                        NumField(slab.upTo, Modifier.weight(1f)) { v -> t = t?.let { it.setSlab(i, it.slabs[i].copy(upTo = v)) } }
                    }
                    Text(tariff.rateLabel(i), fontSize = 14.sp, color = sk.title)
                    NumField(slab.rate, Modifier.weight(1f)) { v -> t = t?.let { it.setSlab(i, it.slabs[i].copy(rate = v ?: Double.NaN)) } }
                    if (tariff.slabs.size > 1) IconBtn(Lucide.Trash2, "Remove slab") { t = tariff.removeSlab(i); version++ }
                }
            }
        }
        BtnGhost(onClick = { t = tariff.addSlab(); version++ }) { BtnIcon(Lucide.Plus); BtnText("Add a slab") }
    }
    Card {
        for ((label, get, set) in listOf<Triple<String, (Tariff) -> Double, (Tariff, Double) -> Tariff>>(
            Triple("Fixed charge, ₹ per kW", { it.fixedPerKw }, { x, v -> x.copy(fixedPerKw = v) }),
            Triple("Sanctioned load, kW", { it.sanctionedKw }, { x, v -> x.copy(sanctionedKw = v) }),
            Triple("Electricity tax, %", { it.taxPct }, { x, v -> x.copy(taxPct = v) }),
            Triple("Meter reading day", { it.cycleDay }, { x, v -> x.copy(cycleDay = v) }),
            Triple("Free units (Gruha Jyothi), 0 = none", { it.freeUnits }, { x, v -> x.copy(freeUnits = v) }),
        )) {
            FieldLabel(label)
            key(version) { NumField(get(tariff), Modifier.fillMaxWidth()) { v -> t = t?.let { set(it, v ?: Double.NaN) } } }
        }
        ActionButton("Save", busy) {
            val problem = tariff.problem
            if (problem != null) {
                result = problem to false
                return@ActionButton
            }
            busy = true
            scope.launch {
                repo.call("/api/energy/tariff", "PUT", tariff.toJson()).fold(
                    { r -> Tariff.parse(r)?.let { t = it; version++ }; result = "Saved." to true },
                    { e -> result = (e.message ?: "Couldn't save") to false },
                )
                busy = false
            }
        }
    }
    OutcomeNote(result)
}

/** A number field; null while it doesn't read as a number. */
@Composable
private fun NumField(initial: Double?, modifier: Modifier, onChange: (Double?) -> Unit) {
    var text by remember { mutableStateOf(initial?.let { if (it == Math.rint(it)) it.toLong().toString() else it.toString() } ?: "") }
    GlassField(text, { text = it; onChange(it.trim().toDoubleOrNull()) }, "0", modifier, keyboardType = KeyboardType.Decimal)
}

/** HomeKitSettings.tsx: publish the house to the Home app (the bridge runs in the gateway). */
@Composable
fun AppleHomePanel(repo: HomeRepository) {
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var view by remember { mutableStateOf<JSONObject?>(null) }
    var busy by remember { mutableStateOf(false) }
    var confirmReset by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    suspend fun reload() { repo.call("/api/homekit", "GET").getOrNull()?.let { view = it } }
    LaunchedEffect(Unit) {
        reload()
        // Like the web: poll while waiting to be paired.
        while (true) {
            delay(4000)
            val v = view
            if (v != null && v.optBoolean("enabled") && v.optJSONObject("status")?.optBoolean("paired") != true) reload()
        }
    }
    val v = view
    val status = v?.optJSONObject("status")
    Card {
        if (v == null) Loading() else {
            ToggleRow("Show this home in Apple Home", v.optBoolean("enabled"), enabled = !busy && v.optBoolean("gatewayConfigured")) { on ->
                busy = true
                result = null
                scope.launch {
                    repo.call("/api/homekit", "PUT", JSONObject().put("enabled", on), timeoutSec = 30).fold(
                        { view = it },
                        { result = (it.message ?: "Something went wrong.") to false },
                    )
                    busy = false
                }
            }
            if (!v.optBoolean("gatewayConfigured")) Text("Needs the device gateway: it runs the Apple Home bridge. Set GATEWAY_URL for the app.", fontSize = 13.sp, color = Tw.amber500)
            else if (!v.optBoolean("gatewayReachable")) Text("The device gateway isn't responding.", fontSize = 13.sp, color = Tw.amber500)
            if (busy) Note("Working…")
            if (v.optBoolean("enabled")) status?.optString("error")?.takeIf { it.isNotEmpty() }?.let { ErrorNote(it) }
        }
        Note("Control the house from the Home app on an iPhone, iPad or Mac: Control Center, the Lock Screen, widgets and Siri.")
    }
    if (v != null && v.optBoolean("enabled") && status?.optBoolean("running") == true) {
        val paired = status.optBoolean("paired")
        Card {
            FieldLabel(if (paired) "Added to Apple Home" else "Add it to the Home app")
            val qr = remember(v.optString("qrSvg")) { com.chandrabindu.home.data.QrSvg.parse(v.optString("qrSvg")) }
            if (qr != null) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { QrImage(qr) }
            status.optString("setupCode").takeIf { it.isNotEmpty() }?.let {
                Text(it, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Monospace, color = sk.title, modifier = Modifier.align(Alignment.CenterHorizontally))
            }
            Note(
                if (paired) "To share it, open Home settings and choose Invite People."
                else "In the Home app tap +, then Add Accessory, and scan this code. Tap Add Anyway when it warns that the bridge isn't certified. Each room arrives as one accessory.",
            )
            Note("${status.optInt("controls")} controls in ${status.optInt("rooms")} rooms and ${status.optInt("routines")} routines. Protected controls and locked rooms are left out.")
            BtnGhost(enabled = !busy, onClick = { confirmReset = true }) { Text("Reset pairing", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = Tw.red500) }
        }
    }
    OutcomeNote(result)
    if (confirmReset) {
        PanelConfirm("Reset pairing?", "This removes the house from Apple Home on every device and makes a new setup code.", "Reset pairing", onCancel = { confirmReset = false }) {
            busy = true
            scope.launch {
                result = outcome(repo.write("/api/homekit/reset", timeoutSec = 30), "Pairing reset. Add it to the Home app again.")
                reload()
                busy = false
            }
        }
    }
}

@Composable
private fun QrImage(qr: com.chandrabindu.home.data.Qr) {
    Canvas(Modifier.size(200.dp).background(Color.White, RoundedXl).padding(6.dp)) {
        val cell = size.width / qr.size
        for (r in qr.runs) drawRect(Color.Black, Offset(r[0] * cell, r[1] * cell), Size(r[2] * cell, cell))
    }
}

/** ShortcutTokenSettings.tsx: the one secret that lets shortcuts run from a URL. */
@Composable
fun ShortcutTokenPanel(repo: HomeRepository) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var token by remember { mutableStateOf<String?>(null) }
    var loaded by remember { mutableStateOf(false) }
    var shown by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    LaunchedEffect(Unit) {
        token = repo.call("/api/shortcuts/token", "GET").getOrNull()?.optString("token")?.ifEmpty { null }
        loaded = true
    }
    fun generate() {
        busy = true
        scope.launch {
            repo.call("/api/shortcuts/token").fold({ token = it.optString("token").ifEmpty { null }; shown = true }, { result = (it.message ?: "Something went wrong.") to false })
            busy = false
        }
    }
    Card {
        val t = token
        when {
            t != null -> {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(if (shown) t else "•".repeat(24), fontFamily = FontFamily.Monospace, fontSize = 14.sp, color = LocalSleek.current.title, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    IconBtn(Lucide.Info, if (shown) "Hide token" else "Show token") { shown = !shown }
                    IconBtn(Lucide.Copy, "Copy token") { copyText(context, t, sensitive = true); result = "Copied." to true }
                }
                ActionButton("Regenerate token", busy) { confirm = "regenerate" }
                BtnGhost(enabled = !busy, onClick = { confirm = "remove" }) { Text("Remove", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = Tw.red500) }
            }
            loaded -> {
                Note("No token yet: running shortcuts by URL is off.")
                ActionButton("Generate token", busy, onClick = ::generate)
            }
            else -> Loading()
        }
        Note("Shortcuts with \"Accessible via API\" on can be run from /api/shortcuts/<id>/run?shortcut_token=…, for example from a phone automation when you join home Wi-Fi. Keep it private.")
    }
    OutcomeNote(result)
    confirm?.let { a ->
        PanelConfirm(
            if (a == "remove") "Remove the token?" else "Make a new token?",
            if (a == "remove") "Shortcuts can then no longer be run by URL." else "Every shortcut URL using the old one stops working.",
            if (a == "remove") "Remove" else "Regenerate", onCancel = { confirm = null },
        ) {
            if (a == "remove") {
                busy = true
                scope.launch { if (repo.write("/api/shortcuts/token", "DELETE") == null) token = null; busy = false }
            } else {
                generate()
            }
        }
    }
}

/** PowerQualitySettings.tsx: when the mains voltage counts as a problem (banner, Usage, notification). */
@Composable
fun PowerQualityPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    val fields = listOf("lowV" to "Low below (V)", "highV" to "High above (V)", "minSec" to "For at least (s)", "sagV" to "Sudden drop of (V)")
    val values = remember { mutableStateMapOf<String, String>() }
    var loaded by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    fun fill(o: JSONObject) {
        val l = Quality.parseLimits(o)
        values.putAll(mapOf("lowV" to "${l.lowV}", "highV" to "${l.highV}", "minSec" to "${l.minSec}", "sagV" to "${l.sagV}"))
        loaded = true
    }
    LaunchedEffect(Unit) {
        repo.call("/api/power-quality", "GET").onSuccess(::fill).onFailure { result = "Couldn't load the voltage limits." to false }
    }
    Card {
        Note("The mains plug watches the supply voltage. Low or high voltage lasting this long, or a sudden drop, shows a banner on every screen, is listed in Usage and notifies this phone while the app is connected. Nothing is switched off.")
        if (!loaded) {
            if (result == null) Spinner(16.dp, LocalSleek.current.faint)
        } else {
            for ((k, label) in fields) {
                FieldLabel(label)
                GlassField(values[k] ?: "", { values[k] = it.filter(Char::isDigit) }, "", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Number, imeAction = if (k == "sagV") ImeAction.Done else ImeAction.Next)
            }
            ActionButton("Save", busy) {
                Quality.problem(values)?.let { result = it to false; return@ActionButton }
                busy = true
                result = null
                scope.launch {
                    val body = JSONObject().apply { for ((k, _) in fields) put(k, values[k]!!.trim().toInt()) }
                    repo.call("/api/power-quality", "PUT", body)
                        .onSuccess { fill(it); result = "Saved." to true }
                        .onFailure { result = (it.message ?: "Couldn't save") to false }
                    busy = false
                }
            }
        }
    }
    OutcomeNote(result)
}

/** Settings.tsx "Loop protection": lock the app if one switch flips too often. */
@Composable
fun LoopProtectionPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var maxToggles by remember { mutableStateOf("20") }
    var windowSec by remember { mutableStateOf("20") }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    suspend fun reload() {
        repo.call("/api/loop-guard", "GET").getOrNull()?.let {
            maxToggles = it.optInt("maxToggles", 20).toString()
            windowSec = it.optInt("windowSec", 20).toString()
        }
    }
    LaunchedEffect(Unit) { reload() }
    Card {
        FieldLabel("Max toggles")
        GlassField(maxToggles, { maxToggles = it.filter(Char::isDigit) }, "20", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Number, imeAction = ImeAction.Next)
        FieldLabel("Within (seconds)")
        GlassField(windowSec, { windowSec = it.filter(Char::isDigit) }, "20", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Number)
        Note("If any switch toggles more than ${maxToggles.ifEmpty { "?" }} times within ${windowSec.ifEmpty { "?" }} seconds, the app locks itself until an admin unlocks it.")
        ActionButton("Save", busy, enabled = maxToggles.isNotEmpty() && windowSec.isNotEmpty()) {
            busy = true
            scope.launch {
                val err = repo.write("/api/loop-guard", "PUT", JSONObject().put("maxToggles", maxToggles.toInt()).put("windowSec", windowSec.toInt()))
                result = outcome(err, "Saved.")
                // The hub clamps (2-1000 toggles, 2-3600 s): show what it kept.
                if (err == null) reload()
                busy = false
            }
        }
    }
    OutcomeNote(result)
}

// endregion

// region Hub

/** Settings.tsx "Backup & restore", through the system file picker. */
@Composable
fun BackupRestorePanel(repo: HomeRepository) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<ByteArray?>(null) }
    var restoring by remember { mutableStateOf<ByteArray?>(null) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    fun fail(e: Throwable) {
        when (e) {
            is HubException.Unauthorized -> repo.sessionExpired()
            is HubException.Unreachable -> repo.reconnect()
        }
        result = (e.message ?: "Something went wrong.") to false
    }
    val saver = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        val bytes = pending ?: return@rememberLauncherForActivityResult
        pending = null
        uri ?: return@rememberLauncherForActivityResult
        val ok = runCatching { context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } }.isSuccess
        result = if (ok) "Backup saved." to true else "Couldn't save the file." to false
    }
    val opener = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        uri ?: return@rememberLauncherForActivityResult
        restoring = runCatching { context.contentResolver.openInputStream(uri)?.use { it.readBytes() } }.getOrNull()
        if (restoring == null) result = "Couldn't read that file." to false
    }
    Card {
        ActionButton("Download backup", busy) {
            busy = true
            result = null
            scope.launch {
                try {
                    val (bytes, name) = repo.client.download("/api/backup")
                    pending = bytes
                    saver.launch(name ?: "chandrabindu.cnbdu")
                } catch (e: Exception) {
                    fail(e)
                }
                busy = false
            }
        }
        BtnGhost(enabled = !busy, onClick = { opener.launch(arrayOf("*/*")) }) { BtnIcon(Lucide.Upload); BtnText("Restore from a file…") }
        Note("A full backup holds password hashes and device keys: keep it like a password. Restoring overwrites everything on the hub and may sign everyone out.")
    }
    OutcomeNote(result)
    restoring?.let { bytes ->
        PanelConfirm(
            "Restore this backup?", "It overwrites current settings, devices, automations and secrets, and may sign everyone out.", "Restore",
            onCancel = { restoring = null },
        ) {
            busy = true
            scope.launch {
                try {
                    val r = repo.client.sendBody("/api/restore", bytes.toRequestBody("application/octet-stream".toMediaType()))
                    result = "Restored ${r.optInt("restored")} file(s)." to true
                    repo.reload()
                } catch (e: Exception) {
                    fail(e)
                }
                busy = false
            }
        }
    }
}

/** Re-sync devices, rooms and keys from the Tuya cloud with the stored credentials. */
@Composable
fun CloudSyncPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var hasCreds by remember { mutableStateOf<Boolean?>(null) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    LaunchedEffect(Unit) { hasCreds = repo.call("/api/credentials", "GET").getOrNull()?.optBoolean("hasCreds") }
    Card {
        ActionButton(if (busy) "Syncing…" else "Re-sync from cloud", busy, enabled = hasCreds == true) {
            busy = true
            scope.launch {
                repo.call("/api/sync", timeoutSec = 120).fold(
                    { result = "Synced ${it.optInt("devices")} devices in ${it.optInt("rooms")} rooms." to true; repo.reload() },
                    { result = (it.message ?: "Something went wrong.") to false },
                )
                busy = false
            }
        }
        if (hasCreds == false) Note("No credentials stored. Add them under Tuya credentials first.")
        Note("Pulls devices, rooms and local keys again with the stored credentials. Manual devices and your local edits are kept.")
    }
    OutcomeNote(result)
}

/** Scan the Wi-Fi for devices when the network blocks Tuya's discovery broadcast. */
@Composable
fun ScanPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    Card {
        ActionButton(if (busy) "Scanning… (up to 2 minutes)" else "Scan LAN for devices", busy) {
            busy = true
            scope.launch {
                repo.call("/api/scan", timeoutSec = 130).fold(
                    { result = "Found ${it.optInt("found")} device(s) on the network, ${it.optInt("matched")} matched to your catalog." to true; repo.reload() },
                    { result = (it.message ?: "Something went wrong.") to false },
                )
                busy = false
            }
        }
        Note("If devices show as unreachable, your network may block Tuya's discovery broadcast. This scans the Wi-Fi directly and saves the addresses it finds.")
    }
    OutcomeNote(result)
}

/** The Tuya cloud credentials used by sync (verified by the hub before they're saved). */
@Composable
fun TuyaCredentialsPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var creds by remember { mutableStateOf<JSONObject?>(null) }
    var accessId by remember { mutableStateOf("") }
    var secret by remember { mutableStateOf("") }
    var baseUrl by remember { mutableStateOf(tuyaRegions[0].second) }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    suspend fun reload() {
        val c = repo.call("/api/credentials", "GET").getOrNull()
        creds = c
        if (c != null && c.optBoolean("hasCreds")) {
            if (accessId.isEmpty()) accessId = c.optString("accessId")
            c.optString("baseUrl").takeIf { u -> tuyaRegions.any { it.second == u } }?.let { baseUrl = it }
        }
    }
    LaunchedEffect(Unit) { reload() }
    creds?.takeIf { it.optBoolean("hasCreds") }?.let { c -> Card { InfoRow("Current", "${c.optString("accessId")} at ${c.optString("baseUrl")}") } }
    Card {
        GlassField(accessId, { accessId = it }, "Access ID / Client ID", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Next)
        GlassField(secret, { secret = it }, "Access Secret (re-enter to update)", Modifier.fillMaxWidth(), password = true)
        Picker("Region", tuyaRegions.map { it.second to it.first }, baseUrl) { baseUrl = it }
        ActionButton("Verify & save", busy, enabled = accessId.isNotBlank() && secret.isNotEmpty()) {
            busy = true
            scope.launch {
                val err = repo.write("/api/credentials", "PUT", JSONObject().put("accessId", accessId.trim()).put("accessSecret", secret).put("baseUrl", baseUrl), timeoutSec = 40)
                result = outcome(err, "Credentials verified and saved.")
                if (err == null) secret = ""
                reload()
                busy = false
            }
        }
    }
    OutcomeNote(result)
}

/** AiProviderSettings.tsx: OpenRouter or a local Ollama model on the hub, one on/off switch. */
@Composable
fun AiProviderPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<JSONObject?>(null) }
    var check by remember { mutableStateOf<JSONObject?>(null) }
    var checking by remember { mutableStateOf(false) }
    var apiKey by remember { mutableStateOf("") }
    var model by remember { mutableStateOf("") }
    var localUrl by remember { mutableStateOf("") }
    var localModel by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    suspend fun runCheck() {
        checking = true
        check = repo.call("/api/insights/config/local", "GET", timeoutSec = 20).getOrNull()
        checking = false
    }
    suspend fun reload() {
        val st = repo.call("/api/insights/config", "GET").getOrNull() ?: return
        status = st
        model = st.optString("openrouterModel").ifEmpty { st.optString("model") }
        localUrl = st.optJSONObject("local")?.optString("baseUrl") ?: ""
        localModel = st.optJSONObject("local")?.optString("model") ?: ""
        if (st.optString("provider") == "local") runCheck()
    }
    LaunchedEffect(Unit) { reload() }
    fun put(body: JSONObject, saved: String? = null) {
        busy = true
        scope.launch {
            repo.call("/api/insights/config", "PUT", body).fold(
                { saved?.let { result = it to true }; apiKey = ""; reload(); repo.reload() },
                { result = (it.message ?: "Something went wrong.") to false },
            )
            busy = false
        }
    }
    val st = status
    if (st == null) { Loading(); return }
    // Hubs older than local-model support send no provider.
    val provider = st.optString("provider").ifEmpty { "openrouter" }
    val configured = if (st.has("configured")) st.optBoolean("configured") else st.optBoolean("hasKey")
    Card {
        ToggleRow(
            "AI features", st.optBoolean("available"), enabled = configured && !busy,
            sub = when {
                !configured -> "Add an API key below to enable."
                st.optBoolean("enabled") -> "On · ${if (provider == "local") "local" else "OpenRouter"} model ${st.optString("model")}"
                else -> "Off"
            },
        ) { put(JSONObject().put("enabled", !st.optBoolean("enabled"))) }
        Note("Powers Insights, the Assistant chat and routine ideas, through OpenRouter or a local model on the hub. They all turn off together.")
    }
    if (st.has("provider")) Card {
        FieldLabel("Provider")
        Segments(listOf("openrouter" to "OpenRouter", "local" to "Local model"), provider) { if (it != provider && !busy) put(JSONObject().put("provider", it)) }
        Note(if (provider == "local") "Runs on the hub, nothing leaves the house." else "Cloud models, needs an API key.")
    }
    if (provider == "local") {
        val local = st.optJSONObject("local")
        Card {
            GlassField(localUrl, { localUrl = it }, "Ollama server (http://127.0.0.1:11434)", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next)
            GlassField(localModel, { localModel = it }, "Model (qwen3:1.7b)", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Ascii)
            ActionButton("Save", busy, enabled = localUrl != local?.optString("baseUrl") || localModel != local?.optString("model")) {
                put(JSONObject().put("localBaseUrl", localUrl.trim()).put("localModel", localModel.trim()), "Saved.")
            }
            Note("A local model is private and free, but slower: seconds to a minute per answer.")
        }
        Card {
            val c = check
            val ready = c != null && c.optBoolean("reachable") && c.optBoolean("installed")
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    when {
                        c == null || checking -> "Checking the local model server…"
                        !c.optBoolean("reachable") -> "Can't reach Ollama at ${c.optString("baseUrl")}. Install it on the hub with scripts/install-local-llm.sh, or check the address."
                        !c.optBoolean("installed") -> {
                            val have = c.optJSONArray("models")?.let { a -> (0 until a.length()).joinToString(", ") { a.optString(it) } }.orEmpty()
                            "Ollama is running, but ${c.optString("model")} isn't installed. On the hub run ollama pull ${c.optString("model")}" + (if (have.isEmpty()) "." else " (installed: $have).")
                        }
                        else -> "Ready: ${c.optString("model")} is installed and Ollama is running."
                    },
                    fontSize = 13.sp, lineHeight = 18.sp, color = if (c == null || checking) LocalSleek.current.muted else if (ready) Tw.emerald500 else Tw.amber500,
                    modifier = Modifier.weight(1f),
                )
                IconBtn(Lucide.RefreshCw, "Check again", enabled = !checking) { scope.launch { runCheck() } }
            }
        }
    } else {
        Card {
            GlassField(apiKey, { apiKey = it }, if (st.optBoolean("hasKey")) "OpenRouter API key (re-enter to change)" else "OpenRouter API key (sk-or-…)", Modifier.fillMaxWidth(), password = true, imeAction = ImeAction.Next)
            GlassField(model, { model = it }, "Model (e.g. qwen/qwen3-coder:free)", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Ascii)
            ActionButton("Save", busy, enabled = apiKey.isNotEmpty() || model.isNotEmpty()) {
                val body = JSONObject().put("model", model.trim())
                if (apiKey.isNotEmpty()) body.put("apiKey", apiKey.trim())
                put(body, "Saved.")
            }
        }
    }
    OutcomeNote(result)
}

private val voiceModels = listOf("gpt-realtime-2.1" to "gpt-realtime-2.1, best quality", "gpt-realtime-2.1-mini" to "gpt-realtime-2.1-mini, faster and cheaper")
private val voices = listOf("marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse")

/** Settings.tsx "Voice (Realtime)": OpenAI's realtime model; the key never leaves the hub. */
@Composable
fun VoiceConfigPanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf<JSONObject?>(null) }
    var apiKey by remember { mutableStateOf("") }
    var model by remember { mutableStateOf("") }
    var voice by remember { mutableStateOf("") }
    var idle by remember { mutableStateOf("10") }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    fun take(st: JSONObject) {
        status = st
        model = st.optString("model")
        voice = st.optString("voice")
        idle = st.optInt("idleTimeoutSec", 10).toString()
    }
    LaunchedEffect(Unit) { repo.call("/api/voice/config", "GET").getOrNull()?.let(::take) }
    fun put(body: JSONObject, saved: String? = null) {
        busy = true
        scope.launch {
            repo.call("/api/voice/config", "PUT", body).fold(
                { take(it); saved?.let { t -> result = t to true }; apiKey = "" },
                { result = (it.message ?: "Something went wrong.") to false },
            )
            busy = false
        }
    }
    val st = status
    if (st == null) { Loading(); return }
    val hasKey = st.optBoolean("hasKey")
    Card {
        ToggleRow(
            "Voice mode", st.optBoolean("available"), enabled = hasKey && !busy,
            sub = when {
                !hasKey -> "Add an OpenAI key below to enable."
                st.optBoolean("enabled") -> "On · model ${st.optString("model")}, voice ${st.optString("voice")}"
                else -> "Off"
            },
        ) { put(JSONObject().put("enabled", !st.optBoolean("enabled"))) }
        Note("Hands-free voice through OpenAI's realtime model. It needs its own OpenAI key (not OpenRouter), which stays on the hub.")
    }
    Card {
        GlassField(apiKey, { apiKey = it }, if (hasKey) "OpenAI API key (re-enter to change)" else "OpenAI API key (sk-…)", Modifier.fillMaxWidth(), password = true)
        FieldLabel("Model")
        Picker("Model", voiceModels + if (model.isNotEmpty() && voiceModels.none { it.first == model }) listOf(model to model) else emptyList(), model) { model = it }
        FieldLabel("Voice")
        Picker("Voice", (voices + if (voice.isNotEmpty() && voice !in voices) listOf(voice) else emptyList()).map { it to it }, voice) { voice = it }
        FieldLabel("End after this many seconds of silence")
        GlassField(idle, { idle = it.filter(Char::isDigit).take(4) }, "10", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Number)
        Note("0 seconds ends the conversation right after each reply.")
        ActionButton("Save", busy) {
            val body = JSONObject().put("model", model).put("voice", voice).put("idleTimeoutSec", (idle.toIntOrNull() ?: 10).coerceIn(0, 3600))
            if (apiKey.isNotEmpty()) body.put("apiKey", apiKey.trim())
            put(body, "Saved.")
        }
    }
    OutcomeNote(result)
}

private val deviceTypes = listOf("kg" to "Wall switch", "cz" to "Socket / plug", "dj" to "Light", "fs" to "Fan", "cl" to "Curtain", "unknown" to "Other")

/** ManualDeviceForm.tsx: add a device by id + local key; the hub connects over the LAN. */
@Composable
fun ManualDevicePanel(repo: HomeRepository) {
    val scope = rememberCoroutineScope()
    var id by remember { mutableStateOf("") }
    var key by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var room by remember { mutableStateOf("") }
    var type by remember { mutableStateOf("kg") }
    var version by remember { mutableStateOf("3.4") }
    var ip by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Outcome?>(null) }
    Card {
        GlassField(id, { id = it }, "Device ID (d7abc…)", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Next)
        GlassField(key, { key = it }, "Local key (16 characters)", Modifier.fillMaxWidth(), password = true, imeAction = ImeAction.Next)
        GlassField(name, { name = it }, "Name (Living room switch)", Modifier.fillMaxWidth(), imeAction = ImeAction.Next)
        GlassField(room, { room = it }, "Room (Living Room)", Modifier.fillMaxWidth())
        FieldLabel("Type")
        Picker("Type", deviceTypes, type) { type = it }
        FieldLabel("Protocol version")
        Segments(listOf("3.4", "3.3", "3.5", "3.1").map { it to it }, version) { version = it }
        GlassField(ip, { ip = it }, "IP address (optional, speeds up first connect)", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Uri)
        Note("Needs the device ID and its 16-character local key. The hub connects over the LAN and finds its controls.")
        ActionButton("Add device", busy, enabled = id.isNotBlank() && key.isNotBlank() && name.isNotBlank()) {
            busy = true
            scope.launch {
                val body = JSONObject().put("id", id.trim()).put("key", key.trim()).put("name", name.trim()).put("type", type)
                    .put("roomName", room.trim()).put("version", version).put("ip", ip.trim())
                repo.call("/api/devices/manual", body = body, timeoutSec = 60).fold(
                    { r ->
                        result = if (r.optBoolean("reachable")) "Added. Found ${r.optInt("functions")} controllable action(s) over the LAN." to true
                        else "Saved, but couldn't reach it on the network: ${sentence(r.optString("error").ifEmpty { "no answer" })} It will work once it's online." to false
                        id = ""; key = ""; name = ""; room = ""; ip = ""
                        repo.reload()
                    },
                    { result = (it.message ?: "Something went wrong.") to false },
                )
                busy = false
            }
        }
    }
    OutcomeNote(result)
}

/** End the hub's message with exactly one stop ("Wi-Fi?" stays as it is). */
private fun sentence(s: String) = s.trim().let { if (it.lastOrNull()?.let { c -> c in ".?!" } == true) it else "$it." }

// endregion
