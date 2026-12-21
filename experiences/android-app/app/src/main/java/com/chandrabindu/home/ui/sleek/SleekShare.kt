package com.chandrabindu.home.ui.sleek

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.ShareError
import com.chandrabindu.home.data.ShareFile
import com.chandrabindu.home.data.ShareFileStatus
import com.chandrabindu.home.data.SharePeer
import com.chandrabindu.home.data.SharePhase
import kotlinx.coroutines.delay

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

/** Nearby Share: send files straight to another device in the house (components/share/NearbyShare.tsx). */
@Composable
fun SleekShare(repo: HomeRepository) {
    val sk = LocalSleek.current
    val share = repo.share
    val st by share.state.collectAsState()
    val lan by repo.lanBase.collectAsState()
    var waitedForLan by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        // Not mid-session: the re-check blanks the address for a moment.
        if (share.state.value.phase == SharePhase.IDLE) repo.refreshLan()
        delay(4_000)
        waitedForLan = true
    }
    // Leaving the screen leaves Nearby Share, at once or once the files in flight finish (the service
    // carries them), unless the screen is only being rebuilt (rotation).
    val activity = LocalContext.current.findActivity()
    DisposableEffect(Unit) {
        share.screen(true)
        onDispose { if (activity?.isChangingConfigurations != true) share.screen(false) }
    }

    val pickMedia = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia()) { if (it.isNotEmpty()) share.addFiles(it) }
    val pickFiles = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { if (it.isNotEmpty()) share.addFiles(it) }

    val offLan = st.error == ShareError.OFF_LAN || (st.phase == SharePhase.IDLE && lan == null)
    if (offLan) {
        if (!waitedForLan && st.error == null) Loading() else CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi")
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (st.phase == SharePhase.IDLE || st.phase == SharePhase.STARTING || st.phase == SharePhase.READY) {
            Segments(listOf<Pair<String?, String>>("send" to "Send", "receive" to "Receive"), st.role) { r -> if (r != null && r != st.role) share.start(r) }
        }
        when (st.error) {
            ShareError.BUSY -> ErrorNote("Too many devices are using Nearby Share right now.")
            ShareError.NETWORK -> ErrorNote("Can't reach the hub.")
            else -> {}
        }
        st.notice?.let { Note(it) }

        val partner = st.partner
        when (st.phase) {
            SharePhase.IDLE -> {}
            SharePhase.STARTING -> Loading()
            SharePhase.READY -> if (st.role == "receive") {
                if (st.requests.isEmpty()) {
                    CenterNote(Lucide.Download, "Waiting for someone to send", st.selfName?.let { "Visible as $it" })
                }
                for (r in st.requests) RequestCard(r, { share.answer(r.peerId, true) }, { share.answer(r.peerId, false) })
            } else {
                if (st.peers.isEmpty()) {
                    CenterNote(Lucide.Share2, "Looking for devices. Ask the other person to open Nearby Share and tap Receive.")
                }
                for (p in st.peers) PeerRow(p) { share.request(p.peerId) }
            }
            SharePhase.WAITING -> {
                CenterNote(Lucide.Send, "Waiting for ${partner?.name.orEmpty()} to accept")
                BtnGhost(Modifier.fillMaxWidth(), onClick = { share.close() }) { BtnText("Cancel") }
            }
            SharePhase.CONNECTED -> {
                Text("Connected to ${partner?.name.orEmpty()}", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
                if (st.relay) {
                    Text(
                        "Sending through the hub (slower)", fontSize = 13.sp, color = if (sk.dark) Tw.amber300 else Tw.amber700,
                        modifier = Modifier.fillMaxWidth().clip(RoundedXl).background(Tw.amber500.copy(alpha = 0.15f)).padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (st.role == "send") {
                        var menu by remember { mutableStateOf(false) }
                        Box(Modifier.weight(1f)) {
                            BtnPrimary(Modifier.fillMaxWidth(), onClick = { menu = true }) { BtnIcon(Lucide.Upload, 16.dp); BtnText("Add files") }
                            DropdownMenu(menu, { menu = false }) {
                                DropdownMenuItem(text = { Text("Photos and videos") }, onClick = {
                                    menu = false
                                    pickMedia.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                                })
                                DropdownMenuItem(text = { Text("Files") }, onClick = { menu = false; pickFiles.launch(arrayOf("*/*")) })
                            }
                        }
                    }
                    BtnGhost(Modifier.weight(1f), onClick = { share.close() }) { BtnIcon(Lucide.X, 16.dp); BtnText("Close connection") }
                }
            }
        }
        // Finished rows stay on screen until the next connection.
        for (f in st.files) FileRow(f) { share.cancel(f.id) }
    }
}

@Composable
private fun DeviceIcon(device: String) {
    val icon = when (device) {
        "phone" -> Lucide.Smartphone
        "tablet" -> Lucide.Tablet
        else -> Lucide.Laptop
    }
    SIcon(icon, 22.dp, LocalSleek.current.muted)
}

@Composable
private fun GuestPill() {
    Text(
        "Guest", fontSize = 11.sp, fontWeight = FontWeight.Medium, color = if (LocalSleek.current.dark) Tw.amber300 else Tw.amber700,
        modifier = Modifier.clip(CircleShape).background(Tw.amber500.copy(alpha = 0.2f)).padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

@Composable
private fun PeerRow(p: SharePeer, onClick: () -> Unit) {
    val sk = LocalSleek.current
    Row(
        Modifier.fillMaxWidth().pressable(onClick = onClick).glass(sk, Rounded2xl).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        DeviceIcon(p.device)
        Text(p.name, fontSize = 16.sp, fontWeight = FontWeight.Medium, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
        if (p.guest) GuestPill()
    }
}

@Composable
private fun RequestCard(r: SharePeer, accept: () -> Unit, decline: () -> Unit) {
    val sk = LocalSleek.current
    Column(Modifier.fillMaxWidth().glass(sk, Rounded2xl).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            DeviceIcon(r.device)
            Text("${r.name} wants to send you files", fontSize = 15.sp, color = sk.title, modifier = Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BtnPrimary(Modifier.weight(1f), onClick = accept) { BtnText("Accept") }
            BtnGhost(Modifier.weight(1f), onClick = decline) { BtnText("Decline") }
        }
    }
}

@Composable
private fun FileRow(f: ShareFile, cancel: () -> Unit) {
    val sk = LocalSleek.current
    val status = when (f.status) {
        ShareFileStatus.WAITING -> "Waiting"
        ShareFileStatus.ACTIVE -> "${if (f.size > 0) f.done * 100 / f.size else 100}% · ${fmtSize(f.speed)}/s"
        ShareFileStatus.DONE -> if (f.outgoing) "Done" else "Done · Saved to Downloads"
        ShareFileStatus.CANCELLED -> "Cancelled"
        ShareFileStatus.FAILED -> "Failed"
    }
    Column(Modifier.fillMaxWidth().glass(sk, Rounded2xl).padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            SIcon(if (f.outgoing) Lucide.Send else Lucide.Download, 18.dp, sk.faint)
            Column(Modifier.weight(1f)) {
                Text(f.name, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${fmtSize(f.size)} · $status", fontSize = 12.sp, color = if (f.status == ShareFileStatus.FAILED) Tw.red500 else sk.muted, textAlign = TextAlign.Start)
            }
            if (f.status == ShareFileStatus.WAITING || f.status == ShareFileStatus.ACTIVE) IconBtn(Lucide.X, "Cancel ${f.name}", onClick = cancel)
        }
        if (f.status == ShareFileStatus.ACTIVE) {
            val frac = if (f.size > 0) (f.done.toFloat() / f.size).coerceIn(0f, 1f) else 1f
            Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate200)) {
                Box(Modifier.fillMaxWidth(frac).height(6.dp).background(Tw.teal500))
            }
        }
    }
}
