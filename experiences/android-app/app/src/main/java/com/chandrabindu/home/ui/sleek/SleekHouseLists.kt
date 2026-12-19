package com.chandrabindu.home.ui.sleek

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.ControlRef
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.OfflineList
import com.chandrabindu.home.data.WhatsOn
import kotlinx.coroutines.launch

@Composable
private fun RoomHeading(name: String) {
    Text(name.uppercase(), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.4.sp, color = Tw.slate400, modifier = Modifier.padding(top = 6.dp))
}

/** Everything behind the home "N on" chip, with Turn off per row and for all. */
@Composable
fun WhatsOnSheet(repo: HomeRepository, s: HomeState, onClose: () -> Unit) {
    val sk = LocalSleek.current
    val groups = WhatsOn.on(s)
    val targets = WhatsOn.actionable(groups)
    val failed = remember { mutableStateListOf<String>() }
    var confirmAll by remember { mutableStateOf(false) }

    fun turnOff(ref: ControlRef) {
        failed -= ref.id
        // The repository's scope, so closing the sheet doesn't cancel a command in flight.
        repo.scope.launch { if (!repo.setValueNow(ref, WhatsOn.offValue(ref.fn))) failed += ref.id }
    }

    FormSheet(
        title = "What's on · ${s.onCount}",
        onDismiss = onClose,
        footer = if (targets.size >= 2) {
            {
                BtnPrimary(Modifier.fillMaxWidth(), onClick = { confirmAll = true }) { BtnIcon(Lucide.Power); BtnText("Turn all off") }
            }
        } else null,
    ) {
        if (groups.isEmpty()) Text("Everything is off.", fontSize = 14.sp, color = sk.muted)
        val first = groups.firstOrNull()?.rows?.firstOrNull { it.actionable }?.ref?.id
        for (g in groups) {
            RoomHeading(g.room.name)
            for (row in g.rows) {
                val ref = row.ref
                val value = s.value(ref.device.id, ref.fn.code)
                val detail = if (Controls.isFanLevel(ref.fn)) "${ref.device.name} · ${Controls.valueLabel(ref.fn, value)}" else ref.device.name
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).padding(end = 8.dp)) {
                        Text(ref.fn.name, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = sk.title)
                        Text(detail, fontSize = 13.sp, color = sk.muted)
                        if (ref.id in failed) Text("Couldn't turn it off", fontSize = 13.sp, color = Tw.red500)
                    }
                    when {
                        row.actionable -> BtnGhost(if (ref.id == first) Modifier.tvInitialFocus() else Modifier, enabled = !s.isPending(ref.id), onClick = { turnOff(ref) }) {
                            if (s.isPending(ref.id)) Spinner(15.dp, Tw.slate400)
                            BtnText("Turn off")
                        }
                        ref.room.isBlocked -> SIcon(Lucide.Lock, 18.dp, Tw.slate400)
                        else -> Text("Offline", fontSize = 13.sp, color = sk.muted)
                    }
                }
            }
        }
    }

    if (confirmAll) {
        val n = targets.size
        ConfirmDialog(
            title = "Turn off $n thing${if (n == 1) "" else "s"}?",
            message = "Everything listed that can be switched from here goes off.",
            confirm = "Turn all off",
            onCancel = { confirmAll = false },
        ) {
            confirmAll = false
            targets.forEach(::turnOff)
        }
    }
}

/** Every panel behind the home "N offline" chip, with a fresh re-read per panel. */
@Composable
fun OfflineSheet(repo: HomeRepository, s: HomeState, onClose: () -> Unit) {
    val sk = LocalSleek.current
    val groups = OfflineList.of(s)
    val checking = remember { mutableStateListOf<String>() }
    val stillDown = remember { mutableStateListOf<String>() }

    fun check(id: String) {
        checking += id
        stillDown -= id
        repo.scope.launch {
            if (!repo.fetchFresh(id)) stillDown += id
            checking -= id
        }
    }

    FormSheet(
        title = "Offline · ${groups.sumOf { it.devices.size }}",
        onDismiss = onClose,
        footer = { Text("Offline usually means the panel lost power or Wi-Fi. They come back on their own once it's restored.", fontSize = 13.sp, lineHeight = 18.sp, color = sk.muted) },
    ) {
        if (groups.isEmpty()) Text("Everything is online.", fontSize = 14.sp, color = sk.muted)
        for (g in groups) {
            RoomHeading(g.room.name)
            for (d in g.devices) {
                val busy = d.id in checking
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f).padding(end = 8.dp)) {
                        Text(d.name, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = sk.title)
                        OfflineList.controls(d).takeIf { it.isNotEmpty() }?.let { Text(it, fontSize = 13.sp, color = sk.muted) }
                        if (d.id in stillDown) Text("Still not answering", fontSize = 13.sp, color = if (sk.dark) Tw.amber300 else Tw.amber700)
                    }
                    BtnGhost(if (d.id == groups.first().devices.first().id) Modifier.tvInitialFocus() else Modifier, enabled = !busy, onClick = { check(d.id) }) {
                        if (busy) Spinner(15.dp, Tw.slate400) else BtnIcon(Lucide.RefreshCw)
                        BtnText("Check again")
                    }
                }
            }
        }
    }
}
