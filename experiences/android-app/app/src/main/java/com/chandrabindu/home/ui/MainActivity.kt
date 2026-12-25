package com.chandrabindu.home.ui

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.chandrabindu.home.App
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.LaunchAction
import com.chandrabindu.home.data.Phase
import com.chandrabindu.home.data.SleekApi
import com.chandrabindu.home.data.Tv
import com.chandrabindu.home.ui.tv.TvApp
import com.chandrabindu.home.ui.tv.TvSignIn
import androidx.compose.runtime.remember
import com.chandrabindu.home.ui.sleek.DarkSleek
import com.chandrabindu.home.ui.sleek.IconBtn
import com.chandrabindu.home.ui.sleek.LightSleek
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SleekApp
import com.chandrabindu.home.ui.sleek.SleekBackdrop
import com.chandrabindu.home.ui.sleek.SleekChecking
import com.chandrabindu.home.ui.sleek.SleekLogin
import com.chandrabindu.home.ui.sleek.SleekBackupCodesScreen
import com.chandrabindu.home.ui.sleek.SleekTwoFactorScreen
import com.chandrabindu.home.ui.sleek.SleekSettings
import com.chandrabindu.home.ui.sleek.SleekOnboarding
import com.chandrabindu.home.ui.sleek.SleekServerScreen
import com.chandrabindu.home.ui.sleek.ThemeStore
import com.chandrabindu.home.ui.tv.TvNotSetUp
import com.chandrabindu.home.ui.tv.TvProfile
import com.chandrabindu.home.ui.tv.TvWho

class MainActivity : ComponentActivity() {
    private val repo get() = App.repo

    // Any touch resets the screensaver's idle timer.
    override fun onUserInteraction() {
        super.onUserInteraction()
        com.chandrabindu.home.ui.sleek.Idle.touched()
    }

    // On a TV the key that wakes the screensaver stops there, so it doesn't also press a tile.
    override fun dispatchKeyEvent(event: android.view.KeyEvent): Boolean {
        if (com.chandrabindu.home.ui.sleek.Idle.showing) {
            onUserInteraction()
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        // The system splash stays up while the saved hub is checked (at most a few seconds),
        // so a known house opens straight onto its home screen.
        val started = System.currentTimeMillis()
        installSplashScreen().setKeepOnScreenCondition {
            val s = repo.current
            s.phase == Phase.CHECKING && s.rooms.isEmpty() && System.currentTimeMillis() - started < 3_000
        }
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // Let the backdrop run under the 3-button navigation bar, like the status bar.
        if (android.os.Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        val theme = ThemeStore(this)
        val api = SleekApi(repo)
        setContent { AppRoot(repo, api, theme) }
        if (savedInstanceState == null) {
            repo.appShown(opened = true)
            takeLaunchAction(intent)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        takeLaunchAction(intent)
    }

    /** A launcher shortcut: the signed-in shell does it once the house is up. */
    private fun takeLaunchAction(intent: Intent?) {
        // Reopened from Recents, the old shortcut intent comes back: don't run it twice.
        if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        LaunchAction.parse(intent?.action, intent?.getStringExtra(LaunchAction.EXTRA_ROUTINE))?.let { repo.launch.value = it }
    }

    override fun onStart() {
        super.onStart()
        repo.appShown(opened = false)
        repo.acquire(TAG)
        repo.share.onForeground()
        (application as com.chandrabindu.home.App).syncPowerWatch()
    }

    override fun onStop() {
        repo.appHidden()
        repo.release(TAG)
        super.onStop()
    }

    private companion object {
        const val TAG = "app"
    }
}

@Composable
fun AppRoot(repo: HomeRepository, api: SleekApi, theme: ThemeStore) {
    val s by repo.state.collectAsStateWithLifecycle()
    val dark = theme.isDark(isSystemInDarkTheme())
    val sk = if (dark) DarkSleek else LightSleek
    val context = LocalContext.current
    val view = LocalView.current
    val toggleTheme = { theme.set(if (dark) "light" else "dark") }
    val tv = remember { Tv.isTv(context) }

    // Status/navigation bar icons follow the app theme (which may differ from the system's).
    SideEffect {
        val window = (view.context as? android.app.Activity)?.window ?: return@SideEffect
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }

    ChandrabinduTheme(dark) {
        CompositionLocalProvider(LocalSleek provides sk, LocalContentColor provides sk.text) {
            Box(Modifier.fillMaxSize()) {
                // Re-fetch the hub's artwork once it's reachable (it may have changed).
                SleekBackdrop(s.serverAddress, dark, context, refreshKey = if (s.phase == Phase.READY) s.serverAddress else null)
                // One shell while signed in, even when the hub drops: the address screen goes
                // over the app, which comes back exactly as it was (open sheets included).
                val houseBehind = s.session != null && s.rooms.isNotEmpty() &&
                    s.phase in setOf(Phase.READY, Phase.CHECKING, Phase.UNREACHABLE, Phase.NOT_HUB, Phase.SERVER)
                when {
                    // Shown once after an authenticator is set up, before the house.
                    s.backupCodes != null -> SleekBackupCodesScreen(s.backupCodes!!) { repo.backupCodesSaved() }
                    houseBehind -> {
                        val covered = s.isAway || s.phase == Phase.SERVER
                        Box(if (covered) Modifier.fillMaxSize().blur(8.dp) else Modifier.fillMaxSize()) {
                            if (tv) TvApp(repo, api, s, theme) else SleekApp(repo, api, s, theme, toggleTheme)
                        }
                        if (covered) {
                            Box(Modifier.fillMaxSize().background(if (sk.dark) Color(0xFF0B0D12).copy(alpha = 0.9f) else Color(0xFFEEF1F6).copy(alpha = 0.9f)).pointerInput(Unit) { detectTapGestures { } }) {
                                SleekServerScreen(repo, s)
                            }
                        }
                    }
                    s.phase == Phase.SERVER || s.isAway -> SleekServerScreen(repo, s)
                    s.phase == Phase.ONBOARDING && tv -> TvNotSetUp(repo, s)
                    s.phase == Phase.ONBOARDING -> SleekOnboarding(repo, s)
                    s.phase == Phase.WHO -> TvWho(repo, s)
                    s.phase == Phase.PROFILE -> TvProfile(repo, s)
                    s.phase == Phase.NEEDS_LOGIN && s.twoFactor != null -> SleekTwoFactorScreen(repo, s, s.twoFactor!!)
                    s.phase == Phase.NEEDS_LOGIN && tv -> TvSignIn(repo, s)
                    s.phase == Phase.NEEDS_LOGIN -> SleekLogin(repo, s) { repo.showServerScreen() }
                    else -> SleekChecking(s)
                }
            }
        }
    }
}
