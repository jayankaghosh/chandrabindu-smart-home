package com.chandrabindu.home.ui.sleek

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.chandrabindu.home.data.AudioIO
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.RealtimeSocket
import com.chandrabindu.home.data.VoiceSession
import com.chandrabindu.home.data.VoiceState
import kotlinx.coroutines.launch

/** Voice screen (SleekVoice.tsx): transcript above a big orb that connects, listens and speaks. */
@Composable
fun SleekVoice(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val voice = remember {
        VoiceSession(
            scope,
            hub = { path, method, body, timeout -> repo.call(path, method, body, timeout) },
            audio = AudioIO(context.applicationContext),
            open = { model, secret -> RealtimeSocket(model, secret) },
            afterAction = { if (!repo.state.value.live) repo.refreshStatuses() },
        )
    }
    val v by voice.ui.collectAsStateWithLifecycle()
    var typed by remember { mutableStateOf("") }
    val askMic = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        scope.launch { voice.connect(granted) }
    }

    LaunchedEffect(Unit) { voice.checkAvailable() }
    DisposableEffect(Unit) { onDispose { voice.disconnect() } }
    // The microphone never stays open behind another app or a locked screen.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { voice.disconnect() }

    if (v.available == false) {
        CenterNote(Lucide.MicOff, "Voice isn't set up", "An admin can add an OpenAI key in Settings → Voice to enable hands-free voice control.")
        return
    }

    val live = v.state == VoiceState.LIVE
    val connecting = v.state == VoiceState.CONNECTING
    val status = when {
        connecting -> "Connecting…"
        live -> if (v.speaking) "Speaking…" else "Listening… just talk"
        v.state == VoiceState.ERROR -> v.error ?: "Something went wrong"
        else -> "Tap connect and talk to your home"
    }

    fun toggle() {
        when {
            live || connecting -> voice.disconnect()
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED ->
                scope.launch { voice.connect(true) }
            else -> askMic.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    fun sendTyped() {
        voice.sendText(typed)
        typed = ""
    }

    Column(
        Modifier.fillMaxWidth().widthIn(max = 560.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        Column(Modifier.fillMaxWidth().heightIn(min = 200.dp), verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.Bottom)) {
            if (v.turns.isEmpty()) {
                Text(
                    "Hands-free voice, try “turn off the bedroom lights” or “is the kitchen light on?”",
                    fontSize = 14.sp, color = sk.muted, textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 30.dp),
                )
            }
            for (t in v.turns) {
                val mine = t.role == "user"
                Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
                    if (mine) Spacer(Modifier.width(40.dp))
                    Text(
                        t.text, fontSize = 14.sp, lineHeight = 21.sp,
                        color = if (mine) Color.White else sk.text,
                        modifier = Modifier.weight(1f, fill = false).clip(Rounded2xl)
                            .then(if (mine) Modifier.background(Tw.brand500) else Modifier.glass(sk, Rounded2xl))
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                    )
                    if (!mine) Spacer(Modifier.width(40.dp))
                }
            }
        }
        v.notice?.let { Text(it, fontSize = 13.sp, color = sk.muted, textAlign = TextAlign.Center) }
        if (live) v.error?.let { Text(it, fontSize = 13.sp, color = Tw.red500, textAlign = TextAlign.Center) }

        val colors = when {
            connecting -> listOf(Tw.slate400, Tw.slate400)
            live -> if (v.speaking) listOf(Tw.sky500, Tw.cyan500) else listOf(Tw.emerald500, Tw.teal500)
            else -> listOf(Tw.brand500, Tw.brand400)
        }
        val ring by animateFloatAsState(1f + v.level * 0.5f, tween(120), label = "level")
        Box(Modifier.size(180.dp), contentAlignment = Alignment.Center) {
            if (live) Box(Modifier.size(150.dp).scale(ring).border(10.dp, colors[0].copy(alpha = 0.35f), CircleShape))
            Box(
                Modifier.size(128.dp)
                    .pressable(pressedScale = 0.94f, onClick = ::toggle)
                    .semantics { contentDescription = if (live || connecting) "Disconnect" else "Connect" }
                    .shadow(20.dp, CircleShape, ambientColor = colors[0], spotColor = colors[0])
                    .clip(CircleShape).background(Brush.linearGradient(colors)),
                contentAlignment = Alignment.Center,
            ) {
                if (connecting) Spinner(40.dp, Color.White)
                else SIcon(if (live && v.speaking) Lucide.Volume2 else Lucide.Mic, 42.dp, Color.White)
            }
        }
        if (live) Text("Tap to end", fontSize = 12.sp, color = sk.faint)
        Text(
            status, fontSize = 14.sp, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center,
            color = if (v.state == VoiceState.ERROR) Tw.red500 else sk.muted,
        )
        if (live) {
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                GlassField(typed, { typed = it }, "Or type here…", Modifier.weight(1f), imeAction = ImeAction.Send, onDone = ::sendTyped)
                Spacer(Modifier.width(10.dp))
                BtnPrimary(enabled = typed.isNotBlank(), onClick = ::sendTyped) { BtnIcon(Lucide.Send) }
            }
        }
    }
}
