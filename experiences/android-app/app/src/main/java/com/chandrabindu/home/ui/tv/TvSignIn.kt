package com.chandrabindu.home.ui.tv

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.Pairing
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.GlassField
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.SleekLogin
import com.chandrabindu.home.ui.sleek.SleekLogo
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.glass
import com.chandrabindu.home.ui.sleek.hostOf
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import kotlinx.coroutines.launch

/** Sign-in on a TV: a pairing code from a signed-in phone first, username and password as the fallback. */
@Composable
fun TvSignIn(repo: HomeRepository, s: HomeState) {
    var withPassword by rememberSaveable { mutableStateOf(false) }
    if (withPassword) {
        BackHandler { withPassword = false }
        SleekLogin(repo, s) { repo.showServerScreen() }
        return
    }
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var code by rememberSaveable { mutableStateOf("") }
    val keyboard = LocalSoftwareKeyboardController.current
    fun submit() {
        if (!Pairing.ready(code) || s.signingIn) return
        keyboard?.hide()
        scope.launch { repo.signInWithCode(code) }
    }

    Box(Modifier.fillMaxSize().padding(horizontal = 48.dp, vertical = 27.dp), contentAlignment = Alignment.Center) {
        Row(Modifier.widthIn(max = 900.dp).fillMaxWidth().glass(sk).padding(40.dp), horizontalArrangement = Arrangement.spacedBy(48.dp)) {
            Column(Modifier.weight(1f)) {
                SleekLogo(64, s.serverAddress)
                Spacer(Modifier.height(20.dp))
                Text("Sign in with a code", fontSize = 30.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
                Spacer(Modifier.height(16.dp))
                for ((i, step) in listOf(
                    "On your phone or the web app, open Settings, then Link a device.",
                    "Choose Generate pairing code.",
                    "Enter the 6 digits here. The code works once, for 5 minutes.",
                ).withIndex()) {
                    Text("${i + 1}.  $step", fontSize = 18.sp, lineHeight = 26.sp, color = sk.muted, modifier = Modifier.padding(bottom = 8.dp))
                }
            }
            Column(Modifier.width(320.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Spacer(Modifier.height(40.dp))
                GlassField(
                    code, { code = Pairing.clean(it) }, "6-digit code", Modifier.fillMaxWidth().tvInitialFocus(), big = true,
                    keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Go, onDone = ::submit,
                )
                s.loginError?.let { Text(it, color = Tw.red500, fontSize = 16.sp, lineHeight = 22.sp, modifier = Modifier.fillMaxWidth().padding(top = 10.dp)) }
                Spacer(Modifier.height(16.dp))
                BtnPrimary(Modifier.fillMaxWidth(), enabled = Pairing.ready(code) && !s.signingIn, padding = PaddingValues(vertical = 14.dp), onClick = ::submit) {
                    if (s.signingIn) Spinner(18.dp, LocalContentColor.current)
                    BtnText("Sign in", 18)
                }
                Spacer(Modifier.height(10.dp))
                BtnGhost(Modifier.fillMaxWidth(), onClick = { withPassword = true }) { BtnText("Use username and password", 16) }
                Spacer(Modifier.height(10.dp))
                BtnGhost(Modifier.fillMaxWidth(), onClick = { repo.showServerScreen() }) { BtnText("Change hub (${hostOf(s.serverAddress)})", 15) }
            }
        }
    }
}
