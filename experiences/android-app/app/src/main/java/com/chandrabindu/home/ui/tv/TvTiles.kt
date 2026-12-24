package com.chandrabindu.home.ui.tv

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Block
import com.chandrabindu.home.data.ControlRef
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.JsonValue
import com.chandrabindu.home.data.Schedules
import com.chandrabindu.home.data.TvKeys
import com.chandrabindu.home.data.TvStep
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.FilledStar
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.ModalCard
import com.chandrabindu.home.ui.sleek.PendingProtected
import com.chandrabindu.home.ui.sleek.Rounded2xl
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.ScheduleBadge
import com.chandrabindu.home.ui.sleek.ScheduleSheet
import com.chandrabindu.home.ui.sleek.TileShape
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.WebLabels
import com.chandrabindu.home.ui.sleek.focusRing
import com.chandrabindu.home.ui.sleek.icon
import com.chandrabindu.home.ui.sleek.tileOff
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import com.chandrabindu.home.ui.sleek.webKind
import kotlinx.coroutines.delay

private val Gap = 16.dp

/**
 * Tiles in rows that fill the width. Fans and dimmers take a whole row: left / right change
 * their level, so nothing may sit beside them that the remote would need to reach that way.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TvTileGrid(refs: List<ControlRef>, tile: @Composable (ControlRef, Dp) -> Unit) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val cols = TvKeys.columns(maxWidth.value, 170f, Gap.value)
        // A hair under the exact share, so pixel rounding never wraps the last tile.
        val w = (maxWidth - Gap * (cols - 1)) / cols - 1.dp
        val full = maxWidth
        // A caption can take two lines: the tiles still line up.
        FlowRow(horizontalArrangement = Arrangement.spacedBy(Gap), verticalArrangement = Arrangement.spacedBy(Gap), itemVerticalAlignment = Alignment.Bottom) {
            for (ref in refs) tile(ref, if (ref.fn.type == "Boolean") w else full)
        }
    }
}

internal fun blockHint(block: Block, ref: ControlRef): String? = when {
    ref.fn.superProtected -> "Always on"
    block == Block.OFFLINE -> "Offline"
    block == Block.ROOM_LOCKED -> "Room locked"
    block == Block.ADMIN_ONLY -> "Admin only"
    block == Block.BLUETOOTH -> "Bluetooth"
    else -> null
}

/**
 * One control for the remote. Select toggles (a fan steps to its next level, a dimmer goes
 * off or full); left / right step a fan or dimmer; holding Select or the Menu key opens the
 * tile's menu. Same rules as the phone tile: blocked controls do nothing, protected ones ask
 * an admin first.
 */
@Composable
fun TvControlTile(
    repo: HomeRepository,
    s: HomeState,
    ref: ControlRef,
    width: Dp,
    caption: String? = null,
    requestProtected: (PendingProtected) -> Unit,
    modifier: Modifier = Modifier,
) {
    val sk = LocalSleek.current
    val fn = ref.fn
    val actual = s.value(ref.device.id, fn.code)
    // Left / right build up a value first, so a held key sends one command, not twenty.
    var draft by remember { mutableStateOf<JsonValue?>(null) }
    val value = draft ?: actual
    val on = Controls.isOn(fn, value)
    val block = s.block(ref)
    val usable = block == Block.NONE
    val kind = webKind(fn.name, fn.code)
    var menu by remember { mutableStateOf(false) }
    val select = remember { TvKeys.Select() }
    val source = remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val scale by animateFloatAsState(if (focused) 1.05f else 1f, label = "focus")

    fun request(v: JsonValue) {
        if (!usable) return
        if (fn.protected && s.isAdmin) requestProtected(PendingProtected(ref, v)) else repo.setValue(ref, v)
    }
    LaunchedEffect(draft) {
        val d = draft ?: return@LaunchedEffect
        delay(450)
        request(d)
        draft = null
    }

    val lit = on && !fn.protected
    val bg = when {
        !lit -> null
        sk.dark -> Brush.linearGradient(listOf(Color.White, Color.White))
        else -> Brush.linearGradient(listOf(kind.from, kind.to))
    }
    val fg = if (lit) (if (sk.dark) Tw.slate900 else Color.White) else sk.title

    Column(modifier.width(width)) {
        caption?.let {
            Text(it, fontSize = 14.sp, lineHeight = 18.sp, color = sk.muted, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp))
        }
        Box(
            Modifier.fillMaxWidth().height(172.dp).scale(scale).focusRing(focused, 26.dp)
                .onPreviewKeyEvent { e ->
                    val down = e.type == KeyEventType.KeyDown
                    when (e.key) {
                        Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> {
                            val act = if (down) select.down(e.nativeKeyEvent.repeatCount) else if (e.type == KeyEventType.KeyUp) select.up() else TvKeys.Act.NONE
                            when (act) {
                                TvKeys.Act.CLICK -> repo.primaryValue(ref)?.let(::request)
                                TvKeys.Act.MENU -> menu = true
                                TvKeys.Act.NONE -> Unit
                            }
                            true
                        }
                        Key.Menu -> { if (down) menu = true; true }
                        Key.DirectionLeft, Key.DirectionRight -> {
                            if (!down || !usable) return@onPreviewKeyEvent false
                            val next = TvStep.next(fn, value, if (e.key == Key.DirectionRight) 1 else -1) ?: return@onPreviewKeyEvent false
                            draft = next
                            true
                        }
                        else -> false
                    }
                }
                .pointerInput(ref.id) { detectTapGestures(onTap = { repo.primaryValue(ref)?.let(::request) }, onLongPress = { menu = true }) }
                .focusable(interactionSource = source)
                .then(if (bg != null) Modifier.clip(TileShape).background(bg) else Modifier.tileOff(sk))
                .alpha(if (usable || block == Block.APP_LOCKED || block == Block.SETUP) 1f else 0.55f)
                .padding(18.dp),
        ) {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.SpaceBetween) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        Modifier.size(52.dp).clip(Rounded2xl).background(if (lit) Color.White.copy(alpha = 0.25f) else if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate200.copy(alpha = 0.7f)),
                        contentAlignment = Alignment.Center,
                    ) { SIcon(if (fn.superProtected) Lucide.ShieldCheck else kind.icon(), 26.dp, if (lit) fg else if (sk.dark) Tw.slate300 else Tw.slate500) }
                    Spacer(Modifier.weight(1f))
                    if (s.isFavourite(ref)) FilledStar(20)
                }
                Spacer(Modifier.weight(1f))
                Text(fn.name, fontSize = 17.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = fg, maxLines = 3, overflow = TextOverflow.Ellipsis)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    val hint = blockHint(block, ref)
                    Text(
                        if (hint != null && !on) hint else WebLabels.valueLabel(fn, value) + (hint?.let { " · $it" } ?: ""),
                        fontSize = 16.sp, color = if (lit) fg.copy(alpha = 0.9f) else sk.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (fn.type != "Boolean" && focused && usable) Text("◀ ▶", fontSize = 15.sp, color = if (lit) fg.copy(alpha = 0.8f) else sk.faint)
                }
                if (fn.type != "Boolean") Level(fn.type == "Enum", fn, value, lit)
            }
            val scheduleCode = Schedules.target(ref.device, fn)?.code
            if (scheduleCode != null) {
                ScheduleBadge(s.schedules.count { it.deviceId == ref.device.id && it.code == scheduleCode }, Modifier.align(Alignment.BottomEnd))
            }
        }
    }
    if (menu) TileMenu(repo, s, ref, usable, ::request) { menu = false }
}

/** A thin bar for how far up a fan or dimmer is. */
@Composable
private fun Level(isEnum: Boolean, fn: com.chandrabindu.home.data.DeviceFunction, value: JsonValue?, lit: Boolean) {
    val frac = when {
        isEnum -> {
            val i = fn.range.indexOf(value?.string ?: "").coerceAtLeast(0)
            if (fn.range.size > 1) i.toFloat() / (fn.range.size - 1) else 0f
        }
        else -> {
            val low = fn.min ?: 0.0
            val high = maxOf(fn.max ?: 100.0, low + 1)
            (((value?.number ?: low) - low) / (high - low)).toFloat().coerceIn(0f, 1f)
        }
    }
    val sk = LocalSleek.current
    val track = if (lit) Color.Black.copy(alpha = 0.15f) else if (sk.dark) Color.White.copy(alpha = 0.12f) else Tw.slate200
    val fill = if (lit) (if (sk.dark) Tw.slate900 else Color.White) else Tw.brand500
    Box(Modifier.padding(top = 8.dp).fillMaxWidth().height(6.dp).clip(CircleShape).background(track)) {
        Box(Modifier.fillMaxWidth(frac).height(6.dp).clip(CircleShape).background(fill))
    }
}

/** Hold Select (or press Menu) on a tile: levels, schedule, favourite. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TileMenu(repo: HomeRepository, s: HomeState, ref: ControlRef, usable: Boolean, request: (JsonValue) -> Unit, onClose: () -> Unit) {
    val sk = LocalSleek.current
    val fn = ref.fn
    var scheduling by remember { mutableStateOf(false) }
    if (scheduling) {
        ScheduleSheet(repo, s, ref.device, fn) { scheduling = false; onClose() }
        return
    }
    val canSchedule = !ref.room.isBlocked && Schedules.target(ref.device, fn) != null
    ModalCard(onDismiss = onClose, maxWidth = 520) {
        Text(fn.name, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
        Text("${ref.device.name} · ${ref.room.name}", fontSize = 16.sp, color = sk.muted, modifier = Modifier.padding(top = 2.dp, bottom = 18.dp))
        if (fn.type == "Enum" && usable) {
            FlowRow(Modifier.padding(bottom = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                val current = s.value(ref.device.id, fn.code)?.string
                for (opt in fn.range) {
                    val label = WebLabels.enumLabel(opt, fn.unit)
                    if (opt == current) BtnPrimary(Modifier.tvInitialFocus(), onClick = { request(JsonValue.Str(opt)); onClose() }) { BtnText(label, 18) }
                    else BtnGhost(onClick = { request(JsonValue.Str(opt)); onClose() }) { BtnText(label, 18) }
                }
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (canSchedule) BtnGhost(Modifier.fillMaxWidth(), onClick = { scheduling = true }) { BtnIcon(Lucide.AlarmClock, 20.dp); BtnText("Schedule…", 18) }
            val fav = s.isFavourite(ref)
            BtnGhost(Modifier.fillMaxWidth(), onClick = { repo.toggleFavourite(ref); onClose() }) {
                BtnIcon(Lucide.Star, 20.dp)
                BtnText(if (fav) "Remove from favourites" else "Add to favourites", 18)
            }
            BtnGhost(Modifier.fillMaxWidth(), onClick = onClose) { BtnText("Close", 18) }
        }
    }
}
