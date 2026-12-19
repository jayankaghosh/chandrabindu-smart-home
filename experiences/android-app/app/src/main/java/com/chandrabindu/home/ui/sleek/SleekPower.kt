package com.chandrabindu.home.ui.sleek

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Block
import com.chandrabindu.home.data.ControlRef
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.JsonValue
import com.chandrabindu.home.data.MainsState
import com.chandrabindu.home.data.Power
import com.chandrabindu.home.data.UiDevice
import com.chandrabindu.home.data.WattEstimate
import com.chandrabindu.home.data.Quality
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import com.chandrabindu.home.data.Wattage
import kotlin.math.pow
import kotlinx.coroutines.delay
import java.text.DateFormat
import java.util.Date

// Plug cards, readings and the mains plug (SleekPlugCard.tsx, SleekReadings.tsx).

/** A small "⚡ 412 W" chip; tap for the full readings. Nothing when the device has no power reading. */
@Composable
fun ReadingsChip(s: HomeState, device: UiDevice, onOpen: () -> Unit) {
    val sk = LocalSleek.current
    val power = Power.readings(device).firstOrNull { it.code == "cur_power" } ?: return
    Row(
        Modifier.pressable(onClick = onOpen).semantics { contentDescription = "${device.name} power readings" }
            .alpha(if (device.id in s.offline) 0.5f else 1f)
            .clip(CircleShape).background(if (sk.dark) Color.White.copy(alpha = 0.1f) else Color.Black.copy(alpha = 0.04f))
            .padding(horizontal = 10.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        SIcon(Lucide.Zap, 12.dp, if (sk.dark) Color.White else Tw.amber500)
        Text(Power.format(power, s.value(device.id, power.code)), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = if (sk.dark) Tw.slate200 else Tw.slate600)
        SIcon(Lucide.Maximize2, 11.dp, Tw.slate400)
    }
}

/**
 * Full live readings for one device. While it is open it asks the hub every 3 s to re-measure
 * every second (the hub drops back to every 5 s once it closes).
 */
@Composable
fun ReadingsSheet(
    repo: HomeRepository,
    s: HomeState,
    device: UiDevice,
    title: String? = null,
    note: String? = null,
    onClose: () -> Unit,
    extra: @Composable ColumnScope.() -> Unit = {},
) {
    val sk = LocalSleek.current
    LaunchedEffect(device.id) {
        while (true) {
            repo.watchReadings(device.id)
            delay(3_000)
        }
    }
    val readings = Power.readings(device)
    val power = readings.firstOrNull { it.code == "cur_power" }
    val reachable = s.reachable(device.id)
    val tile = if (sk.dark) Color.White.copy(alpha = 0.06f) else Color.Black.copy(alpha = 0.03f)
    ModalCard(onDismiss = onClose) {
        Row(Modifier.fillMaxWidth().padding(bottom = 20.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                Text((title ?: "Power readings").uppercase(), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = Tw.slate400)
                Text(device.name, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            }
            IconBtn(Lucide.X, "Close", onClick = onClose)
        }
        if (power != null) {
            Column(Modifier.fillMaxWidth().padding(bottom = 12.dp).clip(Rounded2xl).background(tile).padding(20.dp)) {
                Text(power.name, fontSize = 14.sp, color = sk.muted)
                Text(Power.format(power, s.value(device.id, power.code)), fontSize = 36.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            }
        }
        TwoColumnGrid(readings.filter { it != power }, 12) { f, m ->
            Column(m.clip(Rounded2xl).background(tile).padding(16.dp)) {
                Text(f.name, fontSize = 14.sp, color = sk.muted)
                Text(Power.format(f, s.value(device.id, f.code)), fontSize = 24.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            }
        }
        extra()
        Row(Modifier.padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(8.dp).clip(CircleShape).background(
                    when (reachable) {
                        false -> Tw.amber500
                        true -> Tw.emerald500
                        null -> Tw.slate400
                    },
                ),
            )
            Spacer(Modifier.width(8.dp))
            Text(
                note ?: when (reachable) {
                    false -> "Not reachable right now"
                    true -> "Live, updating every second"
                    null -> "Waiting for the device"
                },
                fontSize = 14.sp, color = sk.muted,
            )
        }
    }
}

/**
 * A one-outlet smart plug as one card (SleekPlugCard.tsx): name, on/off, then a strip with the
 * readings chip, its button lock and the favourite star. Not a panel of switches.
 */
@Composable
fun PlugCard(
    repo: HomeRepository,
    s: HomeState,
    ref: ControlRef,
    requestProtected: (PendingProtected) -> Unit,
    onEdit: (() -> Unit)?,
    onReadings: () -> Unit,
) {
    val sk = LocalSleek.current
    val device = ref.device
    val fn = ref.fn
    val offline = device.id in s.offline
    val on = s.value(device.id, fn.code)?.bool == true
    val alwaysOn = fn.superProtected
    val block = s.block(ref)
    val blocked = block != Block.NONE
    val lit = on && !offline
    val fg = if (lit) (if (sk.dark) Tw.slate900 else Color.White) else sk.title

    fun toggle() {
        if (blocked) return
        if (fn.protected) requestProtected(PendingProtected(ref, JsonValue.Bool(!on))) else repo.setValue(ref, JsonValue.Bool(!on))
    }

    val surface = if (lit) {
        Modifier.shadow(18.dp, TileShape, ambientColor = Tw.emerald500, spotColor = Tw.emerald500).clip(TileShape)
            .background(if (sk.dark) Brush.linearGradient(listOf(Color.White, Tw.slate200)) else Brush.linearGradient(listOf(Tw.emerald500, Tw.teal500)))
    } else Modifier.tileOff(sk)
    val target = com.chandrabindu.home.data.Schedules.target(device, fn)
    var scheduling by remember { mutableStateOf(false) }
    if (scheduling) ScheduleSheet(repo, s, device, fn) { scheduling = false }
    Box(Modifier.onLongPress(target != null) { scheduling = true }) {
    Column(Modifier.fillMaxWidth().then(surface)) {
        Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(48.dp).clip(Rounded2xl).background(
                    when {
                        lit && sk.dark -> Tw.slate900.copy(alpha = 0.1f)
                        lit -> Color.White.copy(alpha = 0.25f)
                        sk.dark -> Color.White.copy(alpha = 0.1f)
                        else -> Tw.slate200.copy(alpha = 0.7f)
                    },
                ),
                contentAlignment = Alignment.Center,
            ) { SIcon(Lucide.Plug, 24.dp, if (lit) fg else if (sk.dark) Tw.slate300 else Tw.slate500) }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(device.name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = fg, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    if (onEdit != null) {
                        Box(Modifier.padding(start = 4.dp).pressable(onClick = onEdit).padding(4.dp).alpha(0.7f)) { SIcon(Lucide.Pencil, 13.dp, fg) }
                    }
                }
                Text(
                    when {
                        offline -> "Not reachable"
                        alwaysOn -> "On · always on"
                        on -> "On"
                        else -> "Off"
                    },
                    fontSize = 14.sp, color = if (lit) fg.copy(alpha = 0.9f) else sk.faint,
                )
            }
            Spacer(Modifier.width(12.dp))
            val roundBg = when {
                lit && sk.dark -> Tw.slate900.copy(alpha = 0.1f)
                lit -> Color.White.copy(alpha = 0.25f)
                sk.dark -> Color.White.copy(alpha = 0.1f)
                else -> Tw.slate200.copy(alpha = 0.7f)
            }
            if (alwaysOn) {
                Box(Modifier.size(48.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.1f)), contentAlignment = Alignment.Center) {
                    SIcon(Lucide.ShieldCheck, 22.dp, fg)
                }
            } else {
                Box(
                    Modifier.size(48.dp).pressable(!blocked, 0.92f, ::toggle)
                        .semantics { contentDescription = if (on) "Turn ${device.name} off" else "Turn ${device.name} on" }
                        .alpha(if (blocked) 0.5f else 1f).clip(CircleShape).background(roundBg),
                    contentAlignment = Alignment.Center,
                ) { SIcon(Lucide.Power, 22.dp, if (lit) fg else if (sk.dark) Tw.slate200 else Tw.slate600) }
            }
        }
        Row(
            Modifier.fillMaxWidth().background(if (sk.dark) Tw.slate900.copy(alpha = 0.85f) else Color.White.copy(alpha = 0.85f))
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            ReadingsChip(s, device, onReadings)
            device.functions.firstOrNull(Controls::isChildLock)?.let { lockFn ->
                PanelLockToggle(repo, s, ControlRef(ref.room, device, lockFn), single = true)
            }
            Spacer(Modifier.weight(1f))
            val fav = s.isFavourite(ref)
            Box(
                Modifier.pressable { repo.toggleFavourite(ref) }
                    .semantics { contentDescription = if (fav) "Remove from favourites" else "Add to favourites" }.padding(6.dp),
            ) { if (fav) FilledStar(16) else SIcon(Lucide.Star, 16.dp, if (sk.dark) Tw.slate300 else Tw.slate600) }
        }
    }
    if (target != null) {
        ScheduleBadge(s.schedules.count { it.deviceId == device.id && it.code == target.code }, Modifier.align(Alignment.TopEnd).offset(6.dp, (-6).dp))
    }
    }
}

private fun mainsLabel(state: MainsState) = when (state) {
    MainsState.OUT -> "Mains out, on inverter"
    MainsState.OFF -> "Mains plug switched off, on inverter"
    MainsState.GRID -> "Mains power: on grid"
    MainsState.CHECKING -> "Mains power: checking"
}

private fun timeOf(ms: Long?) = ms?.let { DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(it)) }

/** The top-bar button on every screen: a bolt with a status dot. Tap for the mains sheet. */
@Composable
fun MainsButton(repo: HomeRepository, s: HomeState, big: Boolean) {
    val sk = LocalSleek.current
    s.mainsDevice ?: return
    var open by remember { mutableStateOf(false) }
    val alert = s.mainsState == MainsState.OUT || s.mainsState == MainsState.OFF
    val shape = if (big) Rounded2xl else RoundedXl
    Box(
        Modifier.size(if (big) 48.dp else 40.dp).pressable(pressedScale = 0.92f) { open = true }
            .semantics { contentDescription = mainsLabel(s.mainsState) }
            .glass(sk, shape, if (sk.dark) sk.glassBg else Color.White.copy(alpha = if (big) 0.5f else 0.45f)),
        contentAlignment = Alignment.Center,
    ) {
        SIcon(Lucide.Zap, 16.dp, if (alert) Tw.amber500 else if (big && sk.dark) Tw.slate200 else sk.iconBtnFg)
        Box(
            Modifier.align(Alignment.TopEnd).padding(top = 6.dp, end = 6.dp).size(10.dp).clip(CircleShape)
                .background(if (sk.dark) Tw.slate900 else Color.White).padding(2.dp).clip(CircleShape)
                .background(
                    when (s.mainsState) {
                        MainsState.OUT, MainsState.OFF -> Tw.amber500
                        MainsState.GRID -> Tw.emerald500
                        MainsState.CHECKING -> Tw.slate400
                    },
                ),
        )
    }
    if (open) MainsSheet(repo, s) { open = false }
}

/** A slim amber strip under the top bar, only while the grid is out or the mains plug is off. */
@Composable
fun MainsBanner(repo: HomeRepository, s: HomeState) {
    s.mainsDevice ?: return
    if (s.mainsState != MainsState.OUT && s.mainsState != MainsState.OFF) return
    var open by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().pressable(pressedScale = 1f) { open = true }.background(Tw.amber500).padding(horizontal = 16.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
    ) {
        SIcon(Lucide.BatteryCharging, 15.dp, Color.White)
        Text(
            if (s.mainsState == MainsState.OFF) "Mains plug switched off · on inverter"
            else "Mains out · on inverter" + (timeOf(s.mainsDownSince)?.let { " since $it" } ?: ""),
            fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White,
        )
    }
    if (open) MainsSheet(repo, s) { open = false }
}

/** The mains readings, its state in words, and the superadmin's Turn off (with a confirm) / Turn on. */
@Composable
fun MainsSheet(repo: HomeRepository, s: HomeState, onClose: () -> Unit) {
    val sk = LocalSleek.current
    val device = s.mainsDevice ?: return onClose()
    var confirm by remember { mutableStateOf(false) }
    val at = timeOf(s.mainsDownSince)
    val note = when (s.mainsState) {
        MainsState.OUT -> "The mains plug can't be reached${at?.let { " since $it" } ?: ""}, so the grid supply is out. The house is running on the inverter."
        MainsState.OFF -> "The mains plug is switched off, so the house is running on the inverter."
        MainsState.GRID -> "On grid. Live, updating every second."
        MainsState.CHECKING -> "Checking the mains plug…"
    }
    ReadingsSheet(repo, s, device, title = "Mains power", note = note, onClose = onClose) {
        UsingNowCard(repo, s, device)
        if (s.mains == null || s.mainsState == MainsState.OUT) return@ReadingsSheet
        val on = s.mainsState != MainsState.OFF
        Column(
            Modifier.fillMaxWidth().padding(top = 12.dp).clip(Rounded2xl)
                .background(if (sk.dark) Color.White.copy(alpha = 0.06f) else Color.Black.copy(alpha = 0.03f)).padding(16.dp),
        ) {
            if (!confirm) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Mains plug", fontSize = 14.sp, color = sk.muted)
                        Text(if (on) "On" else "Off", fontWeight = FontWeight.SemiBold, color = sk.title)
                    }
                    if (s.canSwitchMains) {
                        if (on) BtnGhost(onClick = { confirm = true }) { BtnIcon(Lucide.Power); BtnText("Turn off") }
                        else BtnPrimary(onClick = { repo.setMains(true) }) { BtnIcon(Lucide.Power); BtnText("Turn on") }
                    } else {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.weight(1.4f)) {
                            SIcon(Lucide.ShieldCheck, 15.dp, sk.muted)
                            Text("Only the superadmin can switch it", fontSize = 14.sp, color = sk.muted)
                        }
                    }
                }
            } else {
                Text(
                    "Turn the mains plug off? The inverter stops taking power from the grid and the house runs on battery until you turn it back on here.",
                    fontSize = 14.sp, color = if (sk.dark) Tw.slate200 else Tw.slate700, modifier = Modifier.padding(bottom = 12.dp),
                )
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
                    BtnGhost(onClick = { confirm = false }) { BtnIcon(Lucide.X); BtnText("Cancel") }
                    BtnPrimary(onClick = { repo.setMains(false); confirm = false }) { BtnIcon(Lucide.Power); BtnText("Turn off") }
                }
            }
        }
    }
}

/**
 * A pill at the top of every screen while the mains voltage is out of range, with the live
 * reading. Closing it hides it until the next problem.
 */
@Composable
fun BoxScope.QualityBanner(s: HomeState) {
    val q = s.quality ?: return
    var closed by rememberSaveable { mutableStateOf<Long?>(null) }
    if (closed == q.start) return
    Row(
        Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 8.dp, start = 12.dp, end = 12.dp)
            .shadow(8.dp, CircleShape).clip(CircleShape).background(Tw.amber500.copy(alpha = 0.95f))
            .semantics { liveRegion = LiveRegionMode.Polite }
            .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        SIcon(Lucide.Activity, 14.dp, Color.White)
        Text("${Quality.bannerLabel(q.type)}: ${q.voltage} V", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = Color.White)
        Box(
            Modifier.size(32.dp).clip(CircleShape).pressable(pressedScale = 0.9f) { closed = q.start }
                .semantics { contentDescription = "Hide until the next voltage problem" },
            contentAlignment = Alignment.Center,
        ) { SIcon(Lucide.X, 14.dp, Color.White) }
    }
}

/** The lights and fans on now, by their learned wattage, and the rest of the mains reading. */
@Composable
private fun UsingNowCard(repo: HomeRepository, s: HomeState, mains: UiDevice) {
    val sk = LocalSleek.current
    var est by remember { mutableStateOf<Map<String, WattEstimate>?>(null) }
    LaunchedEffect(Unit) {
        while (true) {
            repo.wattage()?.let { est = it }
            delay(60_000)
        }
    }
    val e = est ?: return
    if (s.mainsState != MainsState.GRID) return
    val power = mains.functions.firstOrNull { it.code == "cur_power" }
    val mainsW = power?.let { p -> (s.value(mains.id, p.code) as? JsonValue.Num)?.value?.let { it / 10.0.pow(p.scale ?: 0.0) } }
    val u = Wattage.usingNow(s.values, e, mains.id, mainsW)
    Column(
        Modifier.fillMaxWidth().padding(top = 12.dp).clip(Rounded2xl)
            .background(if (sk.dark) Color.White.copy(alpha = 0.06f) else Color.Black.copy(alpha = 0.03f)).padding(16.dp),
    ) {
        Text("Using now", fontSize = 14.sp, color = sk.muted)
        Text(
            "Lights & fans ≈ ${u.watts} W" + (u.other?.let { " · other ≈ $it W" } ?: ""),
            fontWeight = FontWeight.SemiBold, color = if (sk.dark) Color.White else Tw.slate800,
        )
        if (u.unknown > 0) {
            Text("${u.unknown} switch${if (u.unknown == 1) " is" else "es are"} on whose wattage is still being learned.", fontSize = 12.sp, color = sk.muted)
        }
    }
}

/** Plug cards only for single-outlet plugs with an on/off switch. */
fun plugSwitch(device: UiDevice) = if (device.plug) Power.switchFn(device) else null
