package com.chandrabindu.home.ui.sleek

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.Controls
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.Room
import com.chandrabindu.home.data.UiDevice
import kotlinx.coroutines.launch

/**
 * Small Run / Edit button under Master (SleekModeFab): amber while editing, so a phone
 * is never left editable unnoticed. Admins only.
 */
@Composable
fun BoxScope.ModeFab(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    var open by remember { mutableStateOf(false) }
    Row(
        Modifier.align(Alignment.BottomStart).navigationBarsPadding().padding(start = 32.dp, bottom = 24.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(40.dp).pressable(pressedScale = 0.92f) { open = !open }.shadow(8.dp, CircleShape).clip(CircleShape)
                .background(if (s.editMode) Tw.amber500 else if (sk.dark) Color(0xFF262A33) else Color.White.copy(alpha = 0.9f)),
            contentAlignment = Alignment.Center,
        ) { SIcon(if (s.editMode) Lucide.Pencil else Lucide.Play, 16.dp, if (s.editMode) Color.White else if (sk.dark) Tw.slate300 else Tw.slate500) }
        Spacer(Modifier.width(8.dp))
        AnimatedVisibility(open, enter = fadeIn() + scaleIn(initialScale = 0.9f), exit = fadeOut() + scaleOut(targetScale = 0.9f)) {
            Row(
                Modifier.shadow(10.dp, RoundedCornerShape(16.dp)).clip(RoundedCornerShape(16.dp))
                    .background(if (sk.dark) Color(0xFF262A33) else Color.White.copy(alpha = 0.95f)).padding(4.dp),
            ) {
                for ((edit, label) in listOf(false to "Run", true to "Edit")) {
                    val active = s.editMode == edit
                    Row(
                        Modifier.clip(RoundedCornerShape(12.dp)).background(if (!active) Color.Transparent else if (edit) Tw.amber500 else Tw.brand500)
                            .pressable { repo.setEditMode(edit); open = false }.padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        val fg = if (active) Color.White else if (sk.dark) Tw.slate300 else Tw.slate600
                        SIcon(if (edit) Lucide.Pencil else Lucide.Play, 14.dp, fg)
                        Text(label, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = fg)
                    }
                }
            }
        }
    }
}

/** Edit Mode bar at the top of a room: rename inline, open the lock sheet (SleekRoomDetail.tsx). */
@Composable
fun RoomEditBar(repo: HomeRepository, room: Room) {
    var renaming by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var lockOpen by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun save() {
        if (name.isBlank() || busy) return
        busy = true
        error = null
        scope.launch {
            error = repo.renameRoom(room.id, name)
            busy = false
            if (error == null) renaming = false
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (renaming) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                GlassField(name, { name = it }, "Room name", Modifier.weight(1f), onDone = ::save)
                IconBtn(Lucide.Check, "Save room name", enabled = !busy && name.isNotBlank(), onClick = ::save)
                IconBtn(Lucide.X, "Cancel") { renaming = false; error = null }
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                BtnGhost(onClick = { name = room.name; renaming = true }) { BtnIcon(Lucide.Pencil); BtnText("Rename room") }
                BtnGhost(onClick = { lockOpen = true }) {
                    BtnIcon(if (room.locked) Lucide.Lock else Lucide.LockOpen)
                    BtnText(if (room.locked) "Manage lock" else "Lock room")
                }
            }
        }
        ErrorNote(error)
    }
    if (lockOpen) RoomLockSheet(repo, room) { lockOpen = false }
}

/** Set, change or remove a room's password lock (SleekRoomLockSheet.tsx). */
@Composable
fun RoomLockSheet(repo: HomeRepository, room: Room, onClose: () -> Unit) {
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var confirmRemove by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun run(work: suspend () -> String?) {
        busy = true
        error = null
        scope.launch {
            error = work()
            busy = false
            if (error == null) onClose()
        }
    }
    FormSheet(
        if (room.locked) "Manage lock" else "Lock room", onClose, maxWidth = 420,
        footer = {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                if (room.locked) {
                    Text(
                        "Remove lock", color = Tw.red500, fontSize = 14.sp, fontWeight = FontWeight.Medium,
                        modifier = Modifier.pressable(!busy) { confirmRemove = true }.padding(8.dp),
                    )
                }
                Spacer(Modifier.weight(1f))
                SheetFooter(if (room.locked) "Update password" else "Lock room", busy, password.length >= 4, onClose) {
                    run { repo.setRoomLock(room.id, password) }
                }
            }
        },
    ) {
        GlassField(password, { password = it }, if (room.locked) "New password (min 4 chars)" else "Password (min 4 chars)", Modifier.fillMaxWidth(), password = true)
        Note(
            if (room.locked) "Change the password, or remove the lock so anyone can use this room."
            else "Anyone opening ${room.name} will need this password. Admins are let in once on this device after setting it.",
        )
        ErrorNote(error)
    }
    if (confirmRemove) {
        ConfirmDialog("Remove the lock on ${room.name}?", "Anyone signed in will be able to use this room.", "Remove lock", busy, onCancel = { confirmRemove = false }) {
            confirmRemove = false
            run { repo.removeRoomLock(room.id) }
        }
    }
}

/** Rename a device, move it, relabel and protect its controls (SleekDeviceEditSheet.tsx). */
@Composable
fun DeviceEditSheet(repo: HomeRepository, s: HomeState, device: UiDevice, roomId: String, onClose: () -> Unit) {
    val controls = device.functions.filter { it.type in setOf("Boolean", "Enum", "Integer") }
    var name by remember { mutableStateOf(device.name) }
    var room by remember { mutableStateOf(roomId) }
    val labels = remember { mutableStateMapOf<String, String>().apply { controls.forEach { put(it.code, it.name) } } }
    val protectedMap = remember { mutableStateMapOf<String, Boolean>().apply { controls.forEach { put(it.code, it.protected) } } }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var newRoom by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    FormSheet(
        "Edit device", onClose,
        footer = {
            SheetFooter("Save", busy, name.isNotBlank(), onClose) {
                busy = true
                error = null
                scope.launch {
                    error = repo.saveDevice(device, name, room, labels, protectedMap)
                    busy = false
                    if (error == null) onClose()
                }
            }
        },
    ) {
        FieldLabel("Device name")
        GlassField(name, { name = it }, "Device name", Modifier.fillMaxWidth())
        FieldLabel("Room")
        Picker("Room", s.rooms.map { it.id to it.name }, room) { room = it }
        if (newRoom == null) {
            Text(
                "+ Add a room", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (LocalSleek.current.dark) Tw.slate200 else Tw.brand600,
                modifier = Modifier.pressable { newRoom = "" }.padding(vertical = 4.dp),
            )
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                GlassField(newRoom ?: "", { newRoom = it }, "New room name", Modifier.weight(1f), imeAction = ImeAction.Done)
                IconBtn(Lucide.Check, "Add room", enabled = !newRoom.isNullOrBlank()) {
                    val wanted = newRoom?.trim().orEmpty()
                    scope.launch {
                        repo.addRoom(wanted)?.let { error = it; return@launch }
                        // A new room has no devices yet, so it only shows in the picker: select it.
                        repo.current.rooms.lastOrNull { it.name == wanted }?.let { room = it.id }
                        newRoom = null
                    }
                }
                IconBtn(Lucide.X, "Cancel") { newRoom = null }
            }
        }
        FieldLabel("Controls")
        for (f in controls) {
            Column(
                Modifier.fillMaxWidth().glass(LocalSleek.current, RoundedXl).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                GlassField(labels[f.code] ?: "", { labels[f.code] = it }, f.code, Modifier.fillMaxWidth())
                if (!Controls.isChildLock(f) && !f.superProtected) {
                    ToggleRow("Protected", protectedMap[f.code] == true, accent = Tw.rose500, sub = "Stays on: never switched by master off, routines or automations") {
                        protectedMap[f.code] = it
                    }
                }
            }
        }
        ErrorNote(error)
    }
}

/** "Add room" in Edit Mode on the Rooms screen. */
@Composable
fun AddRoomButton(repo: HomeRepository) {
    var open by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    BtnPrimary(onClick = { name = ""; error = null; open = true }) { BtnIcon(Lucide.Plus); BtnText("Add room") }
    if (open) {
        FormSheet(
            "New room", { open = false }, maxWidth = 420,
            footer = {
                SheetFooter("Add", busy, name.isNotBlank(), { open = false }) {
                    busy = true
                    scope.launch {
                        error = repo.addRoom(name)
                        busy = false
                        if (error == null) open = false
                    }
                }
            },
        ) {
            GlassField(name, { name = it }, "Room name", Modifier.fillMaxWidth())
            Note("Move devices into it from each device's edit sheet.")
            ErrorNote(error)
        }
    }
}

/** Edit Mode "Cloud sync" on the home screen: re-reads devices, rooms and keys from Tuya once. */
@Composable
fun CloudSyncButton(repo: HomeRepository) {
    var busy by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    Pill(if (result == null) LocalSleek.current.chipBg else Tw.emerald500.copy(alpha = 0.15f), Modifier.pressable(!busy) {
        busy = true
        scope.launch {
            result = repo.cloudSync() ?: "Synced"
            busy = false
            kotlinx.coroutines.delay(3_000)
            result = null
        }
    }) {
        if (busy) Spinner(14.dp, LocalSleek.current.muted) else SIcon(Lucide.RefreshCw, 14.dp, LocalSleek.current.muted)
        Text(result ?: "Cloud sync", fontSize = 14.sp, fontWeight = FontWeight.Medium, color = LocalSleek.current.title)
    }
}
