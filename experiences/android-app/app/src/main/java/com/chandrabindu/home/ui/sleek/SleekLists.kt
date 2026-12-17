package com.chandrabindu.home.ui.sleek

import com.chandrabindu.home.data.JsonValue
import com.chandrabindu.home.data.Favourite
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.async
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Automation
import com.chandrabindu.home.data.ControlRef
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.HubException
import com.chandrabindu.home.data.Shortcut
import com.chandrabindu.home.data.SleekApi
import com.chandrabindu.home.data.SwitchGroup
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun CenterNote(icon: ImageVector, title: String, body: String? = null) {
    val sk = LocalSleek.current
    Column(Modifier.fillMaxWidth().padding(vertical = 64.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        SIcon(icon, 30.dp, sk.muted.copy(alpha = 0.6f))
        Spacer(Modifier.height(12.dp))
        Text(title, color = sk.muted, fontSize = 16.sp)
        if (body != null) {
            Text(body, color = sk.muted, fontSize = 14.sp, textAlign = TextAlign.Center, lineHeight = 20.sp, modifier = Modifier.widthIn(max = 380.dp).padding(top = 8.dp))
        }
    }
}

@Composable
fun Loading() {
    Box(Modifier.fillMaxWidth().padding(vertical = 64.dp), contentAlignment = Alignment.Center) {
        Spinner(24.dp, LocalSleek.current.faint)
    }
}

// region Favourites

@Composable
fun SleekFavourites(repo: HomeRepository, s: HomeState, groupedKeys: Set<String>, requestProtected: (PendingProtected) -> Unit) {
    val sk = LocalSleek.current
    val entries = s.rooms.flatMap { room ->
        room.devices.filter { !it.bluetooth }.flatMap { d ->
            d.functions.filter { it.type in setOf("Boolean", "Enum", "Integer") && s.isFavourite(ControlRef(room, d, it)) }
                .map { ControlRef(room, d, it) }
        }
    }
    if (entries.isEmpty()) {
        Column(Modifier.fillMaxWidth().padding(top = 40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier.size(80.dp).clip(CircleShape).background(if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.amber400.copy(alpha = 0.15f)),
                contentAlignment = Alignment.Center,
            ) { SIcon(Lucide.Star, 34.dp, Tw.amber500) }
            Spacer(Modifier.height(16.dp))
            Text("No favourites yet", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            Text(
                "Open a room and tap the star on any switch to pin it here.", fontSize = 14.sp, color = sk.muted,
                textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 300.dp).padding(top = 6.dp),
            )
        }
        return
    }
    ControlGrid(entries) { ref ->
        val caption = "${ref.device.name} · ${ref.room.name}" + if (ref.room.isBlocked) " · 🔒" else ""
        SleekControlTile(repo, s, ref, inGroup = ref.id in groupedKeys, caption = caption, requestProtected = requestProtected)
    }
}

// endregion

/** Protected controls that are off (admin only, like the web's /api/protected). */
fun protectedOff(s: HomeState): List<ControlRef> {
    if (!s.isAdmin) return emptyList()
    return s.rooms.flatMap { room ->
        room.devices.filter { !it.bluetooth }.flatMap { d ->
            d.functions.filter { it.protected && it.type == "Boolean" && !Controls.isChildLock(it) }
                .filter { s.values[d.id]?.containsKey(it.code) == true && s.value(d.id, it.code)?.bool != true }
                .map { ControlRef(room, d, it) }
        }
    }
}
