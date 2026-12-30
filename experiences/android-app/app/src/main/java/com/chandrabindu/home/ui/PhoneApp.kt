package com.chandrabindu.home.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.LaunchAction
import com.chandrabindu.home.data.Phase
import com.chandrabindu.home.data.PhoneSides
import com.chandrabindu.home.data.SleekApi
import com.chandrabindu.home.data.TvSides
import com.chandrabindu.home.ui.sleek.ApproveTv
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.LockedOverlay
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.ProtectedAlert
import com.chandrabindu.home.ui.sleek.QualityBanner
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.ScreensaverHost
import com.chandrabindu.home.ui.sleek.SleekApp
import com.chandrabindu.home.ui.sleek.SleekLogo
import com.chandrabindu.home.ui.sleek.SleekToast
import com.chandrabindu.home.ui.sleek.SuperProtectedGate
import com.chandrabindu.home.ui.sleek.ThemeStore
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.glass
import com.chandrabindu.home.ui.sleek.pressable
import com.chandrabindu.home.ui.theatre.PhoneTheatre
import kotlin.math.max
import kotlin.math.min
import kotlinx.coroutines.launch

/** The launch-time protected-off popup stays dismissed until the next launch (process lifetime). */
private object LaunchFlags {
    var protectedDismissed = false
}

/**
 * The signed-in app on a phone or tablet: a start screen with two sides, Home Control ([SleekApp]) and Drive
 * ([PhoneTheatre]), as on the TV. The house-wide overlays (lock, setup gate, protected popup, screensaver) cover every
 * side. [onDarkSide] hears whether the side showing is dark whatever the theme.
 */
@Composable
fun PhoneApp(repo: HomeRepository, api: SleekApi, s: HomeState, theme: ThemeStore, toggleTheme: () -> Unit, onDarkSide: (Boolean) -> Unit) {
    val launch by repo.launch.collectAsState()
    // Kept while the app is, and not across launches on purpose: every launch asks which side.
    var side by rememberSaveable { mutableStateOf(PhoneSides.after(null, repo.launch.value)) }
    // Drive opened from Home Control's tile goes back there, not to the start screen.
    var fromHome by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(launch) {
        side = PhoneSides.after(side, launch)
        if (launch == LaunchAction.Open) repo.launch.value = null
    }
    var protDismissed by remember { mutableStateOf(LaunchFlags.protectedDismissed) }
    // Drive is offered only when the hub has one set up (asked over the hub address, so it works away from home too). Null while asking.
    var driveEnabled by remember { mutableStateOf<Boolean?>(null) }
    LaunchedEffect(s.session?.token, s.phase) {
        if (s.phase != Phase.READY) return@LaunchedEffect
        driveEnabled = runCatching { repo.client.get("/api/drive/status").optBoolean("enabled") }.getOrDefault(driveEnabled ?: false)
    }
    DisposableEffect(side) {
        onDarkSide(side == TvSides.Side.DRIVE)
        onDispose { onDarkSide(false) }
    }

    val off = s.protectedOff
    val showProtected = off.isNotEmpty() && !protDismissed
    // Android 12+ can blur what's behind a dialog, like the web's backdrop-blur.
    val modalOpen = showProtected || s.appLocked || s.setupIncomplete
    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().then(if (modalOpen) Modifier.blur(10.dp) else Modifier)) {
            when (side) {
                null -> StartScreen(s, driveEnabled) { fromHome = false; side = it }
                TvSides.Side.HOME -> SleekApp(repo, api, s, theme, driveEnabled == true, toggleTheme, toStart = { side = null }) { fromHome = true; side = TvSides.Side.DRIVE }
                TvSides.Side.DRIVE -> PhoneTheatre(repo, s, toHome = { side = TvSides.Side.HOME }) { side = if (fromHome) TvSides.Side.HOME else null }
                // Phones join a game in their browser; the game itself is on a TV or desktop.
                TvSides.Side.GAMES -> Unit
            }
        }
        SleekToast(s) { repo.dismissToast() }
        QualityBanner(s)
        if (showProtected) {
            ProtectedAlert(repo, off) {
                protDismissed = true
                LaunchFlags.protectedDismissed = true
            }
        }
        ScreensaverHost(repo, s)
        ApproveTv(repo)
        if (s.appLocked) LockedOverlay(repo, s)
        if (s.setupIncomplete) SuperProtectedGate(api, s)
    }
}

/** The first screen after opening the app: two big choices, stacked when the screen is narrow. */
@Composable
private fun StartScreen(s: HomeState, driveEnabled: Boolean?, pick: (TvSides.Side) -> Unit) {
    val sk = LocalSleek.current
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth >= 600.dp
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).safeDrawingPadding().padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
        ) {
            SleekLogo(72, s.serverAddress)
            Text(
                s.houseName, fontSize = 28.sp, lineHeight = 34.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.6).sp, color = sk.title,
                textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 16.dp, bottom = 28.dp),
            )
            val home = @Composable { m: Modifier -> Choice(Lucide.House, "Home Control", "Rooms, favourites, routines and the rest of the house", true, m) { pick(TvSides.Side.HOME) } }
            val drive = @Composable { m: Modifier -> Choice(Lucide.HardDrive, "Drive", TvSides.driveNote(driveEnabled, phone = true), driveEnabled == true, m) { pick(TvSides.Side.DRIVE) } }
            if (wide) Row(Modifier.widthIn(max = 720.dp).height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                home(Modifier.weight(1f).fillMaxHeight())
                drive(Modifier.weight(1f).fillMaxHeight())
            }
            else Column(Modifier.widthIn(max = 420.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                home(Modifier.fillMaxWidth())
                drive(Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun Choice(icon: ImageVector, title: String, note: String, enabled: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val sk = LocalSleek.current
    Column(
        modifier.heightIn(min = 168.dp).pressable(enabled = enabled, onClick = onClick).semantics(mergeDescendants = true) { role = Role.Button }
            .glass(sk).then(if (enabled) Modifier else Modifier.alpha(0.5f)).padding(24.dp),
    ) {
        SIcon(icon, 40.dp, if (enabled) (if (sk.dark) Color.White else Tw.brand500) else sk.muted)
        Spacer(Modifier.height(20.dp))
        Text(title, fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.sp, color = sk.title)
        Text(note, fontSize = 15.sp, lineHeight = 21.sp, letterSpacing = 0.sp, color = sk.muted, modifier = Modifier.padding(top = 4.dp))
    }
}
