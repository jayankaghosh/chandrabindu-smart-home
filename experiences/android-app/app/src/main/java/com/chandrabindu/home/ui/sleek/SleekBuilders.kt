package com.chandrabindu.home.ui.sleek

import android.app.TimePickerDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Act
import com.chandrabindu.home.data.Cond
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.DeviceFunction
import com.chandrabindu.home.data.Favourite
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.JsonValue
import com.chandrabindu.home.data.Point
import com.chandrabindu.home.data.Room
import com.chandrabindu.home.data.RoutineDef
import com.chandrabindu.home.data.Rule
import com.chandrabindu.home.data.RuleKind
import com.chandrabindu.home.data.RuleText
import com.chandrabindu.home.data.RulesStore
import com.chandrabindu.home.data.SwitchGroup
import com.chandrabindu.home.data.actionable
import com.chandrabindu.home.data.defaultValue
import com.chandrabindu.home.data.put
import com.chandrabindu.home.data.usableRooms
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

// The Edit Mode builders (SleekActionPicker, SleekRoutineBuilder, SleekAutomationBuilder,
// the switch-group editor). Modal sheets, like the web's: never nav-stack screens.

/**
 * Room → device → control → value picker shared by every builder. Never offers protected,
 * super-protected or panel-lock controls, nor Bluetooth devices.
 */
@Composable
fun ActionPicker(
    rooms: List<Room>,
    initial: Act.Device? = null,
    addLabel: String = "Add action",
    showDelay: Boolean = false,
    showValue: Boolean = true,
    booleansOnly: Boolean = false,
    onAdd: (Act.Device) -> Unit,
) {
    val usable = remember(rooms, booleansOnly) {
        usableRooms(rooms).mapNotNull { r ->
            if (!booleansOnly) return@mapNotNull r
            val ds = r.devices.filter { d -> d.functions.any { actionable(it) && it.type == "Boolean" } }
            if (ds.isEmpty()) null else r.copy(devices = ds)
        }
    }
    val fnsOf = { d: com.chandrabindu.home.data.UiDevice? -> d?.functions?.filter { actionable(it) && (!booleansOnly || it.type == "Boolean") }.orEmpty() }
    val startRoom = initial?.let { i -> usable.firstOrNull { r -> r.devices.any { it.id == i.deviceId } } } ?: usable.firstOrNull()
    val startDevice = startRoom?.devices?.firstOrNull { it.id == initial?.deviceId } ?: startRoom?.devices?.firstOrNull()
    val startFn = fnsOf(startDevice).firstOrNull { it.code == initial?.code } ?: fnsOf(startDevice).firstOrNull()
    var roomId by remember { mutableStateOf(startRoom?.id) }
    var deviceId by remember { mutableStateOf(startDevice?.id) }
    var code by remember { mutableStateOf(startFn?.code) }
    var value by remember { mutableStateOf(initial?.value ?: defaultValue(startFn)) }
    var delay by remember { mutableStateOf((initial?.delayMs ?: 0).toString()) }

    if (usable.isEmpty()) return Note("No controllable devices to add.")
    val room = usable.firstOrNull { it.id == roomId }
    val device = room?.devices?.firstOrNull { it.id == deviceId }
    val fns = fnsOf(device)
    val fn = fns.firstOrNull { it.code == code }
    fun select(f: DeviceFunction?) {
        code = f?.code
        value = defaultValue(f)
    }
    Column(Modifier.fillMaxWidth().glass(LocalSleek.current, Rounded2xl).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Picker("Room", usable.map { it.id to it.name }, roomId) { id ->
            roomId = id
            val d = usable.firstOrNull { it.id == id }?.devices?.firstOrNull()
            deviceId = d?.id
            select(fnsOf(d).firstOrNull())
        }
        Picker("Device", room?.devices.orEmpty().map { it.id to it.name }, deviceId) { id ->
            deviceId = id
            select(fnsOf(room?.devices?.firstOrNull { it.id == id }).firstOrNull())
        }
        Picker("Control", fns.map { it.code to it.name }, code) { c -> select(fns.firstOrNull { it.code == c }) }
        if (showValue && fn != null) ValueEditor(fn, value) { value = it }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            if (showDelay) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    SIcon(Lucide.Clock, 14.dp, LocalSleek.current.faint)
                    GlassField(delay, { v -> delay = v.filter(Char::isDigit).take(6) }, "0", Modifier.width(80.dp), keyboardType = KeyboardType.Number)
                    Text("ms", fontSize = 12.sp, color = LocalSleek.current.faint)
                }
            }
            BtnPrimary(Modifier.weight(1f), enabled = code != null && deviceId != null, onClick = {
                onAdd(Act.Device(deviceId!!, code!!, value, if (showDelay) delay.toIntOrNull()?.coerceAtLeast(0) ?: 0 else null))
            }) { BtnIcon(Lucide.Plus); BtnText(addLabel) }
        }
    }
}

/** Boolean → On/Off, Enum → one button per option, Integer → slider with a live label. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ValueEditor(fn: DeviceFunction, value: JsonValue, onChange: (JsonValue) -> Unit) {
    val sk = LocalSleek.current
    @Composable
    fun choice(label: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
        Text(
            label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
            color = if (selected) (if (sk.dark) Tw.slate900 else Color.White) else if (sk.dark) Tw.slate300 else Tw.slate600,
            modifier = modifier.heightIn(min = 44.dp).pressable(onClick = onClick)
                .background(if (selected) (if (sk.dark) Color.White else Tw.brand500) else sk.chipBg, RoundedXl)
                .then(if (selected) Modifier else Modifier.border(1.dp, sk.glassBorder, RoundedXl))
                .padding(horizontal = 14.dp, vertical = 12.dp),
        )
    }
    when (fn.type) {
        "Boolean" -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            choice("On", value.bool == true, Modifier.weight(1f)) { onChange(JsonValue.Bool(true)) }
            choice("Off", value.bool == false, Modifier.weight(1f)) { onChange(JsonValue.Bool(false)) }
        }
        "Enum" -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (o in fn.range) choice(Controls.enumLabel(o, fn), value.string == o, Modifier.widthIn(min = 64.dp)) { onChange(JsonValue.Str(o)) }
        }
        else -> {
            val lo = fn.min ?: 0.0
            val hi = maxOf(fn.max ?: 100.0, lo + 1)
            val step = fn.step?.takeIf { it > 0 } ?: 1.0
            Row(verticalAlignment = Alignment.CenterVertically) {
                Slider(
                    value = (value.number ?: lo).toFloat(), valueRange = lo.toFloat()..hi.toFloat(),
                    onValueChange = { onChange(JsonValue.Num((it / step).roundToInt() * step)) },
                    colors = SliderDefaults.colors(thumbColor = if (sk.dark) Color.White else Tw.brand500, activeTrackColor = if (sk.dark) Color.White else Tw.brand500),
                    modifier = Modifier.weight(1f),
                )
                Text("${(value.number ?: lo).toInt()}", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = sk.title, modifier = Modifier.widthIn(min = 44.dp), textAlign = TextAlign.End)
            }
        }
    }
}

/** A clause in an IF or THEN list, with edit and remove. */
@Composable
fun ClauseRow(text: String, editing: Boolean, onEdit: (() -> Unit)?, onRemove: () -> Unit) {
    val sk = LocalSleek.current
    Row(
        Modifier.fillMaxWidth().glass(sk, Rounded2xl, if (editing) Tw.brand500.copy(alpha = 0.12f) else if (sk.dark) sk.glassBg else Color.White.copy(alpha = 0.5f))
            .padding(start = 14.dp, end = 6.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, fontSize = 14.sp, color = sk.text, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        onEdit?.let { IconBtn(Lucide.Pencil, "Edit", onClick = it) }
        IconBtn(Lucide.X, "Remove", onClick = onRemove)
    }
}

@Composable
private fun TimeField(hhmm: String, onChange: (String) -> Unit) {
    val context = LocalContext.current
    val (h, m) = hhmm.split(":").let { (it.getOrNull(0)?.toIntOrNull() ?: 18) to (it.getOrNull(1)?.toIntOrNull() ?: 0) }
    Row(
        Modifier.glass(LocalSleek.current, RoundedXl).pressable {
            TimePickerDialog(context, { _, hh, mm -> onChange("%02d:%02d".format(hh, mm)) }, h, m, true).show()
        }.padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        SIcon(Lucide.Clock, 15.dp, LocalSleek.current.muted)
        Text(hhmm, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Monospace, color = LocalSleek.current.title)
    }
}

/** ± minutes from sunrise/sunset, 5 at a time. */
@Composable
private fun OffsetStepper(value: Int, onChange: (Int) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        IconBtn(Lucide.ChevronLeft, "5 minutes earlier") { onChange((value - 5).coerceAtLeast(-720)) }
        Text(
            if (value == 0) "Exactly" else if (value > 0) "$value min after" else "${-value} min before",
            fontSize = 14.sp, color = LocalSleek.current.title, textAlign = TextAlign.Center, modifier = Modifier.widthIn(min = 110.dp),
        )
        IconBtn(Lucide.ChevronRight, "5 minutes later") { onChange((value + 5).coerceAtMost(720)) }
    }
}

@Composable
private fun PointEditor(label: String, point: Point, onChange: (Point) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        FieldLabel(label)
        Segments(
            listOf("time" to "A time", "sunset" to "Sunset", "sunrise" to "Sunrise"),
            if (point is Point.Sun) point.event else "time",
        ) { v ->
            onChange(if (v == "time") (point as? Point.Time ?: Point.Time("18:00")) else Point.Sun(v, (point as? Point.Sun)?.offsetMin ?: 0))
        }
        when (point) {
            is Point.Time -> TimeField(point.time) { onChange(Point.Time(it)) }
            is Point.Sun -> OffsetStepper(point.offsetMin) { onChange(point.copy(offsetMin = it)) }
        }
    }
}

private enum class CondKind(val label: String) { DEVICE("Device"), TIME("Time"), SUN("Sun"), GROUP("All / any"), WINDOW("Time window") }

private fun kindOf(c: Cond) = when (c) {
    is Cond.Device -> CondKind.DEVICE
    is Cond.Time -> CondKind.TIME
    is Cond.Sun -> CondKind.SUN
    is Cond.Group -> CondKind.GROUP
    is Cond.Window -> CondKind.WINDOW
}

/** Composes one IF clause of the chosen kind. */
@Composable
private fun ConditionComposer(kind: CondKind, rooms: List<Room>, initial: Cond?, onAdd: (Cond) -> Unit) {
    val addLabel = if (initial != null) "Update condition" else "Add condition"
    var time by remember { mutableStateOf((initial as? Cond.Time)?.time ?: "18:00") }
    var sunEvent by remember { mutableStateOf((initial as? Cond.Sun)?.event ?: "sunset") }
    var sunOffset by remember { mutableStateOf((initial as? Cond.Sun)?.offsetMin ?: 0) }
    val g = initial as? Cond.Group
    var scope by remember { mutableStateOf(g?.scope ?: "house") }
    var gKind by remember { mutableStateOf(g?.kind ?: "lights") }
    var gState by remember { mutableStateOf(g?.state ?: "allOff") }
    val w = initial as? Cond.Window
    var from by remember { mutableStateOf(w?.from ?: Point.Sun("sunset")) }
    var to by remember { mutableStateOf(w?.to ?: Point.Sun("sunrise")) }

    if (kind == CondKind.DEVICE) {
        val d = initial as? Cond.Device
        return ActionPicker(rooms, d?.let { Act.Device(it.deviceId, it.code, it.value) }, addLabel) { a -> onAdd(Cond.Device(a.deviceId, a.code, a.value)) }
    }
    Column(Modifier.fillMaxWidth().glass(LocalSleek.current, Rounded2xl).padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        when (kind) {
            CondKind.TIME -> TimeField(time) { time = it }
            CondKind.SUN -> {
                Segments(listOf("sunrise" to "Sunrise", "sunset" to "Sunset"), sunEvent) { sunEvent = it }
                OffsetStepper(sunOffset) { sunOffset = it }
            }
            CondKind.GROUP -> {
                Segments(listOf("allOff" to "All", "anyOn" to "Any"), gState) { gState = it }
                Segments(listOf("lights" to "lights", "switches" to "switches"), gKind) { gKind = it }
                Picker("In", listOf("house" to "the whole house") + rooms.map { it.id to it.name }, scope) { scope = it }
                Note(if (gState == "allOff") "are off" else "is on")
            }
            CondKind.WINDOW -> {
                PointEditor("Between", from) { from = it }
                PointEditor("and", to) { to = it }
            }
            CondKind.DEVICE -> Unit
        }
        BtnPrimary(Modifier.fillMaxWidth(), onClick = {
            onAdd(
                when (kind) {
                    CondKind.TIME -> Cond.Time(time)
                    CondKind.SUN -> Cond.Sun(sunEvent, sunOffset)
                    CondKind.GROUP -> Cond.Group(scope, gKind, gState)
                    else -> Cond.Window(from, to)
                },
            )
        }) { BtnIcon(Lucide.Plus); BtnText(addLabel) }
    }
}

@Composable
private fun Heading(text: String, tint: Color) {
    Text(text.uppercase(), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.6.sp, color = tint)
}

/** IF/THEN builder for automations and shortcuts (SleekAutomationBuilder.tsx). */
@Composable
fun RuleBuilderSheet(store: RulesStore, s: HomeState, start: Rule, routines: List<RoutineDef>, onClose: () -> Unit) {
    val sk = LocalSleek.current
    var rule by remember { mutableStateOf(start) }
    var editingCond by remember { mutableStateOf<Int?>(null) }
    var editingAct by remember { mutableStateOf<Int?>(null) }
    val kinds = if (rule.kind == RuleKind.AUTOMATION) listOf(CondKind.DEVICE, CondKind.TIME, CondKind.SUN) else listOf(CondKind.DEVICE, CondKind.GROUP, CondKind.WINDOW)
    var condKind by remember { mutableStateOf(CondKind.DEVICE) }
    var actRoutine by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val text = RuleText(s.rooms, routines)
    val noun = rule.kind.noun
    val title = when {
        start.id != null -> "Edit $noun"
        start.name.startsWith("Copy of ") -> "Duplicate $noun"
        else -> "New $noun"
    }

    FormSheet(
        title, onClose, maxWidth = 640,
        footer = {
            ErrorNote(error)
            SheetFooter(if (start.id != null) "Save changes" else "Save $noun", saving, onCancel = onClose) {
                rule.problem?.let { error = it; return@SheetFooter }
                saving = true
                error = null
                scope.launch {
                    error = store.saveRule(rule)
                    saving = false
                    if (error == null) onClose()
                }
            }
        },
    ) {
        FieldLabel(if (rule.kind == RuleKind.SHORTCUT) "Shortcut name" else "Automation name")
        GlassField(rule.name, { rule = rule.copy(name = it) }, if (rule.kind == RuleKind.SHORTCUT) "e.g. Welcome home" else "e.g. Evening lights", Modifier.fillMaxWidth())
        if (rule.kind == RuleKind.SHORTCUT) {
            Column(Modifier.glass(sk, Rounded2xl).padding(14.dp)) {
                ToggleRow("Accessible via API", rule.apiEnabled, sub = "Run it from a URL with the shortcut token, e.g. from a phone automation.", accent = Tw.emerald500) {
                    rule = rule.copy(apiEnabled = it)
                }
            }
        }

        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(top = 8.dp)) {
            Heading("If", if (sk.dark) Tw.brand400 else Tw.brand600)
            Segments(listOf("all" to "match all", "any" to "match any"), rule.match, Modifier.weight(1f)) { rule = rule.copy(match = it) }
        }
        if (rule.conditions.isEmpty() && rule.kind == RuleKind.SHORTCUT) Note("No conditions: it runs every time it's triggered.")
        rule.conditions.forEachIndexed { i, c ->
            ClauseRow(text.describe(c), editingCond == i, onEdit = { condKind = kindOf(c); editingCond = i }) {
                rule = rule.copy(conditions = rule.conditions.filterIndexed { j, _ -> j != i })
                editingCond = null
            }
        }
        Segments(kinds.map { it to it.label }, condKind) { condKind = it; editingCond = null }
        key(condKind, editingCond) {
            ConditionComposer(condKind, s.rooms, editingCond?.let { rule.conditions.getOrNull(it) }) { c ->
                rule = rule.copy(conditions = rule.conditions.put(c, editingCond))
                editingCond = null
            }
        }

        Heading("Then", if (sk.dark) Tw.emerald400 else Tw.emerald600)
        rule.actions.forEachIndexed { i, a ->
            ClauseRow(text.describe(a), editingAct == i, onEdit = { actRoutine = a is Act.Routine; editingAct = i }) {
                rule = rule.copy(actions = rule.actions.filterIndexed { j, _ -> j != i })
                editingAct = null
            }
        }
        Segments(listOf(false to "Device", true to "Routine"), actRoutine) { actRoutine = it; editingAct = null }
        key(actRoutine, editingAct) {
            val editingItem = editingAct?.let { rule.actions.getOrNull(it) }
            val label = if (editingAct != null) "Update action" else "Add action"
            if (!actRoutine) {
                ActionPicker(s.rooms, editingItem as? Act.Device, label) { a ->
                    rule = rule.copy(actions = rule.actions.put(a.copy(delayMs = null), editingAct))
                    editingAct = null
                }
            } else {
                RoutineChooser(routines, (editingItem as? Act.Routine)?.routineId, label) { id ->
                    rule = rule.copy(actions = rule.actions.put(Act.Routine(id), editingAct))
                    editingAct = null
                }
            }
        }
    }
}

/** THEN "run a routine" composer. */
@Composable
private fun RoutineChooser(routines: List<RoutineDef>, initial: String?, label: String, onAdd: (String) -> Unit) {
    var pick by remember { mutableStateOf(initial ?: routines.firstOrNull()?.id) }
    if (routines.isEmpty()) return Note("No routines yet. Create one under Routines first.")
    Column(Modifier.fillMaxWidth().glass(LocalSleek.current, Rounded2xl).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Picker("Routine", routines.map { it.id to it.name }, pick) { pick = it }
        BtnPrimary(Modifier.fillMaxWidth(), enabled = pick != null, onClick = { pick?.let(onAdd) }) { BtnIcon(Lucide.Plus); BtnText(label) }
    }
}

/** Named list of actions with optional delays (SleekRoutineBuilder.tsx). */
@Composable
fun RoutineBuilderSheet(store: RulesStore, s: HomeState, start: RoutineDef?, duplicate: Boolean, onClose: () -> Unit) {
    var name by remember { mutableStateOf(if (duplicate && start != null) "Copy of ${start.name}" else start?.name ?: "") }
    val actions = remember { mutableStateListOf<Act.Device>().apply { start?.actions?.let { addAll(it) } } }
    var editing by remember { mutableStateOf<Int?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val text = RuleText(s.rooms, emptyList())
    val isEdit = start != null && !duplicate
    FormSheet(
        if (isEdit) "Edit routine" else if (duplicate) "Duplicate routine" else "New routine", onClose, maxWidth = 600,
        footer = {
            ErrorNote(error)
            SheetFooter(if (isEdit) "Save changes" else "Save routine", saving, onCancel = onClose) {
                saving = true
                error = null
                scope.launch {
                    error = store.saveRoutine(if (isEdit) start?.id else null, name, actions.toList())
                    saving = false
                    if (error == null) onClose()
                }
            }
        },
    ) {
        FieldLabel("Routine name")
        GlassField(name, { name = it }, "e.g. Movie night", Modifier.fillMaxWidth())
        FieldLabel("Actions")
        if (actions.isEmpty()) Note("Add the switches this routine sets, in order. A delay waits before that step.")
        actions.forEachIndexed { i, a ->
            ClauseRow(text.describe(a), editing == i, onEdit = { editing = i }) {
                actions.removeAt(i)
                editing = null
            }
        }
        key(editing) {
            ActionPicker(s.rooms, editing?.let { actions.getOrNull(it) }, if (editing != null) "Update action" else "Add action", showDelay = true) { a ->
                val i = editing
                if (i != null && i in actions.indices) actions[i] = a else actions.add(a)
                editing = null
            }
        }
    }
}

/** Switches kept in sync (SleekSwitchGroups.tsx editor): name plus at least two Boolean members. */
@Composable
fun GroupEditorSheet(store: RulesStore, s: HomeState, start: SwitchGroup?, duplicate: Boolean, onClose: () -> Unit) {
    var name by remember { mutableStateOf(if (duplicate && start != null) "Copy of ${start.name}" else start?.name ?: "") }
    val members = remember { mutableStateListOf<Favourite>().apply { start?.members?.let { addAll(it) } } }
    var editing by remember { mutableStateOf<Int?>(null) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val isEdit = start != null && !duplicate
    fun label(m: Favourite) = s.findRef(m.deviceId, m.code)?.let { "${it.fn.name} · ${it.device.name} · ${it.room.name}" } ?: "A missing switch"
    FormSheet(
        if (isEdit) "Edit switch group" else if (duplicate) "Duplicate switch group" else "New switch group", onClose,
        footer = {
            ErrorNote(error)
            SheetFooter(if (isEdit) "Save changes" else "Save group", saving, onCancel = onClose) {
                saving = true
                error = null
                scope.launch {
                    error = store.saveGroup(if (isEdit) start?.id else null, name, members.toList())
                    saving = false
                    if (error == null) onClose()
                }
            }
        },
    ) {
        FieldLabel("Group name")
        GlassField(name, { name = it }, "e.g. Staircase lights", Modifier.fillMaxWidth())
        Note("Turn any member on and they all turn on; turn one off and they all turn off.")
        FieldLabel("Switches")
        members.forEachIndexed { i, m ->
            ClauseRow(label(m), editing == i, onEdit = { editing = i }) {
                members.removeAt(i)
                editing = null
            }
        }
        key(editing) {
            ActionPicker(
                s.rooms, editing?.let { members.getOrNull(it) }?.let { Act.Device(it.deviceId, it.code, JsonValue.Bool(true)) },
                if (editing != null) "Update switch" else "Add switch", showValue = false, booleansOnly = true,
            ) { a ->
                val m = Favourite(a.deviceId, a.code)
                val i = editing
                when {
                    i != null && i in members.indices -> members[i] = m
                    m !in members -> members.add(m)
                }
                editing = null
            }
        }
    }
}
