package com.chandrabindu.home.ui.tv

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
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
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveList
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.TvKeys
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.ErrorNote
import com.chandrabindu.home.ui.sleek.GlassField
import com.chandrabindu.home.ui.sleek.Loading
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.Rounded2xl
import com.chandrabindu.home.ui.sleek.RoundedXl
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Segments
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.fmtSize
import com.chandrabindu.home.ui.sleek.glass
import com.chandrabindu.home.ui.sleek.pressable
import kotlinx.coroutines.delay

private const val PAGE = 60
private val Gap = 16.dp

private fun kindIcon(k: DriveKind): ImageVector = when (k) {
    DriveKind.FOLDER -> Lucide.Folder
    DriveKind.IMAGE -> Lucide.Image
    DriveKind.VIDEO -> Lucide.Film
    DriveKind.AUDIO -> Lucide.Music
    DriveKind.PDF, DriveKind.TEXT -> Lucide.FileText
    DriveKind.OTHER -> Lucide.File
}

/**
 * Home Drive on the TV: browse and watch, nothing else (uploads and changes stay on the phone and
 * the web). Back closes the search, then goes up a folder; at the top it falls through to the rail.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TvDrive(repo: HomeRepository, contentFocused: Boolean) {
    val sk = LocalSleek.current
    val keyboard = LocalSoftwareKeyboardController.current
    val lan by repo.lanBase.collectAsState()

    var driveScope by rememberSaveable { mutableStateOf("mine") }
    var path by rememberSaveable { mutableStateOf("") }
    var q by rememberSaveable { mutableStateOf("") }
    var dq by rememberSaveable { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    var data by remember { mutableStateOf<DriveList?>(null) }
    var error by remember { mutableStateOf<DriveException?>(null) }
    var loading by remember { mutableStateOf(true) }
    var limit by remember { mutableIntStateOf(PAGE) }
    var waitedForLan by remember { mutableStateOf(false) }
    var playing by remember { mutableStateOf<Pair<DriveEntry, List<DriveEntry>>?>(null) }
    val firstItem = remember { FocusRequester() }
    val searchField = remember { FocusRequester() }

    LaunchedEffect(Unit) {
        repo.refreshLan()
        delay(4_000)
        waitedForLan = true
    }
    LaunchedEffect(driveScope, path, dq, lan) {
        if (lan == null) return@LaunchedEffect
        loading = true
        try {
            data = if (dq.isNotEmpty()) DriveList(repo.drive.search(dq, driveScope), path, false) else repo.drive.list(driveScope, path)
            error = null
            limit = PAGE
        } catch (e: DriveException) {
            error = e
        } finally {
            loading = false
        }
    }
    // Land on the first poster whenever a folder (or a search) has loaded.
    LaunchedEffect(data) {
        if (data?.entries.isNullOrEmpty() || !contentFocused || searching) return@LaunchedEffect
        withFrameNanos { }
        runCatching { firstItem.requestFocus() }
    }
    LaunchedEffect(searching) {
        if (!searching) return@LaunchedEffect
        withFrameNanos { }
        runCatching { searchField.requestFocus() }
        keyboard?.show()
    }

    val here = data?.path ?: path
    val rootLabel = if (driveScope == "mine") "My Drive" else "Shared Drive"
    // My Drive's top is the person's own folder, so it isn't shown as a level of its own.
    val crumbs = remember(here, driveScope) {
        val segs = if (here.isEmpty()) emptyList() else here.split("/")
        segs.drop(if (driveScope == "mine") 1 else 0)
    }
    BackHandler(enabled = contentFocused && playing == null && (searching || dq.isNotEmpty() || crumbs.isNotEmpty())) {
        when {
            searching -> searching = false
            dq.isNotEmpty() -> { q = ""; dq = "" }
            else -> path = here.substringBeforeLast('/', "")
        }
    }

    fun open(e: DriveEntry, all: List<DriveEntry>) {
        when (e.kind) {
            DriveKind.FOLDER -> { path = e.path; q = ""; dq = "" }
            DriveKind.VIDEO, DriveKind.AUDIO, DriveKind.IMAGE -> playing = e to all
            else -> repo.show("Open this file on your phone or the web app")
        }
    }

    // Drawn ahead of the checks below, so a brief Wi-Fi re-check never closes a film mid-play.
    playing?.let { (e, all) -> TvPlayer(repo, e, all) { playing = null } }

    if (lan == null) {
        if (!waitedForLan) Loading() else CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi")
        return
    }
    if (error?.lanOnly == true) { CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi"); return }
    if (error?.notConnected == true) { CenterNote(Lucide.HardDrive, "The drive isn't connected"); return }

    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Segments(listOf("mine" to "My Drive", "shared" to "Shared Drive"), driveScope, Modifier.width(360.dp)) {
                driveScope = it; path = ""; q = ""; dq = ""
            }
            if (searching) {
                GlassField(
                    q, { q = it }, "Search $rootLabel", Modifier.weight(1f).focusRequester(searchField), imeAction = ImeAction.Go,
                    onDone = {
                        keyboard?.hide()
                        searching = false
                        dq = q.trim()
                    },
                )
            } else {
                BtnGhost(onClick = { searching = true }) {
                    BtnIcon(Lucide.Search, 20.dp)
                    BtnText(if (dq.isEmpty()) "Search" else "“$dq”", 18)
                }
            }
        }
        Text(
            if (dq.isNotEmpty()) "Results in $rootLabel" else (listOf(rootLabel) + crumbs).joinToString("  ›  "),
            fontSize = 17.sp, color = sk.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )

        error?.takeIf { !it.lanOnly && !it.notConnected }?.let { ErrorNote(it.message) }
        // Folders first, each group in the hub's order.
        val entries = data?.entries.orEmpty().sortedBy { it.kind != DriveKind.FOLDER }
        when {
            loading && data == null -> Loading()
            entries.isEmpty() && !loading -> Text(if (dq.isNotEmpty()) "Nothing found" else "This folder is empty", fontSize = 18.sp, color = sk.muted, modifier = Modifier.padding(vertical = 40.dp))
        }
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val cols = TvKeys.columns(maxWidth.value, 220f, Gap.value)
            val w = (maxWidth - Gap * (cols - 1)) / cols - 1.dp
            FlowRow(horizontalArrangement = Arrangement.spacedBy(Gap), verticalArrangement = Arrangement.spacedBy(Gap)) {
                entries.take(limit).forEachIndexed { i, e ->
                    Poster(repo, e, showParent = dq.isNotEmpty(), modifier = Modifier.width(w).then(if (i == 0) Modifier.focusRequester(firstItem) else Modifier)) { open(e, entries) }
                }
            }
        }
        if (entries.size > limit) BtnGhost(onClick = { limit += PAGE }) { BtnText("Show more", 18) }
    }
}

@Composable
private fun Poster(repo: HomeRepository, e: DriveEntry, showParent: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val sk = LocalSleek.current
    val bmp = if (e.kind == DriveKind.IMAGE || e.kind == DriveKind.VIDEO) {
        produceState<android.graphics.Bitmap?>(null, e.path) { value = DriveMedia.bitmap(repo.drive.thumbUrl(e.path), repo.client.token, 480) }.value
    } else null
    val sub = when {
        showParent && e.parent.isNotEmpty() -> e.parent
        e.kind == DriveKind.FOLDER -> "Folder"
        else -> fmtSize(e.size)
    }
    Column(modifier.pressable(onClick = onClick).glass(sk, Rounded2xl).padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(
            Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedXl).background(if (sk.dark) Color.White.copy(alpha = 0.08f) else Tw.slate900.copy(alpha = 0.05f)),
            contentAlignment = Alignment.Center,
        ) {
            if (bmp != null) Image(bmp.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            else SIcon(kindIcon(e.kind), 44.dp, if (e.kind == DriveKind.FOLDER) Tw.amber500 else sk.muted)
        }
        Text(e.name, fontSize = 17.sp, fontWeight = FontWeight.Medium, color = sk.title, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(sub, fontSize = 14.sp, color = sk.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
