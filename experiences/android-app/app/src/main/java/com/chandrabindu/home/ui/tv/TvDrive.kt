package com.chandrabindu.home.ui.tv

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.edit
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.chandrabindu.home.data.DriveAt
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveException
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveLibrary
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.Episode
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.Subtitles
import com.chandrabindu.home.data.Taste
import com.chandrabindu.home.data.TvSides
import com.chandrabindu.home.ui.sleek.BtnGhost
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.DarkSleek
import com.chandrabindu.home.ui.sleek.Loading
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.ModalCard
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.tvInitialFocus
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal const val LAN_ONLY = "Only available on the home Wi-Fi"

/** What this TV can open. */
private val KINDS = listOf(DriveKind.VIDEO, DriveKind.AUDIO, DriveKind.IMAGE, DriveKind.TEXT, DriveKind.PDF)

/** The whole house drive, loaded once per visit. */
private data class Loaded(val library: DriveLibrary, val audio: List<DriveEntry>, val image: List<DriveEntry>, val files: List<DriveEntry>) {
    val other = audio + image + files
}

// Off the main thread: thousands of films take a slow TV a while to read.
private suspend fun loadDrive(repo: HomeRepository): Loaded = withContext(Dispatchers.Default) {
    val text = async { DriveMedia.text(repo.drive.fileUrl(DriveLibrary.FILE), repo.client.token, DriveLibrary.MAX_BYTES) }
    val lists = KINDS.map { k -> async { repo.drive.all(k.name.lowercase()) } }.awaitAll()
    val (video, audio, image) = lists
    Loaded(
        // Without the library the films still show, by their file names.
        DriveLibrary.parse(text.await(), video), audio, image.filter(DriveLibrary::isPersonal),
        (lists[3] + lists[4]).filter { DriveLibrary.isPersonal(it) && !Subtitles.isSubtitle(it.name) }.sortedByDescending { it.mtime },
    )
}

private enum class Page(val label: String, val icon: ImageVector) {
    SEARCH("Search", Lucide.Search), HOME("Home", Lucide.House), FILMS("Films", Lucide.Film), SERIES("Series", Lucide.Tv),
    VIDEOS("Videos", Lucide.Video), PHOTOS("Photos", Lucide.Image), MUSIC("Music", Lucide.Music), FILES("Documents", Lucide.FileText);

    val hasRows get() = this == HOME || this == FILMS || this == SERIES
}

/** Every page there is something to show on. */
private fun pagesOf(d: Loaded): List<Page> = Page.entries.filter {
    when (it) {
        Page.SEARCH, Page.HOME -> true
        Page.FILMS -> d.library.plain.isNotEmpty()
        Page.SERIES -> d.library.series.isNotEmpty()
        Page.VIDEOS -> d.library.others.isNotEmpty()
        Page.PHOTOS -> d.image.isNotEmpty()
        Page.MUSIC -> d.audio.isNotEmpty()
        Page.FILES -> d.files.isNotEmpty()
    }
}

/** What is open over the page. [from] is the card it came from, which gets the focus back. */
private sealed interface Over {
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
 * Home Drive on the TV, full screen and for watching only: a menu at the left edge, and one page at a time beside it.
 * Back goes to Home, then to the menu, then [onExit] (the launcher). Always dark. [toHome] is the switch to Home Control.
 */
@Composable
fun TvDrive(repo: HomeRepository, toHome: () -> Unit, onExit: () -> Unit) {
    val context = LocalContext.current
    val lan by repo.lanBase.collectAsState()
    // Before a page or a player reads the places.
    remember { adoptOldPlaces(context, repo) }

    var drive by remember { mutableStateOf<Loaded?>(null) }
    var error by remember { mutableStateOf<DriveException?>(null) }
    var attempt by remember { mutableIntStateOf(0) }
    var waitedForLan by remember { mutableStateOf(false) }
    var taste by remember { mutableStateOf(Taste()) }
    var page by remember { mutableStateOf(Page.HOME) }
    // A new visit composes the page again, so its first card takes the focus and the places are read again.
    var visit by remember { mutableIntStateOf(0) }
    var q by remember { mutableStateOf("") }
    var asking by remember { mutableStateOf(false) }
    var over by remember { mutableStateOf<Over?>(null) }
    var held by remember { mutableStateOf<DriveCard?>(null) }
    var restore by remember { mutableStateOf<DriveAt?>(null) }
    var hero by remember { mutableStateOf<DriveCard?>(null) }
    var homeAt by remember { mutableStateOf<DriveAt?>(null) }
    // The card in focus on a page with rows.
    var rowAt by remember { mutableStateOf<DriveAt?>(null) }
    var inMenu by remember { mutableStateOf(false) }
    val menu = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    val folders = remember { TvFolders(repo, scope) }

    LaunchedEffect(attempt) {
        waitedForLan = false
        repo.refreshLan()
        delay(4_000)
        waitedForLan = true
    }
    // Loaded once: a Wi-Fi re-check that blanks the address for a moment doesn't reload the pages.
    LaunchedEffect(lan, attempt) {
        if (lan == null || drive != null) return@LaunchedEffect
        error = null
        try {
            drive = loadDrive(repo)
        } catch (e: DriveException) {
            error = e
        }
    }
    LaunchedEffect(lan) {
        if (lan == null) return@LaunchedEffect
        try {
            taste = repo.drive.taste()
            // New titles to look for can take the hub a while; a rating given meanwhile stays.
            if (taste.due) repo.drive.taste(wait = true).let { taste = taste.copy(wanted = it.wanted) }
        } catch (_: DriveException) {
            // An older hub suggests nothing.
        }
    }

    fun show(p: Page) {
        page = p
        restore = if (p == Page.HOME) homeAt else null
        visit++
        if (p == Page.SEARCH) q = ""
    }
    // A player or a series hears Back itself.
    BackHandler(enabled = over == null) {
        // Nothing to move the focus to while the drive loads.
        when (if (drive == null) TvSides.DriveBack.TO_LAUNCHER else TvSides.driveBack(inMenu, page == Page.HOME)) {
            TvSides.DriveBack.TO_MENU -> runCatching { menu.requestFocus() }
            TvSides.DriveBack.TO_DRIVE_HOME -> show(Page.HOME)
            TvSides.DriveBack.TO_LAUNCHER -> onExit()
        }
    }

    // Back in the app after a while: something may have been watched on another device meanwhile.
    var away by remember { mutableStateOf(false) }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { away = true }
    LifecycleEventEffect(Lifecycle.Event.ON_START) {
        if (away && drive != null && page.hasRows && over == null && held == null && !inMenu) {
            restore = rowAt
            visit++
        }
        away = false
    }

    /** [cards] is what the players move through, [key] where the card is. */
    fun open(card: DriveCard, cards: List<DriveCard>, key: String) {
        val from = DriveAt(key, card.id, card.series?.id)
        when {
            card.wanted -> repo.show("Not on the drive yet")
            repo.lanBase.value == null -> repo.show(LAN_ONLY)
            // The page may have been open for hours: another device may know a better place to go on from.
            card.entry.kind == DriveKind.VIDEO -> scope.launch {
                repo.places.sync()
                over = if (card.series != null) Over.Show(card.series, card.episode, from)
                else Over.Play(card.entry, DriveLibrary.filesOf(cards).filter { it.kind == DriveKind.VIDEO }, from)
            }
            else -> over = Over.Play(card.entry, DriveLibrary.filesOf(cards).filter { it.kind == card.entry.kind }, from)
        }
    }
    fun close(at: DriveAt) {
        restore = at
        over = null
        visit++
    }
    fun askAi() {
        if (asking) return
        asking = true
        scope.launch {
            try {
                val found = repo.drive.aiSearch(q)
                drive = drive?.let { it.copy(library = withContext(Dispatchers.Default) { it.library.with(found) }) }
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
                taste = repo.drive.rate(id, rating)
                repo.show(if (rating > 0) "Liked" else if (rating < 0) "You will see less like this" else "Taken back")
            } catch (_: DriveException) {
                repo.show("That couldn't be saved. Try again.", error = true)
            }
        }
    }
    // Someone's own videos are nothing to suggest from.
    val hold = { c: DriveCard -> if (c.entry.kind == DriveKind.VIDEO && drive?.library?.others?.contains(c.entry) != true) held = c }

    // Letters keep their own spacing, as in the player.
    CompositionLocalProvider(LocalSleek provides DarkSleek, LocalContentColor provides DarkSleek.text, LocalTextStyle provides LocalTextStyle.current.copy(letterSpacing = 0.sp)) {
        Box(Modifier.fillMaxSize().background(DriveBg)) {
            val d = drive
            when (val o = over) {
                is Over.Show -> return@Box TvSeriesScreen(repo, folders, o.series, o.playNow, taste.ratings, ::rate) { close(o.from) }
                is Over.Play -> return@Box TvPlayer(
                    repo, folders, o.entry, o.row, ratings = taste.ratings, onRate = ::rate,
                    rateId = { e -> e.path.takeIf { p -> d?.library?.others?.none { it.path == p } == true } },
                ) { last -> close(DriveAt(o.from.row, last.path)) }
                null -> Unit
            }
            if (d == null) {
                val e = error
                if (lan != null && e == null || lan == null && !waitedForLan) return@Box Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Loading() }
                Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                    when {
                        lan == null || e?.lanOnly == true -> CenterNote(Lucide.WifiOff, LAN_ONLY)
                        e?.notConnected == true -> CenterNote(Lucide.HardDrive, "The drive isn't connected")
                        else -> CenterNote(Lucide.HardDrive, e?.message.orEmpty())
                    }
                    BtnGhost(Modifier.tvInitialFocus(), onClick = { attempt++ }) { BtnIcon(Lucide.RefreshCw, 18.dp); BtnText("Retry", 18) }
                }
                return@Box
            }
            if (page.hasRows && !d.library.homeEmpty) Backdrop(repo, folders, hero)
            key(visit) {
                rememberPlaces(repo)?.let { places ->
                    val key = page.name
                    when (page) {
                        Page.HOME, Page.FILMS, Page.SERIES -> {
                            val rowsOf = when (page) { Page.FILMS -> d.library::filmRows; Page.SERIES -> d.library::seriesRows; else -> d.library::homeRows }
                            TvTheatre(repo, folders, rowsOf, taste, places, restore, { hero = it }, { rowAt = it; if (page == Page.HOME) homeAt = it }, hold) { c, row -> open(c, row.cards, row.key) }
                        }
                        Page.SEARCH -> TvSearch(repo, folders, q, { q = it }, asking, ::askAi, d.library, d.other, places, restore?.id, hold) { c, cards -> open(c, cards, key) }
                        else -> {
                            val cards = remember {
                                when (page) {
                                    Page.VIDEOS -> DriveLibrary.fileCards(d.library.others.sortedByDescending { it.mtime })
                                    else -> DriveLibrary.fileCards(if (page == Page.PHOTOS) d.image else if (page == Page.MUSIC) d.audio else d.files)
                                }
                            }
                            val one = when (page) { Page.VIDEOS -> "video"; Page.PHOTOS -> "photo"; Page.MUSIC -> "song"; else -> "document" }
                            val shape = when (page) { Page.VIDEOS -> Shape.Frames; Page.MUSIC -> Shape.Covers; else -> Shape.Pictures }
                            TvGridPage(
                                repo, folders, page.label, "${cards.size} $one${if (cards.size == 1) "" else "s"}",
                                cards, shape, places, restore?.id, hold,
                            ) { open(it, cards, key) }
                        }
                    }
                }
            }
            TvMenu(repo, pagesOf(d), page, menu, { inMenu = it }, ::show, toHome)
            // Nothing on Home to take the focus.
            if (d.library.homeEmpty) LaunchedEffect(visit) {
                withFrameNanos { }
                if (page == Page.HOME) runCatching { menu.requestFocus() }
            }
        }
        held?.let { c ->
            TvCardMenu(
                c, taste.ratings[c.id] ?: 0,
                onOpen = { held = null; open(c, listOf(c), if (page.hasRows) rowAt?.row.orEmpty() else page.name) },
                onRate = { held = null; rate(c.id, it) },
            ) { held = null }
        }
    }
}

/** Drive's menu at the left edge: icons that open into names while the focus is on them. [here] focuses the current page's name. */
@Composable
private fun TvMenu(repo: HomeRepository, pages: List<Page>, page: Page, here: FocusRequester, onFocused: (Boolean) -> Unit, onPick: (Page) -> Unit, toHome: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    // Cards that scroll past the edge go dark under the icons.
    Box(Modifier.width(if (open) 420.dp else 110.dp).fillMaxHeight().background(MenuFade))
    Column(
        Modifier.width(if (open) 236.dp else 76.dp).fillMaxHeight()
            .onFocusChanged { open = it.hasFocus; onFocused(it.hasFocus) }
            // Left always lands on the page that is showing.
            .focusProperties { onEnter = { if (requestedFocusDirection == FocusDirection.Left) runCatching { here.requestFocus() } } }
            .trapFocus(setOf(FocusDirection.Up, FocusDirection.Down, FocusDirection.Left))
            .padding(horizontal = 14.dp, vertical = SafeY),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Who is watching: a press goes back to "Who's watching?".
        val s by repo.state.collectAsState()
        val name = s.session?.label.orEmpty()
        TvPress("$name, switch user", 14.dp, Modifier.padding(bottom = 6.dp), onClick = { repo.switchUser() }) { on ->
            Row(
                Modifier.fillMaxWidth().height(48.dp).clip(RoundedCornerShape(14.dp)).background(if (on) Color.White else Color.Transparent).padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                TvAvatar(s.serverAddress, s.session?.avatar, name, 36.dp)
                if (open) Column {
                    Text(name, color = if (on) Tw.slate900 else Color.White, fontSize = 18.sp, lineHeight = 22.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("Switch user", color = if (on) Tw.slate900 else Color(0xFFA3AEBD), fontSize = 13.sp, lineHeight = 16.sp)
                }
            }
        }
        for (p in pages) MenuItem(p.label, p.icon, open, p == page, if (p == page) Modifier.focusRequester(here) else Modifier) { onPick(p) }
        Spacer(Modifier.weight(1f))
        MenuItem("Home Control", Lucide.Lightbulb, open, false, Modifier, toHome)
    }
}

@Composable
private fun MenuItem(label: String, icon: ImageVector, open: Boolean, here: Boolean, modifier: Modifier, onClick: () -> Unit) {
    TvPress(label, 14.dp, modifier, onClick = onClick) { on ->
        val color = if (on) Tw.slate900 else if (here) Color.White else Color(0xFFA3AEBD)
        Row(
            Modifier.fillMaxWidth().height(44.dp).clip(RoundedCornerShape(14.dp)).background(if (on) Color.White else if (here) Color.White.copy(alpha = 0.1f) else Color.Transparent).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            SIcon(icon, 24.dp, color)
            if (open) Text(label, color = color, fontSize = 18.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Hold Select on a film, series or episode: play it, or say whether you like it. [rating] is 1 liked, -1 disliked. */
@Composable
internal fun TvCardMenu(card: DriveCard, rating: Int, onOpen: () -> Unit, onRate: (Int) -> Unit, onClose: () -> Unit) {
    val whole = card.series != null && card.episode == null
    ModalCard(onDismiss = onClose, maxWidth = 440) {
        // The hold that opened this is still going: its repeats and its release press nothing.
        var armed by remember { mutableStateOf(false) }
        Column(Modifier.onPreviewKeyEvent { e ->
            if (e.isSelect() && e.type == KeyEventType.KeyDown && e.repeat() == 0) armed = true
            e.isSelect() && !armed
        }) {
            Text(card.title, color = Color.White, fontSize = 24.sp, lineHeight = 29.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            (card.episode?.let { "${it.code}, ${it.label}" } ?: card.entry.description?.takeIf { card.wanted })?.let {
                Text(it, color = Tw.slate300, fontSize = 16.sp, lineHeight = 21.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
            }
            Column(Modifier.padding(top = 18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (!card.wanted) MenuButton(if (whole) "Seasons and episodes" else "Play", if (whole) Lucide.List else Lucide.Play, false, Modifier.tvInitialFocus(), onOpen)
                MenuButton(if (rating > 0) "You like this. Take it back" else "Like", Lucide.ThumbsUp, rating > 0, if (card.wanted) Modifier.tvInitialFocus() else Modifier) { onRate(if (rating > 0) 0 else 1) }
                MenuButton(if (rating < 0) "Not for you. Take it back" else if (card.wanted) "Not for me" else "Dislike", Lucide.ThumbsDown, rating < 0) { onRate(if (rating < 0) 0 else -1) }
                MenuButton("Close", null, false, onClick = onClose)
            }
        }
    }
}

@Composable
private fun MenuButton(label: String, icon: ImageVector?, on: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    if (on) BtnPrimary(modifier.fillMaxWidth(), onClick = onClick) { icon?.let { BtnIcon(it, 20.dp) }; BtnText(label, 18) }
    else BtnGhost(modifier.fillMaxWidth(), onClick = onClick) { icon?.let { BtnIcon(it, 20.dp) }; BtnText(label, 18) }
}
