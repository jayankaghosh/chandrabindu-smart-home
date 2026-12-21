package com.chandrabindu.home.ui.tv

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.edit
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Subtitles
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.ErrorNote
import com.chandrabindu.home.ui.sleek.GlassField
import com.chandrabindu.home.ui.sleek.Loading
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.Segments
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay

private val KINDS = listOf("video", "audio", "image", "pdf", "text", "other")
private const val SEARCH_LIMIT = 200

/** Library rows from the per-kind lists (or one search's results). Subtitle files stay with their videos. */
private fun libraryRows(by: (DriveKind) -> List<DriveEntry>) = listOf(
    TvRowData("Videos", by(DriveKind.VIDEO)),
    TvRowData("Music", by(DriveKind.AUDIO)),
    TvRowData("Photos", by(DriveKind.IMAGE)),
    TvRowData("Documents", (by(DriveKind.PDF) + by(DriveKind.TEXT)).sortedByDescending { it.mtime }),
    TvRowData("Other", by(DriveKind.OTHER).filterNot { Subtitles.isSubtitle(it.name) }),
)

/**
 * Home Drive on the TV, for watching only: Library (rows by type) or Theatre (videos, streaming
 * style), across the whole house drive. Back closes the search, then falls through to the rail.
 */
@Composable
fun TvDrive(repo: HomeRepository, contentFocused: Boolean) {
    val sk = LocalSleek.current
    val keyboard = LocalSoftwareKeyboardController.current
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("tv-drive", Context.MODE_PRIVATE) }
    val lan by repo.lanBase.collectAsState()

    var mode by rememberSaveable { mutableStateOf(prefs.getString("mode", null) ?: "theatre") }
    var lists by remember { mutableStateOf<Map<DriveKind, List<DriveEntry>>?>(null) }
    var error by remember { mutableStateOf<DriveException?>(null) }
    var waitedForLan by remember { mutableStateOf(false) }
    var q by rememberSaveable { mutableStateOf("") }
    var dq by rememberSaveable { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    var results by remember { mutableStateOf<List<DriveEntry>?>(null) }
    var open by remember { mutableStateOf<Pair<DriveEntry, List<DriveEntry>>?>(null) }
    var watched by remember { mutableIntStateOf(0) }
    val firstCard = remember { FocusRequester() }
    val searchField = remember { FocusRequester() }

    LaunchedEffect(Unit) {
        repo.refreshLan()
        delay(4_000)
        waitedForLan = true
    }
    // Loaded once: a Wi-Fi re-check that blanks the address for a moment doesn't reload the rows.
    LaunchedEffect(lan) {
        if (lan == null || lists != null) return@LaunchedEffect
        try {
            lists = coroutineScope {
                KINDS.map { k -> async { DriveKind.valueOf(k.uppercase()) to repo.drive.search("", "shared", k, if (k == "video") 1000 else 300) } }.awaitAll().toMap()
            }
            error = null
        } catch (e: DriveException) {
            error = e
        }
    }
    LaunchedEffect(dq, lan) {
        if (dq.isEmpty()) { results = null; return@LaunchedEffect }
        if (lan == null) return@LaunchedEffect
        try {
            results = repo.drive.search(dq, "shared", null, SEARCH_LIMIT).filter { it.kind != DriveKind.FOLDER && !Subtitles.isSubtitle(it.name) }
            error = null
        } catch (e: DriveException) {
            error = e
        }
    }
    // Land on the first card once the rows (or a search) have loaded, whichever way Drive was opened.
    LaunchedEffect(lists != null, results) {
        if (lists == null || searching) return@LaunchedEffect
        withFrameNanos { }
        runCatching { firstCard.requestFocus() }
    }
    LaunchedEffect(searching) {
        if (!searching) return@LaunchedEffect
        withFrameNanos { }
        runCatching { searchField.requestFocus() }
        keyboard?.show()
    }
    BackHandler(enabled = contentFocused && open == null && (searching || dq.isNotEmpty())) {
        if (searching) searching = false else { q = ""; dq = "" }
    }
    fun openEntry(e: DriveEntry, row: List<DriveEntry>) {
        if (e.kind == DriveKind.OTHER || e.kind == DriveKind.FOLDER) repo.show("Open this file on your phone or the web app") else open = e to row
    }

    // Drawn ahead of the checks below, so a brief Wi-Fi re-check never closes a film mid-play.
    open?.let { (e, row) -> TvPlayer(repo, e, row) { open = null; watched++ } }

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(18.dp)) {
        // Always composed, so focus has somewhere to land while the rows load.
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Drive", fontSize = 32.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
            Segments(listOf("library" to "Library", "theatre" to "Theatre"), mode, Modifier.width(300.dp)) {
                mode = it
                prefs.edit { putString("mode", it) }
                q = ""; dq = ""
            }
            if (searching) {
                GlassField(
                    q, { q = it }, "Search the drive", Modifier.weight(1f).focusRequester(searchField), imeAction = ImeAction.Go,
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

        val all = lists
        Box(Modifier.weight(1f)) {
            when {
                lan == null && all == null -> if (!waitedForLan) Loading() else CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi")
                error?.lanOnly == true -> CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi")
                error?.notConnected == true -> CenterNote(Lucide.HardDrive, "The drive isn't connected")
                all == null -> if (error != null) ErrorNote(error?.message) else Loading()
                dq.isNotEmpty() -> results?.let { r ->
                    if (r.isEmpty()) Text("Nothing found", fontSize = 18.sp, color = sk.muted)
                    else TvLibrary(repo, libraryRows { k -> r.filter { it.kind == k } }, firstCard, ::openEntry)
                } ?: Loading()
                mode == "library" -> TvLibrary(repo, libraryRows { all[it].orEmpty() }, firstCard, ::openEntry)
                else -> TvTheatre(repo, all[DriveKind.VIDEO].orEmpty(), watched, firstCard, ::openEntry)
            }
        }
    }
}
