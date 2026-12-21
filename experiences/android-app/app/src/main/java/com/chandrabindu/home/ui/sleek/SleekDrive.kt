package com.chandrabindu.home.ui.sleek

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveList
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.DriveUploads
import com.chandrabindu.home.data.UploadTray
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.UploadStatus
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.DateFormat
import java.util.Date

private val KINDS = listOf("all" to "All", "folder" to "Folders", "image" to "Images", "video" to "Video", "audio" to "Audio", "pdf" to "PDF", "text" to "Text", "other" to "Other")
private val SORTS = listOf("name" to "Name", "date" to "Date", "size" to "Size", "type" to "Type")
private const val PAGE = 60
private const val VIEW_PREF = "drive-view"

private sealed interface DriveSheet {
    data object NewFolder : DriveSheet
    data class Rename(val entry: DriveEntry) : DriveSheet
    data class Move(val entry: DriveEntry) : DriveSheet
    data class Delete(val entry: DriveEntry) : DriveSheet
}

private const val MB = 1024L * 1024

fun fmtSize(n: Long): String = when {
    n < 1024 -> "$n B"
    n < MB -> "${n / 1024} KB"
    n < 1024 * MB -> "%.1f MB".format(n.toDouble() / MB)
    else -> "%.2f GB".format(n.toDouble() / MB / 1024)
}

private fun kindIcon(k: DriveKind): ImageVector = when (k) {
    DriveKind.FOLDER -> Lucide.Folder
    DriveKind.IMAGE -> Lucide.Image
    DriveKind.VIDEO -> Lucide.Film
    DriveKind.AUDIO -> Lucide.Music
    DriveKind.PDF, DriveKind.TEXT -> Lucide.FileText
    DriveKind.OTHER -> Lucide.File
}

/** Home Drive: My Drive and Shared Drive, on the home Wi-Fi only (components/drive/DriveBrowser.tsx). */
@Composable
fun SleekDrive(repo: HomeRepository, s: HomeState) {
    val sk = LocalSleek.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val username = s.session?.username.orEmpty()
    val isAdmin = s.isAdmin
    val lan by repo.lanBase.collectAsState()
    val uploads by DriveUploads.items.collectAsState()

    var driveScope by rememberSaveable { mutableStateOf("mine") }
    var path by rememberSaveable { mutableStateOf("") }
    var kind by rememberSaveable { mutableStateOf("all") }
    var sort by rememberSaveable { mutableStateOf("name") }
    var asc by rememberSaveable { mutableStateOf(true) }
    var grid by rememberSaveable { mutableStateOf(repo.prefs.get(VIEW_PREF) != "list") }
    var q by remember { mutableStateOf("") }
    var dq by remember { mutableStateOf("") }
    var data by remember { mutableStateOf<DriveList?>(null) }
    var error by remember { mutableStateOf<DriveException?>(null) }
    var loading by remember { mutableStateOf(true) }
    var tick by remember { mutableIntStateOf(0) }
    var limit by remember { mutableIntStateOf(PAGE) }
    var viewer by remember { mutableStateOf<DriveEntry?>(null) }
    var sheet by remember { mutableStateOf<DriveSheet?>(null) }
    var waitedForLan by remember { mutableStateOf(false) }

    // Re-check the home address every time Drive opens; give the check a few seconds to answer.
    LaunchedEffect(Unit) {
        // Not while uploading: the re-check blanks the address and the uploads would have to wait it out.
        if (!UploadTray.busy(DriveUploads.items.value)) repo.refreshLan()
        delay(4_000)
        waitedForLan = true
    }
    LaunchedEffect(q) {
        delay(250)
        dq = q.trim()
    }
    // A finished upload shows up in the folder.
    val doneCount = uploads.count { it.status == UploadStatus.DONE }
    LaunchedEffect(doneCount) { if (doneCount > 0) tick++ }

    LaunchedEffect(driveScope, path, kind, sort, asc, dq, tick, lan) {
        if (lan == null) return@LaunchedEffect
        loading = true
        try {
            val order = if (asc) "asc" else "desc"
            data = if (dq.isNotEmpty()) DriveList(repo.drive.search(dq, driveScope, kind), path, false)
            else repo.drive.list(driveScope, path, kind, sort, order)
            error = null
            limit = PAGE
        } catch (e: DriveException) {
            error = e
        } finally {
            loading = false
        }
    }

    val here = data?.path ?: path
    val rootLabel = if (driveScope == "mine") "My Drive" else "Shared Drive"
    val crumbs = remember(here, driveScope) {
        val segs = if (here.isEmpty()) emptyList() else here.split("/")
        val skip = if (driveScope == "mine") 1 else 0
        segs.drop(skip).mapIndexed { i, name -> name to segs.take(skip + i + 1).joinToString("/") }
    }
    BackHandler(enabled = dq.isNotEmpty() || q.isNotEmpty() || crumbs.isNotEmpty()) {
        if (q.isNotEmpty()) q = "" else path = here.substringBeforeLast('/', "")
    }

    fun switchScope(sc: String) { driveScope = sc; path = ""; q = "" }
    val canEdit = { e: DriveEntry -> isAdmin || e.owner == username }
    // The root and each person's top-level folder can't be renamed, moved or deleted.
    val structural = { e: DriveEntry -> !e.path.contains('/') && e.owner != "house" }
    // Sharing: the owner or admin, inside a user's folder (not the top-level folder, not house items).
    val canShare = { e: DriveEntry -> canEdit(e) && e.owner != "house" && e.path.contains('/') }
    fun open(e: DriveEntry) { if (e.kind == DriveKind.FOLDER) { path = e.path; q = "" } else viewer = e }
    fun download(e: DriveEntry) {
        val ok = DriveMedia.download(context, repo.drive.fileUrl(e.path, true), repo.client.token, e.name)
        repo.show(if (ok) "Downloading ${e.name}" else "Couldn't start the download", error = !ok)
    }

    val pickMedia = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia()) { uris ->
        if (uris.isNotEmpty()) DriveUploads.add(context, uris, here)
    }
    val pickFiles = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) DriveUploads.add(context, uris, here)
    }

    // Not on the home Wi-Fi, or no drive in the cupboard.
    if (lan == null) {
        if (!waitedForLan) Loading() else CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi")
        return
    }
    if (error?.lanOnly == true) { CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi"); return }
    if (error?.notConnected == true) { CenterNote(Lucide.HardDrive, "The drive isn't connected"); return }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Segments(listOf("mine" to "My Drive", "shared" to "Shared Drive"), driveScope) { switchScope(it) }
        GlassField(q, { q = it }, "Search $rootLabel")

        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                rootLabel, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = sk.title,
                modifier = Modifier.pressable { path = ""; q = "" }.padding(vertical = 6.dp),
            )
            for ((name, p) in crumbs) {
                SIcon(Lucide.ChevronRight, 14.dp, sk.faint)
                Text(name, fontSize = 14.sp, color = sk.muted, maxLines = 1, modifier = Modifier.pressable { path = p; q = "" }.padding(vertical = 6.dp))
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Picker("Sort by", SORTS, sort, Modifier.weight(1f)) { sort = it }
            IconBtn(if (asc) Lucide.ArrowDownAZ else Lucide.ArrowUpAZ, if (asc) "Ascending" else "Descending") { asc = !asc }
            IconBtn(if (grid) Lucide.List else Lucide.LayoutGrid, if (grid) "List view" else "Grid view") {
                grid = !grid
                repo.prefs.put(VIEW_PREF, if (grid) "grid" else "list")
            }
        }

        if (data?.canWrite == true) {
            var uploadMenu by remember { mutableStateOf(false) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                BtnGhost(Modifier.weight(1f), onClick = { sheet = DriveSheet.NewFolder }) { BtnIcon(Lucide.FolderPlus, 16.dp); BtnText("New folder") }
                Box(Modifier.weight(1f)) {
                    BtnPrimary(Modifier.fillMaxWidth(), onClick = { uploadMenu = true }) { BtnIcon(Lucide.Upload, 16.dp); BtnText("Upload") }
                    DropdownMenu(uploadMenu, { uploadMenu = false }) {
                        DropdownMenuItem(text = { Text("Photos and videos") }, onClick = {
                            uploadMenu = false
                            pickMedia.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo))
                        })
                        DropdownMenuItem(text = { Text("Files") }, onClick = { uploadMenu = false; pickFiles.launch(arrayOf("*/*")) })
                    }
                }
            }
        }

        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((k, label) in KINDS) DriveChip(label, kind == k) { kind = k }
        }

        DriveUploadTray(uploads)

        error?.takeIf { !it.lanOnly && !it.notConnected }?.let { ErrorNote(it.message) }
        val entries = data?.entries.orEmpty()
        when {
            loading && data == null -> Loading()
            entries.isEmpty() && !loading -> Text(
                if (dq.isNotEmpty()) "Nothing found" else "This folder is empty", fontSize = 14.sp, color = sk.muted,
                modifier = Modifier.fillMaxWidth().padding(vertical = 40.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center,
            )
        }

        val shown = entries.take(limit)
        val cell: @Composable (DriveEntry, Modifier) -> Unit = { e, m ->
            DriveItem(
                repo, e, big = grid, showParent = dq.isNotEmpty(), modifier = m,
                canModify = canEdit(e) && !structural(e), canShare = canShare(e),
                setShared = { on -> scope.launch { try { repo.drive.setShared(e.path, on) } catch (x: DriveException) { repo.show(x.message ?: "Couldn't change sharing", error = true) }; tick++ } },
                open = { open(e) }, download = { download(e) },
                rename = { sheet = DriveSheet.Rename(e) }, move = { sheet = DriveSheet.Move(e) }, delete = { sheet = DriveSheet.Delete(e) },
            )
        }
        if (grid) TwoColumnGrid(shown, 12) { e, m -> cell(e, m) }
        else Column(verticalArrangement = Arrangement.spacedBy(6.dp)) { shown.forEach { cell(it, Modifier) } }
        if (entries.size > limit) BtnGhost(Modifier.fillMaxWidth(), onClick = { limit += PAGE }) { BtnText("Show more") }
    }

    viewer?.let { DriveViewer(repo, it) { viewer = null } }
    when (val sh = sheet) {
        null -> {}
        DriveSheet.NewFolder -> NameSheet("New folder", "Create", "", { sheet = null }) { name ->
            repo.drive.folder(here, name)
            sheet = null; tick++
        }
        is DriveSheet.Rename -> NameSheet("Rename", "Rename", sh.entry.name, { sheet = null }) { name ->
            repo.drive.rename(sh.entry.path, name)
            sheet = null; tick++
        }
        is DriveSheet.Move -> {
            // Everyone moves within their own space; admins may use the whole drive.
            val start = if (isAdmin) (if (driveScope == "shared") "" else username) else username
            FolderPicker(repo, if (isAdmin) "shared" else "mine", start, sh.entry.path, { sheet = null }) { dir ->
                repo.drive.move(sh.entry.path, dir)
                sheet = null; tick++
            }
        }
        is DriveSheet.Delete -> {
            var busy by remember { mutableStateOf(false) }
            var err by remember { mutableStateOf<String?>(null) }
            val e = sh.entry
            ConfirmDialog(
                "Delete ${e.name}?",
                (if (e.kind == DriveKind.FOLDER) "This folder and everything in it will be deleted." else "This file will be deleted.") +
                    " This can't be undone." + (err?.let { "\n$it" } ?: ""),
                "Delete", busy = busy, onCancel = { sheet = null },
            ) {
                busy = true
                scope.launch {
                    try { repo.drive.delete(e.path); sheet = null; tick++ } catch (x: DriveException) { err = x.message; busy = false }
                }
            }
        }
    }
}

@Composable
private fun DriveChip(label: String, on: Boolean, onClick: () -> Unit) {
    val sk = LocalSleek.current
    Text(
        label, fontSize = 14.sp, fontWeight = FontWeight.Medium,
        color = when { on -> if (sk.dark) Tw.slate900 else Color.White; sk.dark -> Tw.slate200; else -> Tw.slate700 },
        modifier = Modifier.clip(androidx.compose.foundation.shape.CircleShape)
            .background(if (on) (if (sk.dark) Color.White else Tw.brand500) else sk.chipBg)
            .pressable(onClick = onClick).padding(horizontal = 14.dp, vertical = 8.dp),
    )
}

@Composable
private fun Thumb(repo: HomeRepository, e: DriveEntry, big: Boolean) {
    val sk = LocalSleek.current
    val bmp = if (e.kind == DriveKind.IMAGE || e.kind == DriveKind.VIDEO) {
        produceState<android.graphics.Bitmap?>(null, e.path) { value = DriveMedia.bitmap(repo.drive.thumbUrl(e.path), repo.client.token, 400) }.value
    } else null
    val box = if (big) Modifier.fillMaxWidth().height(96.dp) else Modifier.size(44.dp)
    Box(box.clip(RoundedXl).background(if (sk.dark) Color.White.copy(alpha = 0.08f) else Tw.slate900.copy(alpha = 0.05f)), contentAlignment = Alignment.Center) {
        if (bmp != null) Image(bmp.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else SIcon(kindIcon(e.kind), if (big) 34.dp else 20.dp, if (e.kind == DriveKind.FOLDER) Tw.amber500 else sk.muted)
    }
}

@Composable
private fun DriveItem(
    repo: HomeRepository, e: DriveEntry, big: Boolean, showParent: Boolean, modifier: Modifier, canModify: Boolean, canShare: Boolean, setShared: (Boolean) -> Unit,
    open: () -> Unit, download: () -> Unit, rename: () -> Unit, move: () -> Unit, delete: () -> Unit,
) {
    val sk = LocalSleek.current
    var menu by remember { mutableStateOf(false) }
    val sub = (if (e.kind == DriveKind.FOLDER) "Folder" else fmtSize(e.size)) + " · " + DateFormat.getDateInstance().format(Date(e.mtime)) +
        (if (showParent && e.parent.isNotEmpty()) " · ${e.parent}" else "")
    val label: @Composable (Modifier) -> Unit = { m ->
        Column(m) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(e.name, fontSize = 14.sp, fontWeight = FontWeight.Medium, color = sk.title, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                if (e.shared) Text("Shared", fontSize = 10.sp, color = sk.muted, modifier = Modifier.clip(Rounded2xl).background(sk.muted.copy(alpha = 0.15f)).padding(horizontal = 6.dp, vertical = 1.dp))
            }
            Text(sub, fontSize = 12.sp, color = sk.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
    val actions: @Composable () -> Unit = {
        Box {
            IconBtn(Lucide.EllipsisVertical, "Actions for ${e.name}") { menu = true }
            DropdownMenu(menu, { menu = false }) {
                DropdownMenuItem(text = { Text("Open") }, onClick = { menu = false; open() })
                if (e.kind != DriveKind.FOLDER) DropdownMenuItem(text = { Text("Download") }, onClick = { menu = false; download() })
                if (canShare) DropdownMenuItem(
                    text = {
                        Column {
                            Text("Visible to everyone in the house")
                            e.sharedVia?.let { Text("Shared by folder ${it.substringAfterLast('/')}", fontSize = 12.sp, color = sk.muted) }
                        }
                    },
                    trailingIcon = { Switch(e.shared, null, enabled = e.sharedVia == null) },
                    enabled = e.sharedVia == null,
                    onClick = { menu = false; setShared(!e.shared) },
                )
                if (canModify) {
                    DropdownMenuItem(text = { Text("Rename") }, onClick = { menu = false; rename() })
                    DropdownMenuItem(text = { Text("Move") }, onClick = { menu = false; move() })
                    DropdownMenuItem(text = { Text("Delete", color = Tw.red500) }, onClick = { menu = false; delete() })
                }
            }
        }
    }
    if (big) {
        Column(modifier.glass(sk, Rounded2xl).padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Box {
                Thumb(repo, e, true)
                Box(Modifier.align(Alignment.TopEnd).padding(4.dp)) { actions() }
            }
            label(Modifier.fillMaxWidth().pressable(onClick = open))
        }
    } else {
        Row(modifier.fillMaxWidth().glass(sk, Rounded2xl).padding(horizontal = 10.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.weight(1f).pressable(onClick = open), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Thumb(repo, e, false)
                label(Modifier.weight(1f))
            }
            actions()
        }
    }
}

/** New folder and rename: one name field. [run] throws a DriveException to show its message. */
@Composable
private fun NameSheet(title: String, primary: String, initial: String, dismiss: () -> Unit, run: suspend (String) -> Unit) {
    var name by remember { mutableStateOf(initial) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun go() {
        busy = true; err = null
        scope.launch { try { run(name.trim()) } catch (e: DriveException) { err = e.message; busy = false } }
    }
    FormSheet(title, onDismiss = { if (!busy) dismiss() }, footer = { SheetFooter(primary, busy, name.isNotBlank(), dismiss, ::go) }) {
        GlassField(name, { name = it }, "Name", onDone = ::go)
        ErrorNote(err)
    }
}

/** Pick a destination folder to move something into. Starts in [start] and can't enter [exclude]. */
@Composable
private fun FolderPicker(repo: HomeRepository, scopeName: String, start: String, exclude: String, onClose: () -> Unit, onPick: suspend (String) -> Unit) {
    val sk = LocalSleek.current
    var path by remember { mutableStateOf(start) }
    var dirs by remember { mutableStateOf<List<DriveEntry>?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(path) {
        dirs = null
        try { dirs = repo.drive.list(scopeName, path, "folder", "name", "asc").entries.filter { it.path != exclude } } catch (e: DriveException) { err = e.message }
    }
    val up = when {
        path.contains('/') -> path.substringBeforeLast('/')
        scopeName == "shared" -> ""
        else -> null
    }
    FormSheet("Move to", onDismiss = { if (!busy) onClose() }, footer = {
        SheetFooter("Move here", busy, true, onClose) {
            busy = true; err = null
            scope.launch { try { onPick(path) } catch (e: DriveException) { err = e.message; busy = false } }
        }
    }) {
        Text("/$path", fontSize = 12.sp, color = sk.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        if (up != null && path != "") BtnGhost(onClick = { path = up }) { BtnIcon(Lucide.ChevronLeft); BtnText("Up") }
        ErrorNote(err)
        if (dirs == null && err == null) Loading()
        dirs?.forEach { d ->
            Row(Modifier.fillMaxWidth().pressable { path = d.path }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                SIcon(Lucide.Folder, 18.dp, Tw.amber500)
                Text(d.name, fontSize = 14.sp, color = sk.title)
            }
        }
        if (dirs?.isEmpty() == true) Text("No folders here", fontSize = 14.sp, color = sk.faint)
    }
}

@Composable
private fun DriveUploadTray(items: List<com.chandrabindu.home.data.UploadItem>) {
    if (items.isEmpty()) return
    val sk = LocalSleek.current
    val busy = items.any { it.status == UploadStatus.QUEUED || it.status == UploadStatus.UPLOADING }
    Column(Modifier.fillMaxWidth().glass(sk, Rounded2xl).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(if (busy) "Uploading" else "Uploads", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = sk.title, modifier = Modifier.weight(1f))
            if (!busy) Text("Clear", fontSize = 13.sp, color = sk.muted, modifier = Modifier.pressable { DriveUploads.clearFinished() }.padding(4.dp))
        }
        for (i in items) {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(i.name, fontSize = 13.sp, color = sk.text, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                    when (i.status) {
                        UploadStatus.DONE -> SIcon(Lucide.Check, 16.dp, Tw.emerald500)
                        UploadStatus.FAILED -> SIcon(Lucide.CircleAlert, 16.dp, Tw.red500)
                        UploadStatus.CANCELLED -> Text("Cancelled", fontSize = 12.sp, color = sk.faint)
                        else -> IconBtn(Lucide.X, "Cancel ${i.name}") { DriveUploads.cancel(i.id) }
                    }
                }
                if (i.status == UploadStatus.UPLOADING) {
                    val f = if (i.size > 0) (i.loaded.toFloat() / i.size).coerceIn(0f, 1f) else 1f
                    Box(Modifier.fillMaxWidth().height(6.dp).clip(androidx.compose.foundation.shape.CircleShape).background(if (sk.dark) Color.White.copy(alpha = 0.1f) else Tw.slate200)) {
                        Box(Modifier.fillMaxWidth(f).height(6.dp).background(Tw.brand500))
                    }
                }
                if (i.status == UploadStatus.FAILED) Text(i.error.orEmpty(), fontSize = 12.sp, color = Tw.red500)
            }
        }
    }
}
