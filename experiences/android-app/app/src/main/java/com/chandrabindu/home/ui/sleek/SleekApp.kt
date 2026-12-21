package com.chandrabindu.home.ui.sleek

import androidx.compose.runtime.collectAsState
import com.chandrabindu.home.data.RulesStore
import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.spring
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import kotlinx.coroutines.delay
import com.chandrabindu.home.data.Phase
import com.chandrabindu.home.data.LaunchAction
import com.chandrabindu.home.data.Alerts
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.SleekApi
import java.util.Calendar

/** Navigation stack entries (SleekApp.tsx Screen). */
sealed class Screen(val key: String) {
    data object Home : Screen("home")
    data object Favourites : Screen("favourites")
    data object Rooms : Screen("rooms")
    data class Room(val roomId: String) : Screen("room:$roomId")
    data object Routines : Screen("routines")
    data object Automations : Screen("automations")
    data object Shortcuts : Screen("shortcuts")
    data object SwitchGroups : Screen("switchGroups")
    data object Schedules : Screen("schedules")
    data object Usage : Screen("usage")
    data object Drive : Screen("drive")
    data object Share : Screen("share")
    data object Insights : Screen("insights")
    data object Settings : Screen("settings")
    data object Screensaver : Screen("screensaver")

    companion object {
        fun of(key: String): Screen? = when {
            key.startsWith("room:") -> Room(key.removePrefix("room:"))
            else -> listOf(Home, Favourites, Rooms, Routines, Automations, Shortcuts, SwitchGroups, Schedules, Usage, Drive, Share, Insights, Settings, Screensaver)
                .firstOrNull { it.key == key }
        }

        fun of(section: Section): Screen = when (section) {
            Section.FAVOURITES -> Favourites
            Section.ROOMS -> Rooms
            Section.ROUTINES -> Routines
            Section.AUTOMATIONS -> Automations
            Section.SHORTCUTS -> Shortcuts
            Section.SWITCH_GROUPS -> SwitchGroups
            Section.SCHEDULES -> Schedules
            Section.USAGE -> Usage
            Section.DRIVE -> Drive
            Section.SHARE -> Share
            Section.INSIGHTS -> Insights
            Section.SCREENSAVER -> Screensaver
            // Overlays, opened by SleekApp.
            Section.ASSISTANT, Section.GOODNIGHT -> Home
        }
    }
}

/** The protected-off popup stays dismissed until the next launch (process lifetime). */
private object LaunchFlags {
    var protectedDismissed = false
}

private const val NAV_KEY = "sleek-nav"
private const val ASKED_NOTIFICATIONS = "asked_notifications"

private fun loadNav(context: Context): List<String> {
    val raw = context.getSharedPreferences("ui", Context.MODE_PRIVATE).getString(NAV_KEY, null) ?: return listOf("home")
    val keys = raw.split("\n").filter { Screen.of(it) != null }
    return if (keys.isEmpty() || keys.first() != "home") listOf("home") else keys
}

private fun saveNav(context: Context, keys: List<String>) {
    context.getSharedPreferences("ui", Context.MODE_PRIVATE).edit().putString(NAV_KEY, keys.joinToString("\n")).apply()
}

private fun greeting(): String {
    val h = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
    return when {
        h < 12 -> "Good morning"
        h < 18 -> "Good afternoon"
        else -> "Good evening"
    }
}

/** The signed-in app: header, nav stack with slide transitions, and the global overlays. */
@Composable
fun SleekApp(repo: HomeRepository, api: SleekApi, s: HomeState, theme: ThemeStore, toggleTheme: () -> Unit) {
    val context = LocalContext.current
    var stack by rememberSaveable { mutableStateOf(loadNav(context)) }
    var forward by remember { mutableStateOf(true) }
    val rules = remember { RulesStore(repo) }
    val rulesState by rules.state.collectAsState()
    val groupedKeys = remember(rulesState.groups) { rulesState.groups.flatMap { g -> g.members.map { it.key } }.toSet() }
    var pendingProtected by remember { mutableStateOf<PendingProtected?>(null) }
    var protDismissed by remember { mutableStateOf(LaunchFlags.protectedDismissed) }
    var goodnight by remember { mutableStateOf(false) }
    var assistant by remember { mutableStateOf(false) }

    val launch by repo.launch.collectAsState()
    // A launcher shortcut's routine runs once the house is up (All off opens its confirm below).
    LaunchedEffect(launch, s.phase) {
        val a = launch as? LaunchAction.RunRoutine ?: return@LaunchedEffect
        if (s.phase != Phase.READY) return@LaunchedEffect
        repo.launch.value = null
        val routine = s.routines.firstOrNull { it.id == a.id }
        if (routine != null) repo.run(routine, announce = true) else repo.show("That routine isn't on this hub any more", error = true)
    }
    // Alerts need the notification permission (Android 13+): asked once, a moment after the house shows.
    val askNotifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    LaunchedEffect(s.phase) {
        val granted = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!Alerts.shouldAsk(s, Build.VERSION.SDK_INT, granted, repo.prefs.get(ASKED_NOTIFICATIONS) == "1")) return@LaunchedEffect
        delay(3_000)
        repo.prefs.put(ASKED_NOTIFICATIONS, "1")
        askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
    }

    // The Drive tile shows only when the hub has a drive set up (asked over the hub address, so it works away from home too).
    var driveEnabled by remember { mutableStateOf(false) }
    LaunchedEffect(s.session?.token, s.phase) {
        if (s.phase != Phase.READY) return@LaunchedEffect
        driveEnabled = runCatching { repo.client.get("/api/drive/status").optBoolean("enabled") }.getOrDefault(false)
    }

    val screen = Screen.of(stack.last()) ?: Screen.Home
    // Tile badges and the home count need the list everywhere, not just on its screen.
    PollSchedules(repo)
    LaunchedEffect(stack) { saveNav(context, stack) }
    // A restored room that no longer exists drops back gracefully.
    LaunchedEffect(screen, s.rooms) {
        if (screen is Screen.Room && s.rooms.isNotEmpty() && s.rooms.none { it.id == screen.roomId }) {
            stack = if (stack.size > 1) stack.dropLast(1) else listOf("home")
        }
    }
    // Rules load once (switch-group badges need them) and again whenever a rules screen opens.
    LaunchedEffect(screen.key, s.session?.token) {
        if (stack.size == 1 || screen in setOf(Screen.Routines, Screen.Automations, Screen.Shortcuts, Screen.SwitchGroups)) rules.load()
    }

    fun go(sc: Screen) { forward = true; stack = stack + sc.key }
    fun back() { forward = false; if (stack.size > 1) stack = stack.dropLast(1) }
    fun home() { forward = false; stack = listOf("home") }
    fun switchRoom(roomId: String) {
        val top = Screen.of(stack.last()) as? Screen.Room ?: return
        if (top.roomId == roomId) return
        val ids = s.rooms.map { it.id }
        forward = ids.indexOf(roomId) >= ids.indexOf(top.roomId)
        stack = stack.dropLast(1) + Screen.Room(roomId).key
    }
    BackHandler(enabled = stack.size > 1) { back() }
    val slidePx = with(LocalDensity.current) { 48.dp.roundToPx() }

    val title = when (screen) {
        Screen.Home -> s.houseName
        Screen.Rooms -> "Rooms"
        is Screen.Room -> s.rooms.firstOrNull { it.id == screen.roomId }?.name ?: "Room"
        Screen.Favourites -> "Favourites"
        Screen.Routines -> "Routines"
        Screen.Automations -> "Automations"
        Screen.Shortcuts -> "Shortcuts"
        Screen.SwitchGroups -> "Switch Groups"
        Screen.Schedules -> "Schedules"
        Screen.Usage -> "Usage"
        Screen.Drive -> "Drive"
        Screen.Share -> "Nearby Share"
        Screen.Insights -> "Insights"
        Screen.Settings -> "Settings"
        Screen.Screensaver -> "Screensaver"
    }

    val off = s.protectedOff
    val showProtected = off.isNotEmpty() && !protDismissed
    // Android 12+ can blur what's behind a dialog, like the web's backdrop-blur.
    val modalOpen = showProtected || pendingProtected != null || s.appLocked || s.setupIncomplete
    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().then(if (modalOpen) Modifier.blur(10.dp) else Modifier)) {
            Header(
                atHome = screen == Screen.Home, title = title, base = s.serverAddress,
                dark = LocalSleek.current.dark, toggleTheme = toggleTheme,
                back = ::back, home = ::home,
                settings = { go(Screen.Settings) }, logout = { repo.signOut() },
                mains = { MainsButton(repo, s, big = screen != Screen.Home) },
            )
            MainsBanner(repo, s)
            if (screen is Screen.Room) SleekRoomSwitcher(s, screen.roomId, ::switchRoom)

            AnimatedContent(
                targetState = screen,
                transitionSpec = {
                    // Screen slide like motion.ts: 48px in from the right on push, from the left on pop.
                    val spec = spring<androidx.compose.ui.unit.IntOffset>(stiffness = 400f, dampingRatio = 0.9f)
                    val dx = if (forward) slidePx else -slidePx
                    (slideInHorizontally(spec) { dx } + fadeIn(spring(stiffness = 400f))) togetherWith
                        (slideOutHorizontally(spec) { -dx } + fadeOut(spring(stiffness = 400f)))
                },
                contentKey = { it.key },
                modifier = Modifier.weight(1f).fillMaxWidth(),
                label = "screen",
            ) { sc ->
                Column(
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding()
                        .padding(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 120.dp)
                        .navigationBarsPadding(),
                ) {
                    val request = { p: PendingProtected -> pendingProtected = p }
                    when (sc) {
                        Screen.Home -> SleekHomeScreen(repo, s, driveEnabled, extra = { if (s.editing) CloudSyncButton(repo) }) {
                            when (it) {
                                Section.GOODNIGHT -> goodnight = true
                                Section.ASSISTANT -> assistant = true
                                else -> go(Screen.of(it))
                            }
                        }
                        Screen.Favourites -> SleekFavourites(repo, s, groupedKeys, request)
                        Screen.Rooms -> {
                            if (s.editing) Row(Modifier.fillMaxWidth().padding(bottom = 16.dp), horizontalArrangement = Arrangement.End) { AddRoomButton(repo) }
                            SleekRoomList(s) { go(Screen.Room(it)) }
                        }
                        is Screen.Room -> s.rooms.firstOrNull { it.id == sc.roomId }?.let { room ->
                            SleekRoomDetail(repo, s, room, groupedKeys, request)
                        }
                        Screen.Routines -> SleekRoutinesScreen(repo, s, rules)
                        Screen.Automations -> SleekAutomationsScreen(s, rules)
                        Screen.Shortcuts -> SleekShortcutsScreen(api, s, rules)
                        Screen.SwitchGroups -> SleekSwitchGroupsScreen(repo, s, rules)
                        Screen.Schedules -> SleekSchedulesScreen(repo, s)
                        Screen.Usage -> SleekUsage(api)
                        Screen.Drive -> SleekDrive(repo, s)
                        Screen.Share -> SleekShare(repo)
                        Screen.Insights -> SleekInsights(api, s) { go(Screen.Settings) }
                        Screen.Settings -> SleekSettings(repo, s, theme) { home() }
                        Screen.Screensaver -> SleekScreensaverScreen(repo, s)
                    }
                }
            }
        }

        MasterControl(repo, s, raised = s.isAdmin, requestOff = launch == LaunchAction.AllOff) { repo.launch.value = null }
        if (s.isAdmin) ModeFab(repo, s)
        SleekAssistant(api, repo, assistant, showButton = s.aiAvailable) { assistant = it }
        SleekToast(s) { repo.dismissToast() }
        QualityBanner(s)

        if (showProtected) {
            ProtectedAlert(repo, off) {
                protDismissed = true
                LaunchFlags.protectedDismissed = true
            }
        }
        pendingProtected?.let { p -> ProtectedConfirm(repo, p) { pendingProtected = null } }
        if (goodnight) SleekGoodnight(repo, s) { goodnight = false }
        ScreensaverHost(repo, s)
        if (s.appLocked) LockedOverlay(repo, s)
        if (s.setupIncomplete) SuperProtectedGate(api, s)
    }
}

@Composable
private fun Header(
    atHome: Boolean,
    title: String,
    base: String,
    dark: Boolean,
    toggleTheme: () -> Unit,
    back: () -> Unit,
    home: () -> Unit,
    settings: () -> Unit,
    logout: () -> Unit,
    mains: @Composable () -> Unit,
) {
    val sk = LocalSleek.current
    Column(Modifier.fillMaxWidth().background(sk.headerBg)) {
        Row(
            Modifier.statusBarsPadding().fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (atHome) {
                SleekLogo(48, base)
            } else {
                IconBtn(Lucide.ChevronLeft, "Back", big = true, iconSize = 26.dp, onClick = back)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                if (atHome) {
                    Text(
                        greeting().uppercase(), fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.6.sp,
                        color = if (sk.dark) Tw.slate500 else Tw.slate400, lineHeight = 14.sp,
                    )
                }
                Text(
                    title, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.6).sp,
                    color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis, lineHeight = 30.sp,
                )
            }
            Spacer(Modifier.width(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                val themeIcon = if (dark) Lucide.Sun else Lucide.Moon
                mains()
                if (atHome) {
                    IconBtn(themeIcon, "Toggle theme", onClick = toggleTheme)
                    IconBtn(Lucide.Settings, "Settings", onClick = settings)
                    IconBtn(Lucide.LogOut, "Log out", onClick = logout)
                } else {
                    IconBtn(themeIcon, "Toggle theme", big = true, iconSize = 16.dp, onClick = toggleTheme)
                    IconBtn(Lucide.House, "Home", big = true, iconSize = 22.dp, onClick = home)
                }
            }
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(sk.headerBorder))
    }
}
