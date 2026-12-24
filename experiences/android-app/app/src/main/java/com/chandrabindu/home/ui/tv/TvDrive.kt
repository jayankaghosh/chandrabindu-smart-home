package com.chandrabindu.home.ui.tv

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.edit
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.SeriesFinder
import com.chandrabindu.home.data.Subtitles
import com.chandrabindu.home.data.TvSides
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.DarkSleek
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

/**
 * Library rows from the per-kind lists (or one search's results). Subtitle files stay with their
 * videos; episodes of [series] show as one card each in a Series row after Videos.
 */
private fun libraryRows(series: List<Series> = emptyList(), by: (DriveKind) -> List<DriveEntry>) = listOf(
    TvRowData("Videos", SeriesFinder.plain(by(DriveKind.VIDEO), series)),
    TvRowData("Series", emptyList(), series = series),
    TvRowData("Music", by(DriveKind.AUDIO)),
    TvRowData("Photos", by(DriveKind.IMAGE).filterNot { MediaTitles.isArtwork(it.name) }),
    TvRowData("Documents", (by(DriveKind.PDF) + by(DriveKind.TEXT)).filterNot { SeriesFinder.isInfoFile(it.name) }.sortedByDescending { it.mtime }),
    TvRowData("Other", by(DriveKind.OTHER).filterNot { Subtitles.isSubtitle(it.name) }),
)

/**
 * Every file of one [name] on the drive, read with the signed-in token (at most [SeriesFinder.MAX_BYTES]) and parsed.
 * A failed lookup just means there are none.
 */
private suspend fun <T> readInfo(repo: HomeRepository, name: String, parse: (text: String?, path: String) -> T): List<T> {
    val files = try {
        repo.drive.search(name, "shared", "text", 200).filter { it.name.equals(name, ignoreCase = true) }
    } catch (_: DriveException) {
        emptyList()
    }
    val token = repo.client.token
    return coroutineScope {
        files.map { f -> async { parse(DriveMedia.text(repo.drive.fileUrl(f.path), token, SeriesFinder.MAX_BYTES), f.path) } }.awaitAll()
    }
}

/** [videos] with their descriptions, from every film.json. */
private suspend fun describe(repo: HomeRepository, videos: List<DriveEntry>): List<DriveEntry> {
    val about = readInfo(repo, "film.json", SeriesFinder::films).fold(emptyMap<String, String>()) { all, m -> all + m }
    return videos.map { v -> about[v.path]?.let { v.copy(description = it) } ?: v }
}

/** The series among [videos]: from every series.json, then episode-named files. */
private suspend fun findSeries(repo: HomeRepository, videos: List<DriveEntry>): List<Series> {
    val byPath = videos.associateBy { it.path }
    return SeriesFinder.detect(videos, readInfo(repo, "series.json") { text, path -> SeriesFinder.parse(text, path, byPath) }.filterNotNull())
}

/** Films' places from before they were kept per person. True when there were some to move. */
private fun adoptOldPlaces(context: Context, repo: HomeRepository): Boolean {
    val old = context.getSharedPreferences(Resume.OLD_PREFS, Context.MODE_PRIVATE)
    if (old.all.isEmpty()) return false
    val now = context.getSharedPreferences(Resume.PREFS, Context.MODE_PRIVATE)
    now.edit { Resume.adopted(old.all, now.all, repo.current.hubId, repo.current.session?.username).forEach { (k, v) -> putString(k, v) } }
    old.edit { clear() }
    return true
}

/**
 * Home Drive on the TV, full screen and for watching only: Library (rows by type) or Theatre
 * (videos, streaming style), across the whole house drive. Back closes the search, then goes up to
 * the top bar, then [onExit] (the launcher). [toHome] is the switch to Home Control.
 */
@Composable
fun TvDrive(repo: HomeRepository, toHome: () -> Unit, onExit: () -> Unit) {
    val keyboard = LocalSoftwareKeyboardController.current
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("tv-drive", Context.MODE_PRIVATE) }
    val lan by repo.lanBase.collectAsState()
    // Before Theatre or a player reads the places.
    remember { adoptOldPlaces(context, repo) }

    var mode by rememberSaveable { mutableStateOf(prefs.getString("mode", null) ?: "theatre") }
    var lists by remember { mutableStateOf<Map<DriveKind, List<DriveEntry>>?>(null) }
    var series by remember { mutableStateOf(emptyList<Series>()) }
    var openSeries by remember { mutableStateOf<Pair<Series, TvRowData>?>(null) }
    var error by remember { mutableStateOf<DriveException?>(null) }
    var attempt by remember { mutableIntStateOf(0) }
    var waitedForLan by remember { mutableStateOf(false) }
    var q by rememberSaveable { mutableStateOf("") }
    var dq by rememberSaveable { mutableStateOf("") }
    var searching by remember { mutableStateOf(false) }
    var results by remember { mutableStateOf<List<DriveEntry>?>(null) }
    var searchError by remember { mutableStateOf<DriveException?>(null) }
    var open by remember { mutableStateOf<Pair<DriveEntry, TvRowData>?>(null) }
    var watched by remember { mutableIntStateOf(0) }
    var restore by remember { mutableStateOf<TvRestore?>(null) }
    var topFocused by remember { mutableStateOf(false) }
    val firstCard = remember { FocusRequester() }
    val searchField = remember { FocusRequester() }
    val modeSwitch = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    val folders = remember { TvFolders(repo, scope) }
    // Theatre is on show, not Library or a search's results. It fades to black, so it is dark in either theme.
    val theatre = mode == "theatre" && dq.isEmpty()
    val sk = if (theatre) DarkSleek else LocalSleek.current
    var hero by remember { mutableStateOf<DriveCard?>(null) }

    LaunchedEffect(Unit) {
        repo.refreshLan()
        delay(4_000)
        waitedForLan = true
    }
    // Loaded once: a Wi-Fi re-check that blanks the address for a moment doesn't reload the rows.
    LaunchedEffect(lan, attempt) {
        if (lan == null || lists != null) return@LaunchedEffect
        error = null
        try {
            val l = coroutineScope {
                KINDS.map { k -> async { DriveKind.valueOf(k.uppercase()) to repo.drive.search("", "shared", k, if (k == "video") 1000 else 300) } }.awaitAll().toMap()
            }
            // Found before the rows show, so the cards don't jump about once they are on screen.
            val films = describe(repo, l[DriveKind.VIDEO].orEmpty())
            series = findSeries(repo, films)
            lists = l + (DriveKind.VIDEO to films)
            error = null
        } catch (e: DriveException) {
            error = e
        }
    }
    // A search finds plain entries; the ones already loaded have their descriptions.
    val described = remember(lists) { lists?.get(DriveKind.VIDEO).orEmpty().filter { it.description != null }.associateBy { it.path } }
    LaunchedEffect(dq, lan) {
        // A new query never shows the last one's results or error.
        results = null
        searchError = null
        if (dq.isEmpty() || lan == null) return@LaunchedEffect
        try {
            results = repo.drive.search(dq, "shared", null, SEARCH_LIMIT)
                .filter { it.kind != DriveKind.FOLDER && !Subtitles.isSubtitle(it.name) && !MediaTitles.isArtwork(it.name) && !SeriesFinder.isInfoFile(it.name) }
        } catch (e: DriveException) {
            searchError = e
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
    // Used once, just after the player closes: a row scrolled into view later must not grab focus.
    LaunchedEffect(restore) {
        if (restore == null) return@LaunchedEffect
        delay(1_000)
        restore = null
    }
    BackHandler(enabled = open == null && openSeries == null) {
        when (TvSides.driveBack(searching, dq.isNotEmpty(), topFocused)) {
            TvSides.DriveBack.CLOSE_SEARCH -> searching = false
            TvSides.DriveBack.CLEAR_QUERY -> { q = ""; dq = "" }
            TvSides.DriveBack.TO_TOP -> runCatching { modeSwitch.requestFocus() }
            TvSides.DriveBack.TO_LAUNCHER -> onExit()
        }
    }
    fun openEntry(e: DriveEntry, row: TvRowData) {
        if (e.kind == DriveKind.OTHER || e.kind == DriveKind.FOLDER) repo.show("Open this file on your phone or the web app") else open = e to row
    }

    fun showSeries(s: Series, row: TvRowData) { openSeries = s to row }

    // Drawn ahead of the checks below, so a brief Wi-Fi re-check never closes a film mid-play.
    openSeries?.let { (s, row) ->
        TvSeriesScreen(repo, folders, s) {
            openSeries = null
            watched++
            restore = TvRestore(row.key, s.id, (restore?.n ?: 0) + 1)
        }
    }
    open?.let { (e, row) ->
        TvPlayer(repo, folders, e, row.entries) { last ->
            open = null
            watched++
            restore = TvRestore(row.key, last.path, (restore?.n ?: 0) + 1)
        }
    }

    CompositionLocalProvider(LocalSleek provides sk, LocalContentColor provides sk.text) {
        if (theatre) TheatreBackdrop(repo, folders, hero)
        Column(Modifier.fillMaxSize().padding(vertical = SafeY), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            // Always composed, so focus has somewhere to land while the rows load.
            Row(Modifier.padding(horizontal = SafeX).onFocusChanged { topFocused = it.hasFocus }, horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Drive", fontSize = 32.sp, fontWeight = FontWeight.SemiBold, color = sk.title)
                Segments(
                    listOf("library" to "Library", "theatre" to "Theatre"), mode,
                    Modifier.width(300.dp).focusRequester(modeSwitch).focusRestorer().focusGroup(),
                ) {
                    mode = it
                    restore = null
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
                    Spacer(Modifier.weight(1f))
                }
                BtnGhost(onClick = toHome) {
                    BtnIcon(Lucide.House, 20.dp)
                    BtnText("Home Control", 18)
                }
            }

            val all = lists
            // Theatre's rows run to the screen's edges, so it keeps its own sides clear.
            Box(Modifier.weight(1f).padding(horizontal = if (theatre) 0.dp else SafeX)) {
                val retry: @Composable () -> Unit = { BtnGhost(onClick = { attempt++ }) { BtnIcon(Lucide.RefreshCw, 18.dp); BtnText("Retry", 18) } }
                when {
                    lan == null && all == null -> if (!waitedForLan) Loading() else CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi")
                    all == null && error != null -> Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
                        val e = error
                        when {
                            e?.lanOnly == true -> CenterNote(Lucide.WifiOff, "Only available on the home Wi-Fi")
                            e?.notConnected == true -> CenterNote(Lucide.HardDrive, "The drive isn't connected")
                            else -> Box(Modifier.padding(vertical = 40.dp)) { ErrorNote(e?.message) }
                        }
                        retry()
                    }
                    all == null -> Loading()
                    dq.isNotEmpty() -> results?.map { described[it.path] ?: it }?.let { r ->
                        if (r.isEmpty()) Text("Nothing found", fontSize = 18.sp, color = sk.muted)
                        else TvLibrary(repo, folders, libraryRows { k -> r.filter { it.kind == k } }, firstCard, restore, ::showSeries, ::openEntry)
                    } ?: searchError?.let { ErrorNote(if (it.lanOnly) "Only available on the home Wi-Fi" else it.message) } ?: Loading()
                    mode == "library" -> TvLibrary(repo, folders, libraryRows(series) { all[it].orEmpty() }, firstCard, restore, ::showSeries, ::openEntry)
                    else -> TvTheatre(repo, folders, SeriesFinder.plain(all[DriveKind.VIDEO].orEmpty(), series), series, watched, firstCard, restore, { hero = it }, ::showSeries, ::openEntry)
                }
            }
        }
    }
}
