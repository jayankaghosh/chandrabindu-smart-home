package com.chandrabindu.home.ui.tv

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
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
import com.chandrabindu.home.ui.sleek.SleekLogo
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.glass
import com.chandrabindu.home.ui.sleek.hostOf
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import kotlin.math.floor
import kotlinx.coroutines.launch

/** Sign-in on a TV: a QR a signed-in phone scans, or a pairing code. The only ways in. */
@Composable
fun TvSignIn(repo: HomeRepository, s: HomeState) {
    val others = s.people.isNotEmpty()
    BackHandler(enabled = others) { repo.cancelAddUser() }
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var code by rememberSaveable { mutableStateOf("") }
    var qr by remember { mutableStateOf<List<String>?>(null) }
    // The field opens the number pad, which would cover the QR: it shows once asked for, or when there is no QR.
    var typing by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(s.serverAddress) { repo.linkByQr { qr = it; if (it == null) typing = true } }
    val keyboard = LocalSoftwareKeyboardController.current
    fun submit() {
        if (!Pairing.ready(code) || s.signingIn) return
        keyboard?.hide()
        scope.launch { repo.signInWithCode(code) }
    }

    Box(Modifier.fillMaxSize().padding(horizontal = 48.dp, vertical = 27.dp), contentAlignment = Alignment.Center) {
        Row(Modifier.widthIn(max = 900.dp).fillMaxWidth().glass(sk).padding(40.dp), horizontalArrangement = Arrangement.spacedBy(48.dp)) {
            Column(Modifier.weight(1f)) {
                val rows = qr
                if (rows == null) {
                    SleekLogo(64, s.serverAddress)
                    Spacer(Modifier.height(20.dp))
                }
                Text(if (rows == null) "Sign in with a code" else "Scan to sign in", fontSize = 30.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
                Spacer(Modifier.height(16.dp))
                if (rows != null) {
                    Qr(rows, 240.dp)
                    Spacer(Modifier.height(16.dp))
                    Text("Point your phone's camera at it, then approve this TV on the phone.", fontSize = 18.sp, lineHeight = 26.sp, color = sk.muted)
                } else for ((i, step) in listOf(
                    "On your phone or the web app, open Settings, then Link a device.",
                    "Choose Generate pairing code.",
                    "Enter the 6 digits here. The code works once, for 5 minutes.",
                ).withIndex()) {
                    Text("${i + 1}.  $step", fontSize = 18.sp, lineHeight = 26.sp, color = sk.muted, modifier = Modifier.padding(bottom = 8.dp))
                }
            }
            Column(Modifier.width(320.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                if (qr == null) Spacer(Modifier.height(40.dp))
                else Text("Or enter a code from Settings, Link a device, on your phone or the web app.", fontSize = 18.sp, lineHeight = 26.sp, color = sk.muted, modifier = Modifier.padding(bottom = 16.dp))
                if (typing) GlassField(
                    code, { code = Pairing.clean(it) }, "6-digit code", Modifier.fillMaxWidth().tvInitialFocus(), big = true,
                    keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Go, onDone = ::submit,
                )
                s.loginError?.let { Text(it, color = Tw.red500, fontSize = 16.sp, lineHeight = 22.sp, modifier = Modifier.fillMaxWidth().padding(top = 10.dp)) }
                Spacer(Modifier.height(16.dp))
                if (typing) BtnPrimary(Modifier.fillMaxWidth(), enabled = Pairing.ready(code) && !s.signingIn, padding = PaddingValues(vertical = 14.dp), onClick = ::submit) {
                    if (s.signingIn) Spinner(18.dp, LocalContentColor.current)
                    BtnText("Sign in", 18)
                } else BtnPrimary(Modifier.fillMaxWidth().tvInitialFocus(), padding = PaddingValues(vertical = 14.dp), onClick = { typing = true }) { BtnText("Enter a code", 18) }
                Spacer(Modifier.height(10.dp))
                if (others) {
                    BtnGhost(Modifier.fillMaxWidth(), onClick = { repo.cancelAddUser() }) { BtnText("Back", 16) }
                    Spacer(Modifier.height(10.dp))
                }
                BtnGhost(Modifier.fillMaxWidth(), onClick = { repo.showServerScreen() }) { BtnText("Change hub (${hostOf(s.serverAddress)})", 15) }
            }
        }
    }
}

/** A QR from its [rows] of 0s and 1s, black on white in either theme, with the four squares of white around it that readers expect. */
@Composable
private fun Qr(rows: List<String>, size: Dp) {
    Canvas(Modifier.size(size).clip(RoundedCornerShape(16.dp)).background(Color.White).semantics { contentDescription = "QR code to sign in with a phone" }) {
        // Whole pixels, so no hairlines show between the squares.
        val u = floor(this.size.width / (rows.size + 8))
        val edge = floor((this.size.width - u * rows.size) / 2)
        rows.forEachIndexed { y, row -> row.forEachIndexed { x, c -> if (c == '1') drawRect(Color.Black, Offset(edge + x * u, edge + y * u), Size(u, u)) } }
    }
}
