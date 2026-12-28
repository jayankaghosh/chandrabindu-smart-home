package com.chandrabindu.home.ui.sleek

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HouseTv
import kotlinx.coroutines.launch
import org.json.JSONObject

/** The house's TVs, each opening its remote (TvCards.tsx). With [roomId], only that room's, and nothing when it has none. */
@Composable
fun SleekTvs(repo: HomeRepository, roomId: String? = null) {
    val sk = LocalSleek.current
    var tvs by remember { mutableStateOf<List<HouseTv>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf<HouseTv?>(null) }
    LaunchedEffect(Unit) {
        repo.call("/api/tvs", "GET").onSuccess { tvs = HouseTv.list(it) }.onFailure { failed = true }
    }
    val shown = tvs.orEmpty().filter { roomId == null || it.roomId == roomId }
    if (shown.isEmpty()) {
        if (roomId != null) return
        Box(Modifier.fillMaxWidth().padding(vertical = 40.dp), contentAlignment = Alignment.Center) {
            if (tvs == null && !failed) Spinner(24.dp, sk.muted)
            else Text(
                if (failed) "The TVs couldn't be loaded. Try again in a moment." else "No TVs yet. Sign in to the Chandrabindu app on a TV and it shows up here.",
                color = sk.muted, textAlign = TextAlign.Center,
            )
        }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (roomId != null) Text("TV", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = sk.faint, modifier = Modifier.padding(horizontal = 4.dp))
        for (tv in shown) {
            Row(
                Modifier.fillMaxWidth().pressable { open = tv }.tileOff(sk).padding(16.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Box(
                    Modifier.size(48.dp).clip(Rounded2xl).background(Brush.linearGradient(if (sk.dark) listOf(Color.White, Color.White) else listOf(Tw.violet500, Tw.indigo600))),
                    contentAlignment = Alignment.Center,
                ) { SIcon(Lucide.Tv, 22.dp, if (sk.dark) Tw.slate900 else Color.White) }
                Column(Modifier.weight(1f)) {
                    Text(tv.name, color = sk.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(if (tv.roomId == null) "No room picked in its settings" else tv.model.ifEmpty { "Open the remote" }, color = sk.muted, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                SIcon(Lucide.ChevronRight, 20.dp, sk.faint)
            }
        }
    }
    open?.let { TvRemote(repo, it) { open = null } }
}

/** One TV's remote (TvRemote.tsx). */
@Composable
private fun TvRemote(repo: HomeRepository, tv: HouseTv, onClose: () -> Unit) {
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    var error by remember { mutableStateOf<String?>(null) }
    fun press(key: String) {
        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        scope.launch {
            repo.call("/api/tvs/${tv.id}/key", body = JSONObject().put("key", key))
                .onSuccess { error = null }
                .onFailure { error = it.message ?: "That didn't work. Try again." }
        }
    }

    @Composable
    fun Key(key: String, label: String, icon: ImageVector, modifier: Modifier, tint: Color = sk.title, round: Boolean = false) = Box(
        modifier.pressable(pressedScale = 0.9f) { press(key) }.tileOff(sk, if (round) CircleShape else Rounded2xl),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(24.dp)) }

    @Composable
    fun Keys(content: @Composable RowScope.() -> Unit) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), content = content)

    ModalCard(onDismiss = onClose, maxWidth = 340) {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                Key("power", "Power", Lucide.Power, Modifier.size(48.dp), Tw.rose500, round = true)
                Column(Modifier.weight(1f).padding(horizontal = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(tv.name, color = sk.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (tv.model.isNotEmpty() && tv.model != tv.name) Text(tv.model, color = sk.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconBtn(Lucide.X, "Close", big = true, onClick = onClose)
            }
            val pad = Modifier.size(72.dp)
            Key("up", "Up", Lucide.ChevronUp, pad)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Key("left", "Left", Lucide.ChevronLeft, pad)
                Box(
                    pad.pressable(pressedScale = 0.9f) { press("ok") }.clip(CircleShape)
                        .background(Brush.linearGradient(if (sk.dark) listOf(Color.White, Color.White) else listOf(Tw.brand500, Tw.brand400))),
                    contentAlignment = Alignment.Center,
                ) { Text("OK", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = if (sk.dark) Tw.slate900 else Color.White) }
                Key("right", "Right", Lucide.ChevronRight, pad)
            }
            Key("down", "Down", Lucide.ChevronDown, pad)
            Spacer(Modifier.height(8.dp))
            val wide = Modifier.height(56.dp)
            Keys {
                Key("back", "Back", Lucide.ArrowLeft, wide.weight(1f))
                Key("home", "Home", Lucide.House, wide.weight(1f))
            }
            Keys {
                Key("rewind", "Rewind", Lucide.Rewind, wide.weight(1f))
                Key("playPause", "Play or pause", Lucide.Play, wide.weight(1f))
                Key("forward", "Fast forward", Lucide.FastForward, wide.weight(1f))
            }
            Keys {
                Key("volumeDown", "Volume down", Lucide.Minus, wide.weight(1f))
                Key("mute", "Mute or unmute", Lucide.VolumeX, wide.weight(1f))
                Key("volumeUp", "Volume up", Lucide.Plus, wide.weight(1f))
            }
            error?.let {
                Text(it, color = if (sk.dark) Tw.rose400 else Tw.rose600, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite })
            }
        }
    }
}
