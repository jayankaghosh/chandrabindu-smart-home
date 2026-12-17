package com.chandrabindu.home.ui.sleek

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Goodnight
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.JsonValue
import com.chandrabindu.home.data.Room
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

private val Night = Color(0xFF060912)
private val Lilac = Color(0xFFA5B4FC)
private val Mint = Color(0xFF34D399)

/** A quiet dial tick, mutable per device like the web's sleek-goodnight-sound. */
private class Tick(context: Context) {
    private val prefs = context.getSharedPreferences("ui", Context.MODE_PRIVATE)
    private val tone = runCatching { ToneGenerator(AudioManager.STREAM_SYSTEM, 25) }.getOrNull()
    var soundOn: Boolean = prefs.getString("sleek-goodnight-sound", "on") != "off"
        set(v) {
            field = v
            prefs.edit().putString("sleek-goodnight-sound", if (v) "on" else "off").apply()
        }

    fun play() {
        if (soundOn) tone?.startTone(ToneGenerator.TONE_PROP_BEEP, 12)
    }

    fun release() = tone?.release()
}

/** The calm bedtime walk round the house (SleekGoodnight.tsx): a full-screen dark overlay. */
@Composable
fun SleekGoodnight(repo: HomeRepository, s: HomeState, onClose: () -> Unit) {
    val context = LocalContext.current
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val tick = remember { Tick(context) }
    DisposableEffect(Unit) { onDispose { tick.release() } }
    BackHandler(onBack = onClose)
    DarkSystemBars()

    var cfg by remember { mutableStateOf<Goodnight.Config?>(null) }
    var idx by remember { mutableIntStateOf(0) }
    val confirmedAt = remember { mutableStateMapOf<String, Long>() }
    val unreachable = remember { mutableStateMapOf<String, List<String>>() }
    val excused = remember { mutableStateMapOf<String, Boolean>() }
    var checking by remember { mutableStateOf<String?>(null) }
    var finishedAt by remember { mutableStateOf<Long?>(null) }
    var soundOn by remember { mutableStateOf(tick.soundOn) }
    var spin by remember { mutableFloatStateOf(0f) }
    var ripple by remember { mutableIntStateOf(0) }

    val round = cfg?.let { Goodnight.round(s.rooms, it.order, it.skip) }.orEmpty()
    val room = round.getOrNull(min(idx, round.size - 1))
    fun checked(r: Room) = Goodnight.roomChecked(r, s.values, confirmedAt[r.id] != null, unreachable[r.id].orEmpty(), excused[r.id] == true)
    val checkedCount = round.count(::checked)
    fun time(ms: Long) = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(ms))

    fun step(dir: Int) {
        if (round.isEmpty()) return
        idx = (idx + dir + round.size) % round.size
        tick.play()
        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
    }

    /** Asks the room's panels directly; a locked room is shown from the live connection. */
    suspend fun recheck(r: Room) {
        ripple++
        if (r.isBlocked) {
            unreachable[r.id] = emptyList()
            confirmedAt[r.id] = System.currentTimeMillis()
            return
        }
        checking = r.id
        val devices = Goodnight.roundDevices(r)
        val answers = devices.map { d -> scope.async { d.name to repo.fetchFresh(d.id) } }.awaitAll()
        unreachable[r.id] = answers.filter { !it.second }.map { it.first }
        confirmedAt[r.id] = System.currentTimeMillis()
        if (checking == r.id) checking = null
    }

    fun turnOff(items: List<Goodnight.OnControl>, r: Room) {
        scope.launch {
            items.map { c ->
                scope.async {
                    s.findRef(c.deviceId, c.fn.code)?.let { repo.setValueNow(it, if (c.fn.type == "Boolean") JsonValue.Bool(false) else JsonValue.Str("0")) }
                }
            }.awaitAll()
            delay(900)
            recheck(r)
        }
    }

    LaunchedEffect(Unit) { cfg = repo.goodnightConfig() ?: Goodnight.Config() }
    LaunchedEffect(room?.id) {
        val r = room ?: return@LaunchedEffect
        val last = confirmedAt[r.id]
        if (last != null && System.currentTimeMillis() - last < 5_000) return@LaunchedEffect
        delay(450)
        recheck(r)
    }
    LaunchedEffect(checkedCount, round.size) {
        if (round.isNotEmpty() && checkedCount == round.size && finishedAt == null) {
            finishedAt = System.currentTimeMillis()
            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
            repo.goodnightFinished(Goodnight.onKeys(s.rooms, s.values))
        }
    }

    val breathe by rememberInfiniteTransition(label = "breathe").animateFloat(1f, 1.05f, infiniteRepeatable(tween(4_000), RepeatMode.Reverse), label = "b")

    Box(
        Modifier.fillMaxSize().background(Night)
            .background(Brush.radialGradient(listOf(Color(0xFF4F46E5).copy(alpha = 0.18f), Color.Transparent), center = Offset(540f, 0f), radius = 1100f))
            .pointerInput(Unit) { },
    ) {
        Column(
            Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Row(Modifier.widthIn(max = 460.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                SIcon(Lucide.Moon, 20.dp, Lilac)
                Text("  Goodnight", fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = Tw.slate100, modifier = Modifier.weight(1f))
                NightIcon(if (soundOn) Lucide.Volume2 else Lucide.VolumeX, if (soundOn) "Mute the dial" else "Unmute the dial") { soundOn = !soundOn; tick.soundOn = soundOn }
                NightIcon(Lucide.X, "Close", onClick = onClose)
            }
            cfg?.let { c ->
                val (lead, lines) = Goodnight.summary(c.lastCheck, c.changes, s.rooms, s.values, s.live) { time(it.toLong()) }
                Column(
                    Modifier.widthIn(max = 460.dp).fillMaxWidth().padding(top = 16.dp).clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.04f))
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(lead, fontSize = 14.sp, color = Tw.slate300)
                    for (l in lines.take(6)) Text(l, fontSize = 14.sp, color = Tw.slate400)
                    if (lines.size > 6) Text("and ${lines.size - 6} more", fontSize = 14.sp, color = Tw.slate400)
                }
            }
            when {
                cfg == null -> Box(Modifier.padding(top = 120.dp)) { Spinner(24.dp, Tw.slate500) }
                round.isEmpty() -> Text(
                    "No rooms to check. Choose them in Settings, Goodnight round.", color = Tw.slate400, textAlign = TextAlign.Center,
                    modifier = Modifier.padding(top = 64.dp),
                )
                finishedAt != null -> Column(Modifier.padding(vertical = 64.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Box(Modifier.size(112.dp).scale(breathe).clip(CircleShape).background(Color(0xFF818CF8).copy(alpha = 0.1f)), contentAlignment = Alignment.Center) {
                        SIcon(Lucide.Moon, 44.dp, Color(0xFFC7D2FE))
                    }
                    Text("The house is asleep.", fontSize = 24.sp, fontWeight = FontWeight.SemiBold, color = Tw.slate100)
                    Text("Every room checked at ${time(finishedAt!!)}.", color = Tw.slate400)
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 8.dp)) {
                        NightButton("Go round again", Color.White.copy(alpha = 0.06f), onClick = {
                            confirmedAt.clear(); unreachable.clear(); excused.clear(); finishedAt = null; idx = 0
                        })
                        NightButton("Done", Tw.indigo500.copy(alpha = 0.8f), onClose)
                    }
                }
                else -> {
                    Text("$checkedCount OF ${round.size} ROOMS CHECKED", fontSize = 12.sp, fontWeight = FontWeight.Medium, letterSpacing = 1.5.sp, color = Tw.slate500, modifier = Modifier.padding(top = 20.dp))
                    Dial(round, idx, ::checked, spin, ripple, breathe, room, s, checking, unreachable, onSpin = { spin += it }, onStep = ::step) {
                        room?.let { scope.launch { recheck(it) } }
                    }
                    room?.let { RoomDetails(it, s, unreachable[it.id].orEmpty(), excused[it.id] == true, confirmedAt[it.id], checking == it.id, ::time, { excused[it.id] = true }) { items -> turnOff(items, it) } }
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 16.dp)) {
                        NightIcon(Lucide.ChevronLeft, "Previous room", big = true) { step(-1) }
                        Row(
                            Modifier.heightIn(min = 48.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.05f)).pressable { room?.let { scope.launch { recheck(it) } } }
                                .padding(horizontal = 20.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            if (checking != null && checking == room?.id) Spinner(16.dp, Tw.slate300) else SIcon(Lucide.RefreshCw, 16.dp, Tw.slate300)
                            Text("Check again", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = Tw.slate300)
                        }
                        NightIcon(Lucide.ChevronRight, "Next room", big = true) { step(1) }
                    }
                }
            }
            Spacer(Modifier.size(40.dp))
        }
    }
}

@Composable
private fun Dial(
    round: List<Room>, idx: Int, checked: (Room) -> Boolean, spin: Float, ripple: Int, breathe: Float, room: Room?, s: HomeState,
    checking: String?, unreachable: Map<String, List<String>>, onSpin: (Float) -> Unit, onStep: (Int) -> Unit, onTapCentre: () -> Unit,
) {
    val count = maxOf(round.size, 1)
    var acc by remember { mutableFloatStateOf(0f) }
    val marker by animateFloatAsState(idx * 360f / count, tween(300), label = "marker")
    val rippleT by animateFloatAsState(if (ripple % 2 == 0) 1f else 0.999f, tween(1_600), label = "ripple")
    Box(
        Modifier.padding(top = 16.dp).size(280.dp).semantics { contentDescription = "Rooms, ${room?.name ?: ""}" }
            .pointerInput(round.size) {
                var last: Float? = null
                detectDragGestures(onDragStart = { last = null; acc = 0f }, onDragEnd = { last = null }) { change, _ ->
                    val c = Offset(size.width / 2f, size.height / 2f)
                    val p = change.position - c
                    val a = Math.toDegrees(atan2(p.y, p.x).toDouble()).toFloat()
                    val prev = last
                    last = a
                    if (prev == null) return@detectDragGestures
                    var d = a - prev
                    if (d > 180) d -= 360
                    if (d < -180) d += 360
                    acc += d
                    onSpin(d)
                    val stepDeg = if (round.isEmpty()) 40f else min(360f / round.size, 40f)
                    while (acc >= stepDeg) { acc -= stepDeg; onStep(1) }
                    while (acc <= -stepDeg) { acc += stepDeg; onStep(-1) }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val c = Offset(size.width / 2, size.height / 2)
            val u = size.width / 280f
            round.forEachIndexed { i, r ->
                val a = Math.toRadians(i * 360.0 / count - 90)
                val current = i == idx
                val color = when {
                    checked(r) -> Mint.copy(alpha = 0.75f)
                    current -> Lilac.copy(alpha = 0.9f)
                    else -> Tw.slate500.copy(alpha = 0.45f)
                }
                drawCircle(color, (if (current) 6f else 4.5f) * u, c + Offset((118 * u * cos(a)).toFloat(), (118 * u * sin(a)).toFloat()))
            }
            for (i in 0 until 36) {
                val a = Math.toRadians(i * 10.0 + spin)
                val outer = if (i % 3 == 0) 104f else 101f
                drawLine(
                    Tw.slate400.copy(alpha = 0.25f),
                    c + Offset((96 * u * cos(a)).toFloat(), (96 * u * sin(a)).toFloat()),
                    c + Offset((outer * u * cos(a)).toFloat(), (outer * u * sin(a)).toFloat()),
                    strokeWidth = (if (i % 3 == 0) 2f else 1f) * u, cap = StrokeCap.Round,
                )
            }
            val m = Math.toRadians(marker - 90.0)
            drawCircle(Lilac.copy(alpha = 0.9f), 3f * u, c + Offset((84 * u * cos(m)).toFloat(), (84 * u * sin(m)).toFloat()))
            val t = if (ripple == 0) 1f else rippleT
            drawCircle(Lilac.copy(alpha = 0.5f * 0.35f * (1 - t).coerceIn(0f, 1f) * 2), 80 * u * (0.55f + 0.7f * t), c, style = Stroke(1f * u))
        }
        val on = room?.let { Goodnight.onIn(it, s.values) }.orEmpty()
        val lost = room?.let { unreachable[it.id] }.orEmpty()
        val done = room?.let(checked) == true
        Column(
            Modifier.size(152.dp).scale(breathe).clip(CircleShape).background(if (done) Mint.copy(alpha = 0.08f) else Color.White.copy(alpha = 0.04f))
                .pressable(onClick = onTapCentre),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
        ) {
            Text(room?.name.orEmpty(), fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = Tw.slate100, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 12.dp))
            Text(
                when {
                    checking == room?.id -> "Asking…"
                    done -> "✓ All off"
                    on.isNotEmpty() -> "${on.size} on"
                    lost.isNotEmpty() -> "Not sure"
                    else -> " "
                },
                fontSize = 14.sp,
                color = when {
                    checking == room?.id -> Tw.slate400
                    done -> Color(0xFF6EE7B7).copy(alpha = 0.9f)
                    on.isNotEmpty() -> Tw.amber300.copy(alpha = 0.9f)
                    else -> Tw.slate400
                },
            )
        }
    }
}

@Composable
private fun RoomDetails(
    room: Room, s: HomeState, lost: List<String>, leftAlone: Boolean, confirmed: Long?, checking: Boolean, time: (Long) -> String,
    leaveIt: () -> Unit, turnOff: (List<Goodnight.OnControl>) -> Unit,
) {
    val on = Goodnight.onIn(room, s.values)
    val accessible = !room.isBlocked
    Column(Modifier.widthIn(max = 460.dp).fillMaxWidth().padding(top = 24.dp).heightIn(min = 120.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (!accessible) Text("🔒 Locked room: shown from the live connection${if (on.isEmpty()) "." else ". Unlock it to switch things off."}", fontSize = 14.sp, color = Tw.slate400)
        if (lost.isNotEmpty()) {
            Row(verticalAlignment = Alignment.Top) {
                Text("Couldn't reach ${lost.joinToString()}. Tap the room to try again.", fontSize = 14.sp, color = Tw.slate400, modifier = Modifier.weight(1f))
                if (!leftAlone) NightButton("Leave it tonight", Color.White.copy(alpha = 0.06f), leaveIt, small = true)
            }
        }
        for (c in on) {
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.White.copy(alpha = 0.04f)).padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(c.name, color = Tw.slate200, modifier = Modifier.weight(1f))
                if (accessible) NightButton("Turn off", Color.White.copy(alpha = 0.08f), { turnOff(listOf(c)) }, small = true, icon = Lucide.Power)
            }
        }
        if (on.size > 1 && accessible) NightButton("Turn everything off in ${room.name}", Color.White.copy(alpha = 0.06f), { turnOff(on) }, fill = true)
        if (!checking && confirmed != null && on.isEmpty() && lost.isEmpty() && accessible) {
            Text("Confirmed by the switches at ${time(confirmed)}.", fontSize = 14.sp, color = Tw.slate500, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun NightIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, big: Boolean = false, onClick: () -> Unit) {
    Box(
        Modifier.size(if (big) 48.dp else 40.dp).clip(CircleShape).background(if (big) Color.White.copy(alpha = 0.05f) else Color.Transparent)
            .pressable(onClick = onClick).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) { SIcon(icon, if (big) 20.dp else 18.dp, if (big) Tw.slate300 else Tw.slate400) }
}

@Composable
private fun NightButton(
    text: String, bg: Color, onClick: () -> Unit, small: Boolean = false, fill: Boolean = false,
    icon: androidx.compose.ui.graphics.vector.ImageVector? = null,
) {
    Row(
        (if (fill) Modifier.fillMaxWidth() else Modifier).clip(RoundedCornerShape(if (small) 12.dp else 16.dp)).background(bg).pressable(onClick = onClick)
            .padding(horizontal = if (small) 12.dp else 20.dp, vertical = if (small) 6.dp else 12.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically,
    ) {
        icon?.let { SIcon(it, 14.dp, Tw.slate100) }
        Text(text, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = Tw.slate100)
    }
}
