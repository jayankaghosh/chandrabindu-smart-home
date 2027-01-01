package com.chandrabindu.home.ui.tv

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.LifecycleStartEffect
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.Idle
import com.chandrabindu.home.ui.tv.games.GamesOpen
import com.chandrabindu.home.ui.tv.games.GamesSession
import com.chandrabindu.home.ui.tv.games.GamesSession.Phase
import kotlinx.coroutines.delay

private val Backdrop = Color(0xFF062F32)

/** Game Nights: the hub lays every page out and this draws it, so a game added on the hub is here without a new app. */
@Composable
internal fun TvGames(s: HomeState, onExit: () -> Unit) {
    val token = s.session?.token ?: return
    var turn by remember { mutableIntStateOf(0) }
    val leave by rememberUpdatedState(onExit)
    DisposableEffect(Unit) {
        GamesOpen.now = true
        onDispose { GamesOpen.now = false }
    }
    // Everyone looks at the TV and plays on their phones: no key comes for minutes.
    LaunchedEffect(Unit) { while (true) { Idle.touched(); delay(5_000) } }

    key(turn, s.serverAddress, token) {
        val context = LocalContext.current
        val games = remember { GamesSession(context, s.serverAddress, token) { leave() } }
        DisposableEffect(Unit) { onDispose { games.close() } }
        LifecycleStartEffect(Unit) {
            games.inFront(true)
            onStopOrDispose { games.inFront(false) }
        }
        BackHandler { games.back() }

        Box(Modifier.fillMaxSize().background(Backdrop), contentAlignment = Alignment.Center) {
            when (games.phase) {
                Phase.LOADING -> CircularProgressIndicator(color = Color.White)
                Phase.OPEN -> {
                    AndroidView(factory = { games.view }, modifier = Modifier.fillMaxSize())
                    LaunchedEffect(Unit) { withFrameNanos { }; games.view.requestFocus() }
                    if (games.lost) {
                        Text(
                            "Reconnecting", fontSize = 13.sp, color = Color.White,
                            modifier = Modifier.align(Alignment.BottomCenter).padding(horizontal = SafeX, vertical = SafeY).background(Color.Black.copy(alpha = 0.7f), CircleShape).padding(horizontal = 14.dp, vertical = 6.dp),
                        )
                    }
                }
                else -> {
                    val again = remember { FocusRequester() }
                    val focus = LocalFocusManager.current
                    // The page had the focus until now, and Compose still thinks it is there.
                    LaunchedEffect(Unit) { withFrameNanos { }; focus.clearFocus(true); withFrameNanos { }; runCatching { again.requestFocus() } }
                    Column(Modifier.padding(horizontal = SafeX, vertical = SafeY), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(24.dp)) {
                        val why = when (games.phase) {
                            Phase.OLD_HUB -> "Update the hub to play Game Nights here."
                            Phase.AWAY -> "Game Nights only works on your home Wi-Fi."
                            Phase.FULL -> "Game Nights is open on too many TVs."
                            else -> "Game Nights didn't open. Is the hub on?"
                        }
                        Text(why, fontSize = 22.sp, color = Color.White)
                        BtnPrimary(Modifier.focusRequester(again), onClick = { turn++ }) { BtnText("Try again") }
                    }
                }
            }
        }
    }
}
