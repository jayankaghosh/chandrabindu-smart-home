package com.chandrabindu.home.ui.sleek

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.GenericShape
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HouseTv
import com.chandrabindu.home.data.SetChoice
import kotlinx.coroutines.launch
import org.json.JSONObject

/** The house's TVs, each opening its remote (TvCards.tsx). With [roomId], only that room's, and nothing when it has none. */
@Composable
fun SleekTvs(repo: HomeRepository, roomId: String? = null) {
    val sk = LocalSleek.current
    var tvs by remember { mutableStateOf<List<HouseTv>?>(null) }
    var failed by remember { mutableStateOf(false) }
    var open by remember { mutableStateOf<HouseTv?>(null) }
    var canSetUp by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        repo.call("/api/tvs", "GET").onSuccess { tvs = HouseTv.list(it); canSetUp = it.optBoolean("canSetUp") }.onFailure { failed = true }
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
    open?.let { TvRemote(repo, it, canSetUp, onChange = { tv -> open = tv; tvs = tvs?.map { t -> if (t.id == tv.id) tv else t } }) { open = null } }
}

/** The triangle from the middle to one side; taps outside it go to the quarter they are in. */
private fun quarter(side: Alignment) = GenericShape { size, _ ->
    val (w, h) = size.width to size.height
    val corners = when (side) {
        Alignment.TopCenter -> listOf(0f to 0f, w to 0f)
        Alignment.CenterEnd -> listOf(w to 0f, w to h)
        Alignment.BottomCenter -> listOf(w to h, 0f to h)
        else -> listOf(0f to h, 0f to 0f)
    }
    moveTo(w / 2, h / 2)
    corners.forEach { (x, y) -> lineTo(x, y) }
    close()
}

/** Which TV set a stick is plugged into: what the hub finds on the network, each already checked (TvSetPicker.tsx). */
@Composable
private fun TvSetPicker(repo: HomeRepository, tv: HouseTv, onDone: (HouseTv?) -> Unit) {
    val sk = LocalSleek.current
    val scope = rememberCoroutineScope()
    var choices by remember { mutableStateOf<List<SetChoice>?>(null) }
    var saving by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var round by remember { mutableStateOf(0) }
    val path = "/api/tvs/${tv.id}/set"
    LaunchedEffect(round) {
        choices = null
        error = null
        repo.call(path, "GET").onSuccess { choices = SetChoice.list(it) }.onFailure { error = "The TVs couldn't be checked. Try again." }
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("First, which TV is it plugged into?", color = sk.title, fontWeight = FontWeight.SemiBold)
        Text("Each TV is checked to see if it can be controlled from here. It has to be on, and on the same Wi-Fi as the hub.", color = sk.muted, fontSize = 14.sp, modifier = Modifier.padding(bottom = 8.dp))
        if (choices == null && error == null) Row(
            Modifier.fillMaxWidth().padding(vertical = 28.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        ) {
            Spinner(18.dp, sk.muted)
            Text("Checking the TVs on your Wi-Fi…", color = sk.muted, fontSize = 14.sp)
        }
        for (c in choices.orEmpty()) Row(
            Modifier.fillMaxWidth().pressable(saving == null) {
                saving = c.id
                error = null
                scope.launch {
                    repo.call(path, "PUT", JSONObject().put("choice", c.id))
                        .onSuccess { onDone(it.optJSONObject("tv")?.let(HouseTv::from)) }
                        .onFailure { error = it.message ?: "That didn't work. Try again."; saving = null }
                }
            }.tileOff(sk, Rounded2xl).padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(c.name, color = sk.title, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(c.detail, color = if (!c.works) sk.muted else if (sk.dark) Tw.emerald400 else Color(0xFF047857), fontSize = 12.sp)
            }
            if (saving == c.id) Spinner(18.dp, sk.muted)
        }
        error?.let { Text(it, color = if (sk.dark) Tw.rose400 else Tw.rose600, fontSize = 14.sp, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BtnGhost(Modifier.weight(1f), onClick = { onDone(null) }) { BtnText("Back") }
            BtnGhost(Modifier.weight(1f), enabled = saving == null && (choices != null || error != null), onClick = { round++ }) { BtnText("Check again") }
        }
    }
}

/** One TV's remote, once its set passed the check (TvRemote.tsx). */
@Composable
private fun TvRemote(repo: HomeRepository, tv: HouseTv, canSetUp: Boolean, onChange: (HouseTv) -> Unit, onClose: () -> Unit) {
    var choosing by remember { mutableStateOf(canSetUp && tv.check == "unchecked") }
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

    /** A quarter of the ring round OK. The quarters' boxes overlap, so to TalkBack the arrow on top is the button. */
    @Composable
    fun Quarter(key: String, at: Alignment) {
        val source = remember { MutableInteractionSource() }
        val pressed by source.collectIsPressedAsState()
        val focused by source.collectIsFocusedAsState()
        val lit = when {
            pressed -> sk.title.copy(alpha = 0.18f)
            focused -> Tw.brand400.copy(alpha = 0.4f)
            else -> Color.Transparent
        }
        Box(Modifier.fillMaxSize().clearAndSetSemantics {}.clip(quarter(at)).background(lit).clickable(source, indication = null) { press(key) })
    }

    @Composable
    fun BoxScope.Arrow(key: String, label: String, icon: ImageVector, at: Alignment) = Box(
        Modifier.align(at).padding(2.dp).size(48.dp).semantics { contentDescription = label; role = Role.Button; onClick { press(key); true } },
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = null, tint = sk.title, modifier = Modifier.size(28.dp)) }

    @Composable
    fun Keys(content: @Composable RowScope.() -> Unit) = Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), content = content)

    ModalCard(onDismiss = onClose, maxWidth = 340) {
        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                if (tv.check == "ok" && !choosing) Key("power", "Power", Lucide.Power, Modifier.size(48.dp), Tw.rose500, round = true) else Spacer(Modifier.size(48.dp))
                Column(Modifier.weight(1f).padding(horizontal = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(tv.name, color = sk.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    if (tv.model.isNotEmpty() && tv.model != tv.name) Text(tv.model, color = sk.muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconBtn(Lucide.X, "Close", big = true, onClick = onClose)
            }
            if (choosing) {
                TvSetPicker(repo, tv) { choosing = false; error = null; if (it != null) onChange(it) }
                return@Column
            }
            if (tv.check != "ok") {
                val ask = if (tv.check == "unchecked" && !canSetUp) " Ask an admin to open it once." else ""
                Text(tv.note.orEmpty() + ask, color = sk.muted, textAlign = TextAlign.Center, modifier = Modifier.padding(vertical = 16.dp))
                if (canSetUp) BtnPrimary(Modifier.fillMaxWidth(), onClick = { choosing = true }) { BtnText("Check another TV") }
                return@Column
            }
            Box(Modifier.size(232.dp).tileOff(sk, CircleShape), contentAlignment = Alignment.Center) {
                val sides = listOf(
                    Triple("up", Lucide.ChevronUp, Alignment.TopCenter),
                    Triple("right", Lucide.ChevronRight, Alignment.CenterEnd),
                    Triple("down", Lucide.ChevronDown, Alignment.BottomCenter),
                    Triple("left", Lucide.ChevronLeft, Alignment.CenterStart),
                )
                sides.forEach { (key, _, at) -> Quarter(key, at) }
                sides.forEach { (key, icon, at) -> Arrow(key, key.replaceFirstChar(Char::uppercase), icon, at) }
                Box(
                    Modifier.size(116.dp).pressable(pressedScale = 0.95f) { press("ok") }.clip(CircleShape)
                        .background(Brush.linearGradient(if (sk.dark) listOf(Color.White, Color.White) else listOf(Tw.brand500, Tw.brand400))),
                    contentAlignment = Alignment.Center,
                ) { Text("OK", fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = if (sk.dark) Tw.slate900 else Color.White) }
            }
            Spacer(Modifier.height(8.dp))
            val wide = Modifier.height(56.dp)
            Keys {
                Key("back", "Back", Lucide.Undo2, wide.weight(1f))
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
            if (canSetUp) Text(
                tv.setName?.let { "Plugged into $it. Change" } ?: "Change the TV it is plugged into",
                color = sk.muted, fontSize = 14.sp, textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 4.dp).clip(Rounded2xl).clickable(role = Role.Button) { choosing = true }.padding(horizontal = 12.dp, vertical = 14.dp),
            )
            error?.let {
                Text(it, color = if (sk.dark) Tw.rose400 else Tw.rose600, fontSize = 14.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp).semantics { liveRegion = LiveRegionMode.Polite })
            }
        }
    }
}
