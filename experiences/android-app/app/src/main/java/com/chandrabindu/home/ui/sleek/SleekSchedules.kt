package com.chandrabindu.home.ui.sleek

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.chandrabindu.home.data.DeviceFunction
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.JsonValue
import com.chandrabindu.home.data.Schedule
import com.chandrabindu.home.data.Schedules
import com.chandrabindu.home.data.UiDevice
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// One-time schedules (ScheduleSheet.tsx, SchedulesList.tsx).

private fun actionLabel(fn: DeviceFunction?, value: JsonValue) = Schedules.actionLabel(fn, value) { v, f -> WebLabels.enumLabel(v, f.unit) }

/** Keeps the pending schedules fresh: now, then every 15 s while the app is on screen. */
@Composable
fun PollSchedules(repo: HomeRepository) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                if (repo.current.phase == com.chandrabindu.home.data.Phase.READY) repo.loadSchedules()
                delay(15_000)
            }
        }
    }
}

/** A clock that ticks every 15 s, for relative times. */
@Composable
private fun rememberNow(): Long {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(15_000)
            now = System.currentTimeMillis()
        }
    }
    return now
}

/**
 * Long-press anywhere on a tile, even over its own buttons and sliders: watched on the
 * Initial pass, and once it fires the rest of the touch is swallowed so no tap follows.
 */
fun Modifier.onLongPress(enabled: Boolean, action: () -> Unit): Modifier = if (!enabled) this else pointerInput(Unit) {
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
        val ended = withTimeoutOrNull(viewConfiguration.longPressTimeoutMillis) {
            while (true) {
                val c = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: break
                if (!c.pressed || (c.position - down.position).getDistance() > viewConfiguration.touchSlop) break
            }
            true
        }
        if (ended == null) {
            action()
            do {
                val e = awaitPointerEvent(PointerEventPass.Initial)
                e.changes.forEach { it.consume() }
            } while (e.changes.any { it.pressed })
        }
    }
}

/** Small clock badge with the pending count, for a tile corner. */
@Composable
fun ScheduleBadge(count: Int, modifier: Modifier = Modifier) {
    if (count <= 0) return
    val sk = LocalSleek.current
    Row(
        modifier.height(24.dp).shadow(3.dp, CircleShape).clip(CircleShape)
            .background(if (sk.dark) Tw.slate800 else Color.White)
            .then(if (sk.dark) Modifier.border(1.dp, Color.White.copy(alpha = 0.1f), CircleShape) else Modifier)
            .padding(horizontal = 6.dp)
            .semantics { contentDescription = "$count scheduled" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        val c = if (sk.dark) Tw.sky300 else Tw.sky600
        SIcon(Lucide.Clock, 12.dp, c)
        Text("$count", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = c)
    }
}

/** The web's chip: brand when picked (white in dark mode). */
@Composable
private fun Chip(label: String, active: Boolean, onClick: () -> Unit) {
    val sk = LocalSleek.current
    Text(
        label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold,
        color = when {
            active -> if (sk.dark) Tw.slate900 else Color.White
            sk.dark -> Tw.slate300
            else -> Tw.slate600
        },
        modifier = Modifier.pressable(onClick = onClick).clip(RoundedXl)
            .background(
                when {
                    active -> if (sk.dark) Color.White else Tw.brand500
                    sk.dark -> Color.White.copy(alpha = 0.1f)
                    else -> Color.Black.copy(alpha = 0.04f)
                },
            ).padding(horizontal = 12.dp, vertical = 8.dp),
    )
}

@Composable
private fun ScheduleRow(title: String, sub: String, onCancel: () -> Unit) {
    val sk = LocalSleek.current
    Row(
        Modifier.fillMaxWidth().clip(Rounded2xl).background(if (sk.dark) Color.White.copy(alpha = 0.06f) else Color.Black.copy(alpha = 0.03f))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SIcon(Lucide.AlarmClock, 16.dp, Tw.sky500)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            Text(sub, fontSize = 12.sp, color = sk.muted)
        }
        BtnGhost(onClick = onCancel) { BtnText("Cancel") }
    }
}

/** One control's pending schedules plus an add form; null target means nothing to schedule. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScheduleSheet(repo: HomeRepository, s: HomeState, device: UiDevice, fn: DeviceFunction, onClose: () -> Unit) {
    val target = Schedules.target(device, fn) ?: return
    val sk = LocalSleek.current
    val now = rememberNow()
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { repo.loadSchedules() }
    val pending = s.schedules.filter { it.deviceId == device.id && it.code == target.code }
    var delayMin by remember { mutableStateOf<Int?>(60) } // null = custom
    var hours by remember { mutableStateOf("1") }
    var minutes by remember { mutableStateOf("0") }
    var value by remember { mutableStateOf<JsonValue?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val minutesTotal = delayMin ?: Schedules.customMinutes(hours, minutes)

    fun save() {
        val v = value ?: return
        busy = true
        error = null
        scope.launch {
            error = repo.createSchedule(device.id, target.code, v, minutesTotal)
            if (error == null) value = null
            busy = false
        }
    }

    ModalCard(onDismiss = onClose) {
        Row(Modifier.fillMaxWidth().padding(bottom = 16.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                Text("SCHEDULE", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = Tw.slate400)
                Row {
                    Text(target.name, fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    Text(" · ${device.name}", fontSize = 18.sp, color = Tw.slate400, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            IconBtn(Lucide.X, "Close", onClick = onClose)
        }
        if (pending.isNotEmpty()) {
            Column(Modifier.padding(bottom = 20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (p in pending) {
                    ScheduleRow("${actionLabel(target, p.value)} ${Schedules.relTime(p.runAt, now)}", "Set by ${p.createdBy}") {
                        scope.launch { repo.cancelSchedule(p.id)?.let { error = it } }
                    }
                }
            }
        }
        FieldLabel("In")
        FlowRow(Modifier.padding(top = 6.dp, bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((min, label) in Schedules.delays) Chip(label, delayMin == min) { delayMin = min }
            Chip("Custom", delayMin == null) { delayMin = null }
        }
        if (delayMin == null) {
            Row(Modifier.padding(bottom = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GlassField(hours, { hours = it.filter(Char::isDigit).take(3) }, "0", Modifier.width(80.dp), keyboardType = KeyboardType.Number, imeAction = ImeAction.Next)
                Text("h", fontSize = 14.sp, color = sk.muted)
                GlassField(minutes, { minutes = it.filter(Char::isDigit).take(2) }, "0", Modifier.width(80.dp), keyboardType = KeyboardType.Number)
                Text("min", fontSize = 14.sp, color = sk.muted)
            }
        }
        FieldLabel("Then")
        FlowRow(Modifier.padding(top = 6.dp, bottom = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((v, label) in Schedules.options(target) { WebLabels.enumLabel(it, target.unit) }) Chip(label, value == v) { value = v }
        }
        error?.let { Text(it, fontSize = 14.sp, color = Tw.red500, modifier = Modifier.padding(bottom = 12.dp)) }
        BtnPrimary(Modifier.fillMaxWidth(), enabled = !busy && value != null && Schedules.validDelay(minutesTotal), onClick = ::save) {
            if (busy) Spinner(16.dp, LocalContentColor.current) else BtnIcon(Lucide.AlarmClock, 16.dp)
            BtnText("Save")
        }
    }
}

/** Every pending schedule in the house, soonest first. */
@Composable
fun SleekSchedulesScreen(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val now = rememberNow()
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { repo.loadSchedules() }
    if (s.schedules.isEmpty()) {
        Column(Modifier.fillMaxWidth().padding(top = 40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier.size(80.dp).clip(CircleShape).background(if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.sky500.copy(alpha = 0.15f)),
                contentAlignment = Alignment.Center,
            ) { SIcon(Lucide.AlarmClock, 34.dp, Tw.sky500) }
            Spacer(Modifier.height(16.dp))
            Text("Nothing scheduled", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            Text(
                "Long-press a switch or fan and choose a time to turn it on or off later.", fontSize = 14.sp, color = sk.muted,
                textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 300.dp).padding(top = 6.dp),
            )
        }
        return
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        error?.let { Text(it, fontSize = 14.sp, color = Tw.red500) }
        for (p in s.schedules) ScheduleCard(s, p, now) { scope.launch { error = repo.cancelSchedule(p.id) } }
    }
}

@Composable
private fun ScheduleCard(s: HomeState, p: Schedule, now: Long, onCancel: () -> Unit) {
    val sk = LocalSleek.current
    // Where the control lives now (it may have been removed since).
    val room = s.allRooms.firstOrNull { r -> r.devices.any { it.id == p.deviceId } }
    val device = room?.devices?.firstOrNull { it.id == p.deviceId }
    val fn = device?.functions?.firstOrNull { it.code == p.code }
    Row(
        Modifier.fillMaxWidth().glass(sk, Rounded2xl, if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.5f)).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SIcon(Lucide.AlarmClock, 18.dp, Tw.sky500)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Row {
                Text(
                    "${actionLabel(fn, p.value)} ${fn?.name ?: p.code}", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = sk.title,
                    maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false),
                )
            }
            Text(
                (device?.name ?: "Removed device") + (room?.let { " · ${it.name}" } ?: ""), fontSize = 13.sp, color = sk.muted,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
            )
            Text("${Schedules.relTime(p.runAt, now)} · set by ${p.createdBy}", fontSize = 13.sp, color = sk.muted)
        }
        Spacer(Modifier.width(8.dp))
        BtnGhost(onClick = onCancel) { BtnText("Cancel") }
    }
}
