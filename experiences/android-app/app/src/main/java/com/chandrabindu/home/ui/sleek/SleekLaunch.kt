package com.chandrabindu.home.ui.sleek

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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.Phase
import com.chandrabindu.home.data.Prefs
import kotlinx.coroutines.launch

/**
 * The hub address screen: on first launch, when asked for, and (over the app) when the
 * hub stops answering. Every address used is listed below the field; tap to connect,
 * swipe to forget.
 */
@Composable
fun SleekServerScreen(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var address by rememberSaveable { mutableStateOf(s.history.firstOrNull() ?: Prefs.DEFAULT_SERVER) }
    var busy by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val lost = s.phase == Phase.UNREACHABLE || s.phase == Phase.NOT_HUB
    // Back works like Cancel when the screen was opened on purpose from a signed-in house.
    androidx.activity.compose.BackHandler(enabled = s.phase == Phase.SERVER && (s.session != null || s.people.isNotEmpty())) { repo.cancelServerScreen() }

    fun connect(a: String) {
        if (a.isBlank() || busy != null) return
        busy = a
        error = null
        scope.launch {
            error = repo.connect(a)
            busy = null
        }
    }

    AuthScaffold {
        Column(Modifier.widthIn(max = 448.dp).fillMaxWidth().glass(sk).padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (lost) {
                Box(Modifier.size(64.dp).clip(CircleShape).background(Tw.amber500.copy(alpha = 0.15f)), contentAlignment = Alignment.Center) {
                    SIcon(if (s.phase == Phase.NOT_HUB) Lucide.Info else Lucide.WifiOff, 28.dp, Tw.amber500)
                }
                Spacer(Modifier.height(16.dp))
                Text(
                    if (s.phase == Phase.NOT_HUB) "Something else answered at ${hostOf(s.serverAddress)}. Has your hub moved, or do you have another address?"
                    else "Can't reach your home at ${hostOf(s.serverAddress)}. Has it moved, or do you have another address?",
                    fontSize = 17.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold, color = sk.title, textAlign = TextAlign.Center,
                )
                Text(
                    "We keep trying by ourselves, and come back the moment it answers.",
                    fontSize = 13.sp, color = sk.muted, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 6.dp, bottom = 20.dp),
                )
            } else {
                SleekLogo(64, s.serverAddress)
                Spacer(Modifier.height(16.dp))
                Text("Your home hub", fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = sk.title, letterSpacing = (-0.4).sp)
                Text(
                    "Its address on your home Wi-Fi: an IP, a name, or a full https:// link.",
                    fontSize = 14.sp, color = sk.muted, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp, bottom = 20.dp),
                )
            }
            GlassField(
                address, { address = it; error = null }, Prefs.DEFAULT_SERVER, Modifier.fillMaxWidth(),
                keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go, onDone = { connect(address) },
            )
            error?.let { Text(it, color = Tw.red500, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) }
            Spacer(Modifier.height(14.dp))
            BtnPrimary(Modifier.fillMaxWidth().tvInitialFocus(), enabled = address.isNotBlank() && busy == null, padding = PaddingValues(vertical = 14.dp), onClick = { connect(address) }) {
                if (busy == address) Spinner(18.dp, LocalContentColor.current)
                BtnText("Connect", 16)
            }
            if (s.phase == Phase.SERVER && (s.session != null || s.people.isNotEmpty())) {
                Spacer(Modifier.height(8.dp))
                BtnGhost(Modifier.fillMaxWidth(), onClick = { repo.cancelServerScreen() }) { BtnText("Cancel", 16) }
            }

            if (s.history.isNotEmpty()) {
                Text(
                    "ADDRESSES YOU'VE USED", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = sk.faint,
                    modifier = Modifier.fillMaxWidth().padding(top = 24.dp, bottom = 8.dp),
                )
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (a in s.history) key(a) { HistoryRow(a, busy == a, onTap = { address = a; connect(a) }, onForget = { repo.forgetServer(a) }) }
                }
                if (!isTv()) Text("Swipe an address away to forget it.", fontSize = 12.sp, color = sk.faint, modifier = Modifier.padding(top = 8.dp))
            }
        }
    }
}

@Composable
private fun HistoryRow(address: String, busy: Boolean, onTap: () -> Unit, onForget: () -> Unit) {
    val sk = LocalSleek.current
    val state = rememberSwipeToDismissBoxState()
    LaunchedEffect(state.currentValue) { if (state.currentValue != SwipeToDismissBoxValue.Settled) onForget() }
    SwipeToDismissBox(
        state = state,
        enableDismissFromStartToEnd = false,
        backgroundContent = {
            // The row is translucent glass, so draw "Forget" only while it is being swiped.
            if (state.dismissDirection != SwipeToDismissBoxValue.Settled) {
                Box(Modifier.fillMaxSize().clip(RoundedXl).background(Tw.red500.copy(alpha = 0.85f)).padding(horizontal = 16.dp), contentAlignment = Alignment.CenterEnd) {
                    Text("Forget", color = androidx.compose.ui.graphics.Color.White, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                }
            }
        },
    ) {
        Row(
            Modifier.fillMaxWidth().height(52.dp).glass(sk, RoundedXl).pressable(onClick = onTap).padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SIcon(Lucide.House, 16.dp, sk.muted)
            Spacer(Modifier.width(10.dp))
            Text(hostOf(address), fontFamily = FontFamily.Monospace, fontSize = 14.sp, color = sk.title, modifier = Modifier.weight(1f))
            if (busy) Spinner(16.dp, sk.muted) else SIcon(Lucide.ChevronRight, 16.dp, sk.faint)
        }
    }
}

internal val tuyaRegions = listOf(
    "India" to "https://openapi.tuyain.com", "Central Europe" to "https://openapi.tuyaeu.com",
    "Western America" to "https://openapi.tuyaus.com", "China" to "https://openapi.tuyacn.com",
)

/** First-run setup of a hub that isn't onboarded yet (OnboardingWizard.tsx). */
@Composable
fun SleekOnboarding(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var step by rememberSaveable { mutableStateOf(if (s.session != null) 2 else 1) }
    var house by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var accessId by rememberSaveable { mutableStateOf("") }
    var secret by remember { mutableStateOf("") }
    var region by rememberSaveable { mutableStateOf(tuyaRegions[0].second) }
    var aiKey by remember { mutableStateOf("") }
    var regionOpen by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    AuthScaffold {
        Column(Modifier.widthIn(max = 448.dp).fillMaxWidth().glass(sk).padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            SleekLogo(56, s.serverAddress)
            Spacer(Modifier.height(14.dp))
            Text(if (step == 1) "Set up your home" else "Bring in your devices", fontSize = 22.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            Text(
                if (step == 1) "This hub is new. Name your home and choose the admin password."
                else "Sign in to the Tuya cloud once to find your devices, rooms and keys. After that everything runs on your Wi-Fi.",
                fontSize = 14.sp, lineHeight = 20.sp, color = sk.muted, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp, bottom = 20.dp),
            )
            if (step == 1) {
                GlassField(house, { house = it }, "Home name (e.g. Chandrabindu)", Modifier.fillMaxWidth(), imeAction = ImeAction.Next)
                Spacer(Modifier.height(10.dp))
                GlassField(password, { password = it }, "Admin password", Modifier.fillMaxWidth(), password = true, imeAction = ImeAction.Next)
                Spacer(Modifier.height(10.dp))
                GlassField(confirm, { confirm = it }, "Confirm password", Modifier.fillMaxWidth(), password = true)
            } else {
                GlassField(accessId, { accessId = it }, "Access ID / Client ID", Modifier.fillMaxWidth(), keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Next)
                Spacer(Modifier.height(10.dp))
                GlassField(secret, { secret = it }, "Access Secret / Client Secret", Modifier.fillMaxWidth(), password = true)
                Spacer(Modifier.height(10.dp))
                Box(Modifier.fillMaxWidth()) {
                    Row(Modifier.fillMaxWidth().glass(sk, RoundedXl).pressable { regionOpen = true }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("Region: " + tuyaRegions.first { it.second == region }.first, fontSize = 14.sp, color = sk.title, modifier = Modifier.weight(1f))
                        SIcon(Lucide.ChevronRight, 16.dp, sk.faint)
                    }
                    DropdownMenu(expanded = regionOpen, onDismissRequest = { regionOpen = false }) {
                        for ((name, url) in tuyaRegions) DropdownMenuItem(text = { Text(name) }, onClick = { region = url; regionOpen = false })
                    }
                }
                Spacer(Modifier.height(10.dp))
                GlassField(aiKey, { aiKey = it }, "OpenRouter API key, optional, for Insights", Modifier.fillMaxWidth(), password = true)
            }
            error?.let { Text(it, color = Tw.red500, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) }
            Spacer(Modifier.height(16.dp))
            BtnPrimary(
                Modifier.fillMaxWidth(), padding = PaddingValues(vertical = 14.dp),
                enabled = !busy && if (step == 1) password.isNotEmpty() && confirm.isNotEmpty() else accessId.isNotBlank() && secret.isNotBlank(),
                onClick = {
                    busy = true
                    error = null
                    scope.launch {
                        if (step == 1) {
                            error = repo.onboard(password, confirm, house)
                            if (error == null) step = 2
                        } else {
                            error = repo.onboardSync(accessId, secret, region, aiKey)
                        }
                        busy = false
                    }
                },
            ) {
                if (busy) Spinner(18.dp, LocalContentColor.current)
                BtnText(if (step == 1) "Continue" else if (busy) "Syncing…" else "Sync devices", 16)
            }
            if (step == 2) {
                Spacer(Modifier.height(8.dp))
                BtnGhost(Modifier.fillMaxWidth(), enabled = !busy, onClick = { repo.finishOnboarding() }) { BtnText("Skip, add devices later in Settings", 14) }
            }
        }
    }
}
