package com.chandrabindu.home.ui.theatre

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import com.chandrabindu.home.data.DriveAt
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveLibrary
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.Episode
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Places
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.SeriesProgress
import com.chandrabindu.home.data.Taste
import com.chandrabindu.home.data.Tv
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.Loading
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.icon
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal const val LAN_ONLY = "Only available on the home Wi-Fi"

/** The films and series, loaded once per visit. Off the main thread: thousands of films take a slow TV a while to read. */
private suspend fun loadDrive(repo: HomeRepository): DriveLibrary = withContext(Dispatchers.Default) {
    val text = async { DriveMedia.text(repo.drive.fileUrl(DriveLibrary.FILE), repo.client.token, DriveLibrary.MAX_BYTES) }
    val videos = repo.drive.videos()
    // Without the library the films still show, by their file names.
    DriveLibrary.parse(text.await(), videos)
}

internal enum class Page(val label: String, val icon: ImageVector) {
    SEARCH("Search", Lucide.Search), HOME("Home", Lucide.House), FILMS("Films", Lucide.Film), SERIES("Series", Lucide.Tv);

    val hasRows get() = this != SEARCH
}

/** Every page there is something to show on. */
internal fun pagesOf(d: DriveLibrary): List<Page> = Page.entries.filter {
    when (it) {
        Page.SEARCH, Page.HOME -> true
        Page.FILMS -> d.plain.isNotEmpty()
        Page.SERIES -> d.series.isNotEmpty()
    }
}

/** What is open over the page. [from] is the card it came from, which gets the focus back. */
internal sealed interface Over {
    val from: DriveAt

    data class Play(val entry: DriveEntry, val row: List<DriveEntry>, override val from: DriveAt) : Over
    data class Show(val series: Series, val playNow: Episode?, override val from: DriveAt) : Over
}

/** Films' places from before they were kept per person. */
private fun adoptOldPlaces(context: Context, repo: HomeRepository) {
    val old = context.getSharedPreferences(Resume.OLD_PREFS, Context.MODE_PRIVATE)
    if (old.all.isEmpty()) return
    val now = context.getSharedPreferences(Resume.PREFS, Context.MODE_PRIVATE)
    now.edit { Resume.adopted(old.all, now.all, repo.current.hubId, repo.current.session?.username).forEach { (k, v) -> putString(k, v) } }
    old.edit { clear() }
}

/**
 * The Drive side while it is open, whichever screen draws it: the house drive, loaded once, this person's taste, the
 * search, and what is open over the page.
 */
@Stable
internal class Theatre(private val repo: HomeRepository, private val scope: CoroutineScope) {
    var drive by mutableStateOf<DriveLibrary?>(null)
    var error by mutableStateOf<DriveException?>(null)
    var attempt by mutableIntStateOf(0)
    var waitedForLan by mutableStateOf(false)
    var taste by mutableStateOf(Taste())
    var q by mutableStateOf("")
    var asking by mutableStateOf(false)
        private set
    var over by mutableStateOf<Over?>(null)
    val folders = DriveFolders(repo, scope)

    /** [cards] is what the players move through, [key] where the card is. */
    fun open(card: DriveCard, cards: List<DriveCard>, key: String) {
        val from = DriveAt(key, card.id, card.series?.id)
        when {
            card.wanted -> repo.show("Not on the drive yet")
            repo.lanBase.value == null -> repo.show(LAN_ONLY)
            // The page may have been open for hours: another device may know a better place to go on from.
            else -> scope.launch {
                repo.places.sync()
                over = if (card.series != null) Over.Show(card.series, card.episode, from)
                else Over.Play(card.entry, DriveLibrary.filesOf(cards), from)
            }
        }
    }
    fun askAi() {
        if (asking) return
        asking = true
        scope.launch {
            try {
                val found = repo.drive.aiSearch(q)
                drive = drive?.let { withContext(Dispatchers.Default) { it.with(found) } }
                repo.show(found.text)
            } catch (e: DriveException) {
                repo.show(e.message ?: "Something went wrong", error = true)
            } finally {
                asking = false
            }
        }
    }
    fun rate(id: String, rating: Int) {
        scope.launch {
            try {
                taste = repo.drive.rate(id, rating).copy(rows = taste.rows, best = taste.best) // The rows stay put until the Drive is opened again.
                repo.show(if (rating > 0) "Liked" else if (rating < 0) "You will see less like this" else "Taken back")
            } catch (_: DriveException) {
                repo.show("That couldn't be saved. Try again.", error = true)
            }
        }
    }
    /** Out of Continue watching, as if never played; the ratings stay. The hub hears when the page reads its places again. */
    fun forget(card: DriveCard) {
        val gone = DriveLibrary.forget(card, repo.places.read(), System.currentTimeMillis())
        gone.films.forEach(repo.places::saveFilm)
        gone.series.forEach(repo.places::saveSeries)
        repo.show("Removed from Continue watching")
    }

    suspend fun load() {
        error = null
        try {
            drive = loadDrive(repo)
        } catch (e: DriveException) {
            error = e
        }
    }
    suspend fun loadTaste() {
        try {
            taste = repo.drive.taste()
            // New titles to look for can take the hub a while; a rating given meanwhile stays.
            if (taste.due) repo.drive.taste(wait = true).let { taste = taste.copy(wanted = it.wanted) }
        } catch (_: DriveException) {
            // An older hub suggests nothing.
        }
    }
}

@Composable
internal fun rememberTheatre(repo: HomeRepository): Theatre {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lan by repo.lanBase.collectAsState()
    // Before a page or a player reads the places.
    remember { adoptOldPlaces(context, repo) }
    val t = remember { Theatre(repo, scope) }
    LaunchedEffect(t.attempt) {
        t.waitedForLan = false
        repo.refreshLan()
        delay(4_000)
        t.waitedForLan = true
    }
    // Loaded once: a Wi-Fi re-check that blanks the address for a moment doesn't reload the pages.
    LaunchedEffect(lan, t.attempt) { if (lan != null && t.drive == null) t.load() }
    LaunchedEffect(lan) { if (lan != null) t.loadTaste() }
    return t
}

/** Until the drive is loaded: a spinner, or why it can't be and Retry. */
@Composable
internal fun NoDrive(t: Theatre, lan: String?, size: Int) {
    val e = t.error
    if (lan != null && e == null || lan == null && !t.waitedForLan) return Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Loading() }
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        when {
            lan == null || e?.lanOnly == true -> CenterNote(Lucide.WifiOff, LAN_ONLY)
            e?.notConnected == true -> CenterNote(Lucide.HardDrive, "The drive isn't connected")
            else -> CenterNote(Lucide.HardDrive, e?.message.orEmpty())
        }
        BtnGhost(Modifier.tvInitialFocus(), onClick = { t.attempt++ }) { BtnIcon(Lucide.RefreshCw, size.dp); BtnText("Retry", size) }
    }
}

/** Keeps where each episode of [series] was left, as the player goes. */
internal fun seriesSaver(repo: HomeRepository, series: Series): (DriveEntry, Long, Long) -> Unit =
    { e, pos, dur -> repo.places.saveSeries(series.id, SeriesProgress(e.path, pos, dur, System.currentTimeMillis()).format()) }

/** Where this person left the films, episodes and series. Null for a moment: read once shown, so what a player saves as it closes is in. */
@Composable
internal fun rememberPlaces(repo: HomeRepository, /** Read again when this changes. */ visit: Int = 0): Places? {
    val lan by repo.lanBase.collectAsState()
    val places by produceState<Places?>(null, lan, visit) { value = repo.places.sync() }
    return places
}
