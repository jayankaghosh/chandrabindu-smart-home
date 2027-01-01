package com.chandrabindu.home.ui.theatre

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.About
import com.chandrabindu.home.data.Block
import com.chandrabindu.home.data.ControlRef
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.Episode
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.JsonValue
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.TvLights
import com.chandrabindu.home.data.TvRoomPref
import com.chandrabindu.home.data.TvStep
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.WebLabels
import com.chandrabindu.home.ui.sleek.icon
import com.chandrabindu.home.ui.sleek.isTv
import com.chandrabindu.home.ui.sleek.webKind
import com.chandrabindu.home.ui.tv.SafeY
import com.chandrabindu.home.ui.tv.blockHint
import kotlin.math.max
import kotlin.math.min
import kotlinx.coroutines.delay

// The player's side panels, the same as the Vega app's PlayerPanels.tsx, on the TV and the phone. The film goes on beside them.

@Composable
internal fun BoxScope.SidePanel(title: String, small: String? = null, /** An X for a finger; a remote has Back. */ onClose: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    val tv = isTv()
    Column(
        Modifier.align(Alignment.CenterEnd).widthIn(max = 400.dp).fillMaxWidth().fillMaxHeight().background(PanelBg)
            // A tap beside the rows is not a tap on the film.
            .then(if (tv) Modifier else Modifier.pointerInput(Unit) { detectTapGestures { } }.safeDrawingPadding())
            .padding(start = if (tv) 18.dp else 12.dp, end = if (tv) 34.dp else 12.dp, top = if (tv) SafeY else 12.dp),
    ) {
        Row(Modifier.padding(start = 6.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(title, color = Color.White, fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.alignByBaseline().weight(1f, fill = onClose != null))
            small?.let { Text(it, color = Tw.slate400, fontSize = 16.sp, maxLines = 1, modifier = Modifier.alignByBaseline()) }
            onClose?.let { PlayerPress(20.dp, onClick = it) { SIcon(Lucide.X, 24.dp, Color.White, Modifier.semantics { contentDescription = "Close" }) } }
        }
        content()
    }
}

// Room at the sides for the focus ring, which the list would cut off.
private val ListPadding = PaddingValues(start = 6.dp, end = 6.dp, top = 4.dp, bottom = SafeY)

@Composable
private fun Rows(content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(ListPadding), content = content)

@Composable
private fun Section(text: String) = Text(text, color = Tw.slate400, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.height(34.dp).padding(start = 10.dp, top = 11.dp))

@Composable
private fun PanelNote(text: String) = Text(text, color = Tw.slate400, fontSize = 15.sp, modifier = Modifier.padding(10.dp))

/** One row. [on]: ticked or not, null for rows that aren't a choice. [sw]: an on/off switch at the end. */
@Composable
private fun PanelItem(
    label: String,
    modifier: Modifier = Modifier,
    small: String? = null,
    icon: ImageVector? = null,
    on: Boolean? = null,
    sw: Boolean? = null,
    /** A heading that opens and closes what is under it. */
    open: Boolean? = null,
    now: Boolean = false,
    dim: Boolean = false,
    left: (@Composable () -> Unit)? = null,
    onClick: () -> Unit,
) {
    val says = when {
        sw != null -> if (sw) "On" else "Off"
        open != null -> if (open) "Open" else "Closed"
        on == true -> "Chosen"
        else -> null
    }
    PlayerPress(14.dp, modifier.padding(vertical = 2.dp).then(if (says != null) Modifier.semantics { stateDescription = says } else Modifier), onClick) { focused ->
        Row(
            Modifier.fillMaxWidth().heightIn(min = 46.dp).clip(RoundedCornerShape(14.dp)).background(if (focused) Color.White.copy(alpha = 0.1f) else Color.Transparent)
                .alpha(if (dim) 0.45f else 1f).padding(horizontal = 12.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            left?.invoke()
            icon?.let { SIcon(it, 24.dp, Color.White) }
            on?.let { SIcon(Lucide.Check, 20.dp, if (it) Color.White else Color.Transparent) }
            Column(Modifier.weight(1f)) {
                Text(label, color = Color.White, fontSize = 18.sp, lineHeight = 22.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (now) Text("Playing now", color = Accent, fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold)
                else small?.let { Text(it, color = Tw.slate400, fontSize = 14.sp, lineHeight = 18.sp) }
            }
            sw?.let {
                Box(Modifier.size(46.dp, 26.dp).clip(CircleShape).background(if (it) Accent else Color(0xFF3A3A45)).padding(3.dp), contentAlignment = if (it) Alignment.CenterEnd else Alignment.CenterStart) {
                    Box(Modifier.size(20.dp).clip(CircleShape).background(Color.White))
                }
            }
            open?.let { SIcon(if (it) Lucide.ChevronUp else Lucide.ChevronDown, 22.dp, Tw.slate400) }
        }
    }
}

@Composable
internal fun BoxScope.SpeedPanel(speed: Float, onPick: (Float) -> Unit, onClose: (() -> Unit)? = null) = SidePanel("Speed", onClose = onClose) {
    val start = rememberKeyFocus()
    Rows {
        for (v in listOf(0.75f, 1f, 1.25f, 1.5f, 2f)) {
            PanelItem(if (v == 1f) "Normal" else speedText(v), if (v == speed) Modifier.focusRequester(start) else Modifier, on = v == speed) { onPick(v) }
        }
    }
}

@Composable
internal fun BoxScope.SoundPanel(audios: List<TrackPick>, onAudio: (TrackPick) -> Unit, subs: List<TrackPick>, onSubs: (TrackPick?) -> Unit, size: CueSize, onSize: (CueSize) -> Unit, onClose: (() -> Unit)? = null) =
    SidePanel("Audio and subtitles", onClose = onClose) {
        val start = rememberKeyFocus()
        val chosen = subs.indexOfFirst { it.selected }
        // Where it opened: a choice made here must not move the focus.
        val first = remember { chosen }
        Rows {
            if (audios.isNotEmpty()) Section("Audio")
            for (t in audios) PanelItem(t.label, on = t.selected) { onAudio(t) }
            Section("Subtitles")
            PanelItem("Off", if (first < 0) Modifier.focusRequester(start) else Modifier, on = chosen < 0) { onSubs(null) }
            subs.forEachIndexed { i, t -> PanelItem(t.label, if (i == first) Modifier.focusRequester(start) else Modifier, on = i == chosen) { onSubs(t) } }
            if (subs.isEmpty()) PanelNote("This film has no subtitles. Put a .srt file in its folder.")
            else {
                Section("Subtitle size")
                for (z in CueSize.entries) PanelItem(z.label, on = z == size) { onSize(z) }
            }
        }
    }

/** Words to read: in focus they are lit, so that the remote can go down the panel. */
@Composable
private fun Words(text: String, modifier: Modifier = Modifier, head: String = "") = PlayerPress(14.dp, modifier.padding(vertical = 2.dp), onClick = {}) { focused ->
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (focused) Color.White.copy(alpha = 0.1f) else Color.Transparent).padding(horizontal = 12.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (head.isNotEmpty()) Text(head, color = Tw.slate400, fontSize = 15.sp, lineHeight = 20.sp)
        if (text.isNotEmpty()) Text(text, color = Tw.slate300, fontSize = 16.sp, lineHeight = 22.sp)
    }
}

/** What the video at [path] is, who made it and who is in it, one part open at a time. */
@Composable
internal fun BoxScope.AboutPanel(repo: HomeRepository, path: String, onClose: (() -> Unit)? = null) {
    var about by remember(path) { mutableStateOf<About?>(null) }
    // Null while it loads.
    var note by remember(path) { mutableStateOf<String?>(null) }
    LaunchedEffect(path) {
        try {
            about = repo.drive.about(path)?.takeIf { !it.bare }
            note = About.NONE
        } catch (_: DriveException) {
            note = About.LOST
        }
    }
    SidePanel("About", onClose = onClose) {
        val a = about ?: return@SidePanel note.let { if (it != null) PanelNote(it) else Spinner(24.dp, Color.White, Modifier.padding(10.dp)) }
        val start = rememberKeyFocus()
        var open by remember { mutableStateOf<About.Part?>(a.parts.first()) }
        val list = rememberLazyListState()
        // The headings are all near the top, so the one pressed stays in view.
        LaunchedEffect(open) { list.scrollToItem(0) }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), list, contentPadding = ListPadding) {
            a.parts.forEachIndexed { i, part ->
                item(part.name) { PanelItem(part.name, if (i == 0) Modifier.focusRequester(start) else Modifier, open = part == open) { open = part.takeIf { it != open } } }
                if (part == open) when (part) {
                    About.Part.Story -> item { Words(a.description, head = a.madeLine) }
                    About.Part.Cast -> items(a.cast) { p ->
                        PanelItem(p.name, small = p.character, left = {
                            // The person's icon stays when there is no photo, or it doesn't load.
                            Box(Modifier.size(52.dp).clip(CircleShape).background(PicBg), contentAlignment = Alignment.Center) {
                                SIcon(Lucide.User, 26.dp, Tw.slate400)
                                p.photo?.let { Thumb(repo, it, Modifier.fillMaxSize()) }
                            }
                        }) {}
                    }
                    About.Part.Trivia -> items(a.trivia) { Words(it) }
                }
            }
        }
    }
}

@Composable
internal fun BoxScope.EpisodesPanel(repo: HomeRepository, series: Series, path: String, posMs: Long, durMs: Long, onClose: (() -> Unit)? = null, onPick: (Episode) -> Unit) {
    val saved = remember { repo.places.read().films }
    val seasons = remember { series.seasons }
    // A season's number, then its episodes.
    val items = remember { seasons.flatMap { n -> (if (seasons.size > 1) listOf(n) else emptyList()) + series.season(n) } }
    val at = remember { items.indexOfFirst { it is Episode && it.entry.path == path } }
    val start = rememberKeyFocus()
    var focused by remember { mutableStateOf(items.getOrNull(at) as? Episode) }
    SidePanel("Episodes", if (seasons.size > 1) series.title else Series.seasonLabel(seasons.first()), onClose) {
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), rememberLazyListState((at - 1).coerceAtLeast(0)), contentPadding = ListPadding) {
            items(items, key = { if (it is Episode) it.entry.path else "season-$it" }, contentType = { it is Episode }) { item ->
                if (item !is Episode) return@items Section(Series.seasonLabel(item as Int))
                val now = item.entry.path == path
                val (pos, dur) = (if (now) posMs to durMs else Resume.parse(saved[item.entry.path])) ?: (0L to 0L)
                val over = !now && Resume.watched(pos, dur)
                val part = if (over) 1f else if (dur > 0) (pos.toFloat() / dur).coerceIn(0f, 1f) else 0f
                Box(Modifier.height(78.dp).onFocusChanged { if (it.hasFocus) focused = item }, contentAlignment = Alignment.Center) {
                    PanelItem(
                        "${item.number}. ${item.label}", if (now) Modifier.focusRequester(start) else Modifier,
                        small = if (over) "Watched" else if (part > 0) "${Resume.minutesLeft(dur - pos)} min left" else null, now = now,
                        left = {
                            Box(Modifier.size(104.dp, 59.dp).clip(RoundedCornerShape(8.dp)).background(PicBg)) {
                                Thumb(repo, item.entry.path, Modifier.fillMaxSize())
                                Box(Modifier.align(Alignment.BottomStart).fillMaxWidth(part).height(4.dp).background(Accent))
                            }
                        },
                    ) { onPick(item) }
                }
            }
        }
        // The episode in focus: always this tall, so the list never moves.
        if (series.episodes.any { it.description != null }) {
            Text(
                focused?.description.orEmpty(), color = Tw.slate300, fontSize = 15.sp, lineHeight = 20.sp, maxLines = 6, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.height(120.dp + 12.dp + SafeY).padding(start = 10.dp, end = 10.dp, top = 12.dp, bottom = SafeY),
            )
        }
    }
}

/** This device's room, favourites from the others, and the routines. */
@Composable
internal fun BoxScope.LightsPanel(repo: HomeRepository, onClose: (() -> Unit)? = null) {
    val context = LocalContext.current
    val s by repo.state.collectAsState()
    var roomId by remember(s.hubId) { mutableStateOf(TvRoomPref.get(context, s.hubId)) }
    var choosing by remember { mutableStateOf(false) }
    if (choosing) {
        SidePanel(if (isTv()) "Which room is this TV in?" else "Which room are you in?", onClose = onClose) {
            val start = rememberKeyFocus()
            Rows {
                val rooms = TvLights.rooms(s)
                for (r in rooms) {
                    PanelItem(r.name, if (r == rooms.first()) Modifier.focusRequester(start) else Modifier, on = r.id == roomId) {
                        TvRoomPref.set(context, s.hubId, r.id)
                        roomId = r.id
                        choosing = false
                    }
                }
            }
        }
        return
    }
    val offer = TvLights.of(s, roomId)
    SidePanel("Lights", "without leaving the film", onClose) {
        val start = rememberKeyFocus()
        // The first row there is gets the focus.
        var placed = false
        fun first() = if (placed) Modifier else Modifier.focusRequester(start).also { placed = true }
        Rows {
            if (offer.room == null && TvLights.rooms(s).isNotEmpty()) PanelItem(if (isTv()) "Choose this TV's room" else "Choose your room", first(), small = "Its lights and fans will be here", icon = Lucide.House) { choosing = true }
            offer.room?.let { Section(it.name) }
            for (c in offer.here) key(c.id) { ControlItem(repo, s, c, null, first()) }
            if (offer.favourites.isNotEmpty()) Section("Favourites")
            for (c in offer.favourites) key(c.id) { ControlItem(repo, s, c, c.room.name, first()) }
            if (s.routines.isNotEmpty()) Section("Routines")
            for (r in s.routines) {
                val running = s.isPending("routine:${r.id}")
                PanelItem(r.name, first(), small = if (running) "Running" else s.routineResult[r.id], icon = Lucide.WandSparkles, dim = s.appLocked || s.setupIncomplete) { if (!running) repo.run(r) }
            }
            if (offer.room != null && offer.here.isEmpty() && offer.favourites.isEmpty() && s.routines.isEmpty()) PanelNote("Nothing to switch in this room.")
        }
    }
}

/** Select switches it, or steps a fan. Left and right set the level of a fan or dimmer, so there they don't close the panel. */
@Composable
private fun ControlItem(repo: HomeRepository, s: HomeState, ref: ControlRef, where: String?, modifier: Modifier) {
    val fn = ref.fn
    // Presses in a row build the level up first, so one command goes out.
    var draft by remember { mutableStateOf<JsonValue?>(null) }
    val value = draft ?: s.value(ref.device.id, fn.code)
    val block = s.block(ref)
    fun send() {
        draft?.let { repo.setValue(ref, it) }
        draft = null
    }
    LaunchedEffect(draft) {
        if (draft == null) return@LaunchedEffect
        delay(450)
        send()
    }
    // Closing the panel straight after a press still sends it.
    DisposableEffect(Unit) { onDispose { send() } }
    PanelItem(
        fn.name,
        modifier.onKeyEvent { e ->
            if (fn.type == "Boolean" || (e.key != Key.DirectionLeft && e.key != Key.DirectionRight)) return@onKeyEvent false
            if (e.type == KeyEventType.KeyDown && block == Block.NONE) TvStep.next(fn, value, if (e.key == Key.DirectionRight) 1 else -1)?.let { draft = it }
            true
        },
        small = listOfNotNull(blockHint(block, ref) ?: if (fn.type == "Boolean") null else WebLabels.valueLabel(fn, value), where).joinToString("  ·  ").ifEmpty { null },
        icon = webKind(fn.name, fn.code).icon(), sw = Controls.isOn(fn, value), dim = block != Block.NONE,
    ) {
        if (block != Block.NONE) return@PanelItem
        // A fan's steps wait like the arrow keys' do; a switch goes at once.
        if (fn.type == "Enum") {
            if (fn.range.isNotEmpty()) draft = JsonValue.Str(fn.range[(fn.range.indexOf(value?.string ?: "") + 1) % fn.range.size])
        } else {
            draft = null
            repo.primaryValue(ref)?.let { repo.setValue(ref, it) }
        }
    }
}
