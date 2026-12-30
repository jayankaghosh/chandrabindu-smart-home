package com.chandrabindu.home.ui.tv

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.ControlRef
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.OfflineList
import com.chandrabindu.home.data.Room
import com.chandrabindu.home.data.RulesStore
import com.chandrabindu.home.data.SleekApi
import com.chandrabindu.home.data.TvSides
import com.chandrabindu.home.ui.sleek.BluetoothNotice
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.LockedOverlay
import com.chandrabindu.home.ui.sleek.LockedRoom
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.MainsBanner
import com.chandrabindu.home.ui.sleek.MainsButton
import com.chandrabindu.home.ui.sleek.MasterControl
import com.chandrabindu.home.ui.sleek.OfflineSheet
import com.chandrabindu.home.ui.sleek.PanelLockToggle
import com.chandrabindu.home.ui.sleek.PendingProtected
import com.chandrabindu.home.ui.sleek.PollSchedules
import com.chandrabindu.home.ui.sleek.ProtectedAlert
import com.chandrabindu.home.ui.sleek.ProtectedConfirm
import com.chandrabindu.home.ui.sleek.QualityBanner
import com.chandrabindu.home.ui.sleek.RoundedXl
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.ScreensaverHost
import com.chandrabindu.home.ui.sleek.SleekLogo
import com.chandrabindu.home.ui.sleek.glass
import com.chandrabindu.home.ui.sleek.SleekRoutinesScreen
import com.chandrabindu.home.ui.sleek.SleekSchedulesScreen
import com.chandrabindu.home.ui.sleek.SleekSettings
import com.chandrabindu.home.ui.sleek.SleekToast
import com.chandrabindu.home.ui.sleek.SleekUsage
import com.chandrabindu.home.ui.sleek.SuperProtectedGate
import com.chandrabindu.home.ui.sleek.ThemeStore
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.WhatsOnSheet
import com.chandrabindu.home.ui.sleek.plugSwitch
import com.chandrabindu.home.ui.sleek.pressable
import com.chandrabindu.home.ui.sleek.roomOnCount
import com.chandrabindu.home.ui.sleek.webRoomIcon

/** The launch-time protected-off popup stays dismissed for the process, as on the phone. */
private object TvLaunch {
    var protectedDismissed = false
}

private const val HOME = "home"

/** Overscan: TVs may crop the outer few percent of the picture. */
internal val SafeX = 48.dp
internal val SafeY = 27.dp

/**
 * The signed-in app on a TV. It opens on a launcher with three sides: Home Control, Drive and Game Nights. The
 * first two have a switch to each other, and Back from a side's top level returns to the launcher.
 * The house-wide overlays (lock, setup gate, protected popup, screensaver) cover every side.
 */
@Composable
fun TvApp(repo: HomeRepository, api: SleekApi, s: HomeState, theme: ThemeStore) {
    // Not remembered across launches on purpose: every launch asks which side.
    var side by rememberSaveable { mutableStateOf<TvSides.Side?>(null) }
    var lastSide by rememberSaveable { mutableStateOf(TvSides.Side.HOME) }
    var whatsOn by remember { mutableStateOf(false) }
    var offline by remember { mutableStateOf(false) }
    var allOff by remember { mutableStateOf(false) }
    var pendingProtected by remember { mutableStateOf<PendingProtected?>(null) }
    var protDismissed by remember { mutableStateOf(TvLaunch.protectedDismissed) }
    val rules = remember { RulesStore(repo) }
    LaunchedEffect(s.session?.token) { rules.load() }
    // Drive is offered only when the hub has one set up, as on the phone. Null while asking.
    var driveEnabled by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(s.session?.token) {
        driveEnabled = runCatching { repo.client.get("/api/drive/status").optBoolean("enabled") }.getOrDefault(false)
    }
    PollSchedules(repo)
    fun go(to: TvSides.Side?) {
        side?.let { lastSide = it }
        side = to
    }

    val off = s.protectedOff
    val showProtected = off.isNotEmpty() && !protDismissed
    val modalOpen = showProtected || pendingProtected != null || s.appLocked || s.setupIncomplete
    val offlineCount = OfflineList.of(s).sumOf { it.devices.size }

    Box(Modifier.fillMaxSize()) {
        // Drive and Game Nights keep to the safe area themselves: their backdrops run to the edges of the screen.
        val safe = if (side == TvSides.Side.DRIVE || side == TvSides.Side.GAMES) Modifier else Modifier.padding(horizontal = SafeX, vertical = SafeY)
        Box(Modifier.fillMaxSize().then(if (modalOpen) Modifier.blur(10.dp) else Modifier).then(safe)) {
            when (side) {
                null -> TvLauncher(s, driveEnabled, lastSide, repo::switchUser) { go(it) }
                TvSides.Side.HOME -> TvHomeControl(
                    repo, api, s, theme, rules, showDrive = driveEnabled == true, offlineCount = offlineCount,
                    request = { pendingProtected = it }, openWhatsOn = { whatsOn = true }, openOffline = { offline = true }, requestAllOff = { allOff = true },
                    toDrive = { go(TvSides.Side.DRIVE) }, toLauncher = { go(null) },
                )
                TvSides.Side.DRIVE -> TvDrive(repo, toHome = { go(TvSides.Side.HOME) }, onExit = { go(null) })
                TvSides.Side.GAMES -> TvGames(s) { go(null) }
            }
        }

        MasterControl(repo, s, requestOff = allOff, fab = false) { allOff = false }
        SleekToast(s) { repo.dismissToast() }
        QualityBanner(s)
        if (whatsOn) WhatsOnSheet(repo, s) { whatsOn = false }
        if (offline) OfflineSheet(repo, s) { offline = false }
        if (showProtected) {
            ProtectedAlert(repo, off) {
                protDismissed = true
                TvLaunch.protectedDismissed = true
            }
        }
        pendingProtected?.let { p -> ProtectedConfirm(repo, p) { pendingProtected = null } }
        ScreensaverHost(repo, s)
        if (s.appLocked) LockedOverlay(repo, s)
        if (s.setupIncomplete) SuperProtectedGate(api, s)
    }
}

/** The first screen after sign-in: three big choices. Focus starts on the side last left (Home Control at launch). */
@Composable
private fun TvLauncher(s: HomeState, driveEnabled: Boolean?, last: TvSides.Side, switchUser: () -> Unit, pick: (TvSides.Side) -> Unit) {
    val sk = LocalSleek.current
    val home = remember { FocusRequester() }
    val drive = remember { FocusRequester() }
    val games = remember { FocusRequester() }
    LaunchedEffect(Unit) {
        withFrameNanos { }
        val to = when {
            last == TvSides.Side.GAMES -> games
            last == TvSides.Side.DRIVE && driveEnabled == true -> drive
            else -> home
        }
        runCatching { to.requestFocus() }
    }
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SleekLogo(56, s.serverAddress)
            Spacer(Modifier.width(16.dp))
            Text(s.houseName, fontSize = 34.sp, fontWeight = FontWeight.SemiBold, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Spacer(Modifier.height(40.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
            LauncherChoice(Lucide.House, "Home Control", "Rooms, favourites, routines and the rest of the house", true, Modifier.focusRequester(home)) { pick(TvSides.Side.HOME) }
            LauncherChoice(Lucide.HardDrive, "Drive", TvSides.driveNote(driveEnabled), driveEnabled == true, Modifier.focusRequester(drive)) { pick(TvSides.Side.DRIVE) }
            LauncherChoice(Lucide.Dices, "Game Nights", "Play together on this TV, with phones in hand", true, Modifier.focusRequester(games)) { pick(TvSides.Side.GAMES) }
        }
        s.session?.let { me ->
            Spacer(Modifier.height(28.dp))
            TvPress("${me.label}, switch user", 16.dp, onClick = switchUser) {
                Row(Modifier.padding(start = 8.dp, end = 18.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    TvAvatar(s.serverAddress, me.avatar, me.label, 40.dp)
                    Text(me.label, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = sk.text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 260.dp))
                    Text("Switch user", fontSize = 17.sp, color = sk.muted)
                }
            }
        }
    }
}

@Composable
private fun LauncherChoice(icon: ImageVector, title: String, note: String, enabled: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val sk = LocalSleek.current
    // A disabled choice isn't focusable, so the remote can't land on it.
    Column(
        modifier.width(272.dp).height(236.dp).pressable(enabled = enabled, onClick = onClick).glass(sk)
            .then(if (enabled) Modifier else Modifier.alpha(0.5f)).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SIcon(icon, 48.dp, if (enabled) (if (sk.dark) Color.White else Tw.brand500) else sk.muted)
        Spacer(Modifier.weight(1f))
        Text(title, fontSize = 28.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
        Text(note, fontSize = 17.sp, lineHeight = 24.sp, color = sk.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

/**
 * Home Control: a left rail and a content area, driven by the remote. Back goes from the content
 * to the rail, then to Home, then to the launcher. Admin authoring isn't here.
 */
@Composable
private fun TvHomeControl(
    repo: HomeRepository,
    api: SleekApi,
    s: HomeState,
    theme: ThemeStore,
    rules: RulesStore,
    showDrive: Boolean,
    offlineCount: Int,
    request: (PendingProtected) -> Unit,
    openWhatsOn: () -> Unit,
    openOffline: () -> Unit,
    requestAllOff: () -> Unit,
    toDrive: () -> Unit,
    toLauncher: () -> Unit,
) {
    var view by rememberSaveable { mutableStateOf(HOME) }
    var railFocused by remember { mutableStateOf(false) }
    // One per rail entry, so coming back into the rail lands on the open view's entry.
    val railItems = remember { mutableMapOf<String, FocusRequester>() }
    fun railItem(key: String) = railItems.getOrPut(key) { FocusRequester() }
    val homeItem = railItem(HOME)
    val content = remember { FocusRequester() }
    // Bumped to move focus into the content once the new view has composed.
    var enterContent by remember { mutableStateOf(1) }

    LaunchedEffect(view, enterContent) {
        withFrameNanos { }
        runCatching { content.requestFocus() }
    }
    // A room that went away (renamed hub, re-sync) drops back to Home.
    LaunchedEffect(view, s.rooms) {
        if (view.startsWith("room:") && s.rooms.isNotEmpty() && s.rooms.none { "room:${it.id}" == view }) view = HOME
    }
    BackHandler {
        when (TvSides.homeBack(railFocused, view == HOME)) {
            TvSides.HomeBack.TO_RAIL -> runCatching { railItem(view).requestFocus() }
            TvSides.HomeBack.TO_HOME_VIEW -> {
                view = HOME
                runCatching { homeItem.requestFocus() }
            }
            TvSides.HomeBack.TO_LAUNCHER -> toLauncher()
        }
    }
    fun open(key: String) {
        view = key
        enterContent++
    }

    Row(Modifier.fillMaxSize()) {
        Column(
            Modifier.width(232.dp).fillMaxHeight()
                .onFocusChanged { railFocused = it.hasFocus }.focusRestorer(railItem(view)).focusGroup()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Row(Modifier.padding(start = 8.dp, bottom = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                SleekLogo(44, s.serverAddress)
                Spacer(Modifier.width(12.dp))
                Text(s.houseName, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = LocalSleek.current.title, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            // The one switch to the other side.
            if (showDrive) RailItem(Lucide.HardDrive, "Drive", false, Modifier.padding(bottom = 8.dp)) { toDrive() }
            RailItem(Lucide.House, "Home", view == HOME, Modifier.focusRequester(homeItem)) { open(HOME) }
            RailLabel("Rooms")
            for (room in s.rooms.filter { it.devices.isNotEmpty() }) {
                val n = roomOnCount(s, room)
                RailItem(
                    if (room.isBlocked) Lucide.Lock else webRoomIcon(room.name), room.name, view == "room:${room.id}",
                    Modifier.focusRequester(railItem("room:${room.id}")), badge = if (!room.isBlocked && n > 0) "$n" else null,
                ) { open("room:${room.id}") }
            }
            RailLabel("House")
            RailItem(Lucide.WandSparkles, "Routines", view == "routines", Modifier.focusRequester(railItem("routines"))) { open("routines") }
            RailItem(Lucide.Lightbulb, "What's on", false, badge = "${s.onCount}") { openWhatsOn() }
            RailItem(Lucide.WifiOff, "Offline", false, badge = if (offlineCount > 0) "$offlineCount" else null) { openOffline() }
            RailItem(Lucide.AlarmClock, "Schedules", view == "schedules", Modifier.focusRequester(railItem("schedules")), badge = s.schedules.size.takeIf { it > 0 }?.toString()) { open("schedules") }
            RailItem(Lucide.BarChart3, "Usage", view == "usage", Modifier.focusRequester(railItem("usage"))) { open("usage") }
            RailItem(Lucide.Settings, "Settings", view == "settings", Modifier.focusRequester(railItem("settings"))) { open("settings") }
            Spacer(Modifier.height(8.dp))
            RailItem(Lucide.PowerOff, "All off", false) { requestAllOff() }
        }
        Spacer(Modifier.width(32.dp))
        Column(
            Modifier.weight(1f).fillMaxHeight()
                .focusRequester(content).focusRestorer().focusGroup()
                .verticalScroll(key(view) { rememberScrollState() }),
        ) {
            MainsBanner(repo, s)
            when {
                view == HOME -> TvHome(repo, s, request, openWhatsOn = openWhatsOn, openOffline = openOffline, offlineCount = offlineCount)
                view.startsWith("room:") -> s.rooms.firstOrNull { "room:${it.id}" == view }?.let { TvRoom(repo, s, it, request) }
                view == "routines" -> { TvTitle("Routines"); SleekRoutinesScreen(repo, s, rules) }
                view == "schedules" -> { TvTitle("Schedules"); SleekSchedulesScreen(repo, s) }
                view == "usage" -> { TvTitle("Usage"); SleekUsage(api) }
                view == "settings" -> { TvTitle("Settings"); SleekSettings(repo, s, theme) { open(HOME) } }
            }
            Spacer(Modifier.height(48.dp))
        }
    }
}

@Composable
private fun RailLabel(text: String) {
    Text(text.uppercase(), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.6.sp, color = LocalSleek.current.faint, modifier = Modifier.padding(start = 12.dp, top = 14.dp, bottom = 4.dp))
}

@Composable
private fun RailItem(icon: ImageVector, label: String, selected: Boolean, modifier: Modifier = Modifier, badge: String? = null, onClick: () -> Unit) {
    val sk = LocalSleek.current
    val fg = when {
        selected -> if (sk.dark) Tw.slate900 else Color.White
        sk.dark -> Tw.slate200
        else -> Tw.slate700
    }
    Row(
        modifier.fillMaxWidth().pressable(onClick = onClick).clip(RoundedXl)
            .background(if (selected) (if (sk.dark) Color.White else Tw.brand500) else Color.Transparent)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SIcon(icon, 22.dp, fg)
        Spacer(Modifier.width(14.dp))
        Text(label, fontSize = 18.sp, fontWeight = FontWeight.Medium, color = fg, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        badge?.let { Text(it, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = if (selected) fg else sk.muted) }
    }
}

@Composable
private fun TvTitle(text: String) {
    Text(text, fontSize = 32.sp, fontWeight = FontWeight.SemiBold, color = LocalSleek.current.title, modifier = Modifier.padding(bottom = 20.dp))
}

@Composable
private fun SectionLabel(text: String) {
    Text(text.uppercase(), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.5.sp, color = LocalSleek.current.faint, modifier = Modifier.padding(top = 28.dp, bottom = 12.dp))
}

/** Home: the counts, favourites and routines, one press each. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TvHome(
    repo: HomeRepository,
    s: HomeState,
    request: (PendingProtected) -> Unit,
    openWhatsOn: () -> Unit,
    openOffline: () -> Unit,
    offlineCount: Int,
) {
    val sk = LocalSleek.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(s.houseName, fontSize = 32.sp, fontWeight = FontWeight.SemiBold, color = sk.title, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (s.mains != null) MainsButton(repo, s, big = true)
    }
    Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        StatusChip(Lucide.Lightbulb, "${s.onCount} on", if (s.onCount > 0) Tw.amber500 else Tw.slate400, openWhatsOn)
        if (offlineCount > 0) StatusChip(Lucide.WifiOff, "$offlineCount offline", if (sk.dark) Tw.amber300 else Tw.amber700, openOffline)
    }
    SectionLabel("Favourites")
    val favs = s.favouriteRefs
    if (favs.isEmpty()) {
        Text("Hold Select on any switch in a room and choose Add to favourites.", fontSize = 17.sp, color = sk.muted)
    } else {
        TvTileGrid(favs) { ref, w -> TvControlTile(repo, s, ref, w, caption = "${ref.room.name} · ${ref.device.name}", requestProtected = request) }
    }
    if (s.routines.isNotEmpty()) {
        SectionLabel("Routines")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            for (r in s.routines) {
                val busy = s.isPending("routine:${r.id}")
                BtnPrimary(enabled = !busy && !s.appLocked && !s.setupIncomplete, padding = androidx.compose.foundation.layout.PaddingValues(horizontal = 20.dp, vertical = 14.dp), onClick = { repo.run(r) }) {
                    BtnIcon(if (s.routineResult[r.id] != null) Lucide.Check else Lucide.Play, 20.dp)
                    BtnText(s.routineResult[r.id]?.let { "${r.name}: $it" } ?: r.name, 18)
                }
            }
        }
    }
}

@Composable
private fun StatusChip(icon: ImageVector, text: String, tint: Color, onClick: () -> Unit) {
    val sk = LocalSleek.current
    Row(
        Modifier.pressable(onClick = onClick).clip(RoundedXl).background(sk.chipBg).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        SIcon(icon, 20.dp, tint)
        Text(text, fontSize = 18.sp, fontWeight = FontWeight.Medium, color = if (sk.dark) Tw.slate200 else Tw.slate700)
    }
}

/** A room: each panel's name and its tiles, as on the phone but laid out for the remote. */
@Composable
private fun TvRoom(repo: HomeRepository, s: HomeState, room: Room, request: (PendingProtected) -> Unit) {
    val sk = LocalSleek.current
    TvTitle(room.name)
    if (room.isBlocked) return LockedRoom(repo, room)
    val devices = room.devices.filter { d -> d.functions.any(Controls::isListed) }
    if (devices.isEmpty()) Text("No controllable switches in this room.", fontSize = 17.sp, color = sk.muted)
    Column(verticalArrangement = Arrangement.spacedBy(28.dp)) {
        for (device in devices) {
            Column {
                Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(device.name.uppercase(), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.5.sp, color = sk.faint, modifier = Modifier.weight(1f))
                    if (device.id in s.offline) Text("offline", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = if (sk.dark) Tw.amber300 else Tw.amber600, modifier = Modifier.padding(end = 8.dp))
                    if (!device.bluetooth) device.functions.firstOrNull(Controls::isChildLock)?.let { PanelLockToggle(repo, s, ControlRef(room, device, it)) }
                }
                if (device.bluetooth) {
                    BluetoothNotice()
                } else {
                    // A power plug is one switch; its readings stay on the phone.
                    val fns = plugSwitch(device)?.let { listOf(it) } ?: device.functions.filter(Controls::isListed)
                    TvTileGrid(fns.map { ControlRef(room, device, it) }) { ref, w -> TvControlTile(repo, s, ref, w, requestProtected = request) }
                }
            }
        }
    }
}
