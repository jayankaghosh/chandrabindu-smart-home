package com.chandrabindu.home.ui.sleek

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.chandrabindu.home.BuildConfig
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.RoutineTile
import com.chandrabindu.home.data.SettingsGroup
import kotlinx.coroutines.launch

fun hostOf(address: String) = address.removePrefix("http://").removePrefix("https://")

@Composable
private fun SettingsSection(title: String, content: @Composable ColumnScope.() -> Unit) {
    val sk = LocalSleek.current
    Text(
        title.uppercase(), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = sk.faint,
        modifier = Modifier.padding(start = 4.dp, top = 8.dp, bottom = 10.dp),
    )
    Column(Modifier.fillMaxWidth().glass(sk).padding(20.dp), content = content)
}

/** The app's own settings (server, appearance, account) and the hub's panels. A phone groups them; a TV shows one page. */
@Composable
fun SleekSettings(repo: HomeRepository, s: HomeState, theme: ThemeStore, onSaved: () -> Unit) {
    var panel by rememberSaveable { mutableStateOf<String?>(null) }
    /** The group's page showing on a phone, and under an open panel. */
    var group by rememberSaveable { mutableStateOf<SettingsGroup?>(null) }
    val inGroup = SettingsGroup.visible(s.isAdmin).firstOrNull { it == group }
    val open = panelsFor(s.isAdmin).firstOrNull { it.key == panel }
    if (open != null && s.session != null) {
        BackHandler { panel = null }
        PanelPage(open.title, inGroup?.label ?: "Settings", onBack = { panel = null }) { PanelContent(open.key, repo, s) }
        return
    }
    if (!isTv()) {
        if (inGroup != null) {
            BackHandler { group = null }
            PanelPage(inGroup.label, "Settings", onBack = { group = null }) { GroupPage(inGroup, repo, s, theme) { panel = it } }
        } else GroupList(repo, s, { panel = it }) { group = it }
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (s.session != null) SettingsSection("You") { com.chandrabindu.home.ui.tv.TvYou(repo, s) }
        SettingsSection("Home hub") { HubAddress(repo, s) }
        SettingsSection("Appearance") { ThemePicker(theme) }
        if (s.session != null) {
            SettingsSection("Time format") { com.chandrabindu.home.ui.tv.TvTimeFormat(repo) }
            SettingsSection("Screensaver") { TvScreensaverToggle() }
            SettingsSection("This TV's room") { TvRoomPicker(s) { repo.describeTv() } }
            SettingsSection("Account") {
                Spacer(Modifier.height(4.dp))
                for (p in accountPanels) PanelRow(p.icon, p.title) { panel = p.key }
                Spacer(Modifier.height(8.dp))
            }
        }
        if (s.isAdmin) {
            SettingsSection("House") { for (p in housePanels) PanelRow(p.icon, p.title) { panel = p.key } }
            if (hubPanels.isNotEmpty()) SettingsSection("Hub") { for (p in hubPanels) PanelRow(p.icon, p.title) { panel = p.key } }
        }
        Version()
    }
}

/** The phone's first page: linking a device, which people look for most, then one row per group. */
@Composable
private fun GroupList(repo: HomeRepository, s: HomeState, onPanel: (String) -> Unit, onGroup: (SettingsGroup) -> Unit) {
    val sk = LocalSleek.current
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (s.session != null) Row(
            Modifier.fillMaxWidth().pressable { onPanel("link") }.glass(sk).padding(20.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Box(
                Modifier.size(48.dp).clip(Rounded2xl).background(if (sk.dark) Brush.linearGradient(listOf(Color.White, Color.White)) else Brush.linearGradient(listOf(Tw.brand500, Tw.brand400))),
                contentAlignment = Alignment.Center,
            ) { SIcon(Lucide.Link, 24.dp, if (sk.dark) Tw.slate900 else Color.White) }
            Column(Modifier.weight(1f)) {
                Text("Link a device", fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
                Text("Sign in a TV, the Telegram bot or another device with a code", fontSize = 14.sp, lineHeight = 19.sp, color = sk.muted)
            }
            SIcon(Lucide.ChevronRight, 18.dp, sk.faint)
        }
        Column(Modifier.fillMaxWidth().glass(sk).padding(horizontal = 20.dp, vertical = 8.dp)) {
            for (g in SettingsGroup.visible(s.isAdmin)) Row(
                Modifier.fillMaxWidth().pressable { onGroup(g) }.padding(vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                SIcon(g.icon, 22.dp, sk.muted)
                Column(Modifier.weight(1f)) {
                    Text(g.label, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
                    Text(g.blurb, fontSize = 13.sp, lineHeight = 18.sp, color = sk.muted)
                }
                SIcon(Lucide.ChevronRight, 16.dp, sk.faint)
            }
        }
        s.session?.let { me ->
            Column(Modifier.fillMaxWidth().glass(sk).padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Signed in as ${me.username}${if (s.isAdmin) " (admin)" else ""}", fontSize = 15.sp, fontWeight = FontWeight.Medium, color = sk.title)
                BtnGhost(onClick = { repo.signOut() }) {
                    BtnIcon(Lucide.LogOut)
                    Text("Sign out", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = Tw.red500)
                }
            }
        }
        Version()
    }
}

private val SettingsGroup.icon: ImageVector
    get() = when (this) {
        SettingsGroup.PHONE -> Lucide.Smartphone
        SettingsGroup.ACCOUNT -> Lucide.User
        SettingsGroup.HOME -> Lucide.House
        SettingsGroup.POWER -> Lucide.Zap
        SettingsGroup.SAFETY -> Lucide.ShieldCheck
        SettingsGroup.ASSISTANT -> Lucide.Sparkles
        SettingsGroup.CONNECTIONS -> Lucide.HousePlug
        SettingsGroup.DEVICES -> Lucide.Server
    }

/** One group's items. */
@Composable
private fun GroupPage(group: SettingsGroup, repo: HomeRepository, s: HomeState, theme: ThemeStore, onPanel: (String) -> Unit) {
    val sk = LocalSleek.current
    if (group != SettingsGroup.PHONE) {
        Column(Modifier.fillMaxWidth().glass(sk).padding(horizontal = 20.dp, vertical = 10.dp)) {
            for (key in group.panels) panelsFor(s.isAdmin).firstOrNull { it.key == key }?.let { p -> PanelRow(p.icon, p.title) { onPanel(p.key) } }
        }
        return
    }
    var tileVersion by remember { mutableIntStateOf(0) }
    SettingsSection("Home hub") { HubAddress(repo, s) }
    SettingsSection("Appearance") { ThemePicker(theme) }
    if (s.session != null) SettingsSection("Quick Settings tiles") {
        Text(
            "Choose the controls for the three favourite tiles, and the routine the routine tile runs. Automatic uses your first three favourites and your first routine.",
            fontSize = 13.sp, lineHeight = 18.sp, color = sk.muted, modifier = Modifier.padding(bottom = 6.dp),
        )
        for (slot in 0..2) key(tileVersion) { TileSlotPicker(repo, s, slot) { tileVersion++ } }
        key(tileVersion) { RoutineTilePicker(repo, s) { tileVersion++ } }
    }
    if (s.session != null && s.mains != null) SettingsSection("Power cuts") { PowerWatchToggle(repo) }
    SettingsSection("Control without opening the app") {
        Help("Device controls", "Android 11+: open Quick Settings (or hold power), tap Device controls, choose Chandrabindu and pick your switches. Turn on \"Control from locked device\" in Android settings to use them from the lock screen.")
        Help("Quick Settings tiles", "Pull down the shade twice, tap the pencil and drag in \"All off\", the three favourite tiles and the routine tile.")
        Help("App shortcuts", "Long-press the app icon for your first routines and All off; drag one out to pin it to the home screen.")
        Help("Home-screen widget", "Long-press the home screen, Widgets, Chandrabindu.")
    }
}

@Composable
private fun HubAddress(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(hostOf(s.serverAddress), fontFamily = FontFamily.Monospace, fontSize = 15.sp, color = sk.title)
            Text("Only reachable on your home network.", fontSize = 13.sp, color = sk.muted)
        }
        Spacer(Modifier.width(12.dp))
        BtnGhost(onClick = { repo.showServerScreen() }) { BtnText("Change") }
    }
}

@Composable
private fun ThemePicker(theme: ThemeStore) {
    val sk = LocalSleek.current
    Row(
        Modifier.fillMaxWidth().clip(Rounded2xl).background(if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate100).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        for ((key, label) in listOf("system" to "System", "light" to "Light", "dark" to "Dark")) {
            val active = theme.mode == key
            Box(
                Modifier.weight(1f).height(40.dp).pressable { theme.set(key) }.clip(RoundedXl)
                    .then(
                        if (active) Modifier.background(
                            if (sk.dark) Brush.linearGradient(listOf(Color.White, Color.White))
                            else Brush.horizontalGradient(listOf(Tw.brand500, Tw.brand400)),
                        ) else Modifier,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold,
                    color = when {
                        active -> if (sk.dark) Tw.slate900 else Color.White
                        sk.dark -> Tw.slate300
                        else -> Tw.slate500
                    },
                )
            }
        }
    }
}

@Composable
private fun Version() = Text(
    "Chandrabindu ${BuildConfig.VERSION_NAME}", fontSize = 12.sp, color = LocalSleek.current.faint, textAlign = TextAlign.Center,
    modifier = Modifier.fillMaxWidth().padding(vertical = 16.dp),
)

/**
 * Android only: a foreground service keeps the live stream open so "Power cut" and "Power is back"
 * arrive with the app closed. Needs the notification permission (Android 13+) to be any use.
 */
@Composable
private fun PowerWatchToggle(repo: HomeRepository) {
    val context = LocalContext.current
    val on by repo.powerWatch.collectAsState()
    var denied by remember { mutableStateOf(false) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        denied = !granted
        if (granted) repo.setPowerWatch(true)
    }
    ToggleRow(
        "Watch for power cuts", on,
        sub = "Keeps a quiet \"Watching mains power\" notification and a connection to the hub open, so a power cut and the power coming back are announced even with the app closed. Uses a little more battery, and needs the home Wi-Fi and the device gateway.",
    ) { want ->
        denied = false
        when {
            !want -> repo.setPowerWatch(false)
            Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED ->
                ask.launch(Manifest.permission.POST_NOTIFICATIONS)
            else -> repo.setPowerWatch(true)
        }
    }
    if (denied) ErrorNote("Allow notifications for Chandrabindu in Android settings first, or the alerts can't show.")
}

@Composable
private fun Help(title: String, text: String) {
    val sk = LocalSleek.current
    Column(Modifier.padding(vertical = 6.dp)) {
        Text(title, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = sk.title)
        Text(text, fontSize = 13.sp, lineHeight = 18.sp, color = sk.muted)
    }
}

@Composable
private fun TileSlotPicker(repo: HomeRepository, s: HomeState, slot: Int, changed: () -> Unit) {
    val sk = LocalSleek.current
    var open by remember { mutableStateOf(false) }
    val bound = repo.prefs.tileBinding(slot)?.let { s.findRef(it) }
    val effective = s.tileRef(slot, repo.prefs)
    val label = when {
        bound != null -> "${bound.fn.name} · ${bound.room.name}"
        effective != null -> "Automatic (${effective.fn.name} · ${effective.room.name})"
        else -> "Automatic (no favourite yet)"
    }
    Box {
        Row(Modifier.fillMaxWidth().pressable { open = true }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Tile ${slot + 1}", fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = sk.title, modifier = Modifier.widthIn(min = 56.dp))
            Text(label, color = if (sk.dark) Tw.slate200 else Tw.brand600, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            SIcon(Lucide.ChevronRight, 16.dp, sk.faint)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text("Automatic") }, onClick = { repo.prefs.setTileBinding(slot, null); open = false; changed() })
            for (ref in s.favouriteRefs.ifEmpty { s.allControls.take(30) }) {
                DropdownMenuItem(text = { Text("${ref.fn.name} · ${ref.room.name}") }, onClick = {
                    repo.prefs.setTileBinding(slot, ref.id); open = false; changed()
                })
            }
        }
    }
}

@Composable
private fun RoutineTilePicker(repo: HomeRepository, s: HomeState, changed: () -> Unit) {
    val sk = LocalSleek.current
    var open by remember { mutableStateOf(false) }
    val boundId = repo.prefs.get(RoutineTile.KEY_ID)
    val label = when {
        boundId != null -> RoutineTile.label(s, boundId, repo.prefs.get(RoutineTile.KEY_NAME))
        else -> RoutineTile.routine(s, null)?.let { "Automatic (${it.name})" } ?: "Automatic (no routine yet)"
    }
    fun bind(id: String?, name: String?) {
        repo.prefs.put(RoutineTile.KEY_ID, id)
        repo.prefs.put(RoutineTile.KEY_NAME, name)
        open = false
        changed()
    }
    Box {
        Row(Modifier.fillMaxWidth().pressable { open = true }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Routine", fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = sk.title, modifier = Modifier.widthIn(min = 56.dp).padding(end = 8.dp))
            Text(label, color = if (sk.dark) Tw.slate200 else Tw.brand600, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            SIcon(Lucide.ChevronRight, 16.dp, sk.faint)
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text("Automatic") }, onClick = { bind(null, null) })
            for (r in s.routines) DropdownMenuItem(text = { Text(r.name) }, onClick = { bind(r.id, r.name) })
        }
    }
}

// region Before the home screen: connecting, away, sign in

@Composable
internal fun AuthScaffold(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding().verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
        content = content,
    )
}

@Composable
fun SleekLogo(size: Int, base: String) {
    val context = LocalContext.current
    val logo = rememberLogo(base, context)
    if (logo != null) {
        Image(
            logo, contentDescription = "Logo", contentScale = ContentScale.Crop,
            modifier = Modifier.size(size.dp).shadow(6.dp, Rounded2xl).clip(Rounded2xl),
        )
    } else {
        Box(
            Modifier.size(size.dp).shadow(6.dp, Rounded2xl).clip(Rounded2xl).background(Brush.linearGradient(listOf(Tw.brand500, Tw.brand400))),
            contentAlignment = Alignment.Center,
        ) { SIcon(Lucide.House, (size / 2).dp, Color.White) }
    }
}

@Composable
fun SleekChecking(s: HomeState) {
    val sk = LocalSleek.current
    AuthScaffold {
        Spinner(26.dp, sk.muted)
        Spacer(Modifier.height(16.dp))
        Text("Connecting to your home…", color = sk.muted, fontSize = 15.sp)
        Text(hostOf(s.serverAddress), fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = sk.faint, modifier = Modifier.padding(top = 4.dp))
    }
}

@Composable
fun SleekLogin(repo: HomeRepository, s: HomeState, changeAddress: () -> Unit) {
    val sk = LocalSleek.current
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    fun submit() {
        val u = username.trim()
        if (u.isEmpty() || password.isEmpty() || s.signingIn) return
        val p = password
        scope.launch {
            repo.signIn(u, p)
            if (repo.current.session != null) password = ""
        }
    }
    AuthScaffold {
        Column(Modifier.widthIn(max = 448.dp).fillMaxWidth().glass(sk).padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            SleekLogo(64, s.serverAddress)
            Spacer(Modifier.height(18.dp))
            Text("Sign in to Chandrabindu", fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = sk.title, letterSpacing = (-0.4).sp)
            Text("Use the same account as the web app.", fontSize = 14.sp, color = sk.muted, modifier = Modifier.padding(top = 4.dp, bottom = 24.dp))
            GlassField(username, { username = it }, "Username", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Next)
            Spacer(Modifier.height(10.dp))
            GlassField(password, { password = it }, "Password", Modifier.fillMaxWidth(), password = true, imeAction = ImeAction.Go, onDone = ::submit)
            s.loginError?.let { Text(it, color = Tw.red500, fontSize = 13.sp, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) }
            Spacer(Modifier.height(18.dp))
            BtnPrimary(
                Modifier.fillMaxWidth(), enabled = username.isNotBlank() && password.isNotEmpty() && !s.signingIn,
                padding = PaddingValues(vertical = 14.dp), onClick = ::submit,
            ) {
                if (s.signingIn) Spinner(18.dp, LocalContentColor.current)
                BtnText("Sign in", 16)
            }
            Spacer(Modifier.height(20.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(hostOf(s.serverAddress), fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = sk.faint)
                Text(
                    "  Change", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (sk.dark) Tw.slate200 else Tw.brand600,
                    modifier = Modifier.pressable(onClick = changeAddress).padding(4.dp),
                )
            }
        }
    }
}

// endregion
