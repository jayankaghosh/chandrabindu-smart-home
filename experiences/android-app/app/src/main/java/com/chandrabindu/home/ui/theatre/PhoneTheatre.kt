package com.chandrabindu.home.ui.theatre

import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.chandrabindu.home.data.CardWords
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveLibrary
import com.chandrabindu.home.data.DriveRow
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.HomeState
import com.chandrabindu.home.data.Places
import com.chandrabindu.home.ui.ChandrabinduTheme
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.DarkSleek
import com.chandrabindu.home.ui.sleek.LocalSleek
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.SleekDrive
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import kotlin.math.max
import kotlin.math.min
import kotlinx.coroutines.flow.first

/** The bottom bar's grey, and white for the page showing. */
private val BarGrey = Color(0xFFA3AEBD)
private val Side = 16.dp

/** Down over a phone's backdrop: the words start low, so the picture stays clear at the top. */
private val PhoneFade = listOf(Brush.verticalGradient(0f to DriveBg.copy(alpha = 0.3f), 0.32f to DriveBg.copy(alpha = 0.8f), 0.92f to DriveBg))

/** What the bottom bar opens beside the pages with cards. */
private const val ALL_FILES = "ALL"

/**
 * Drive on a phone, always dark: one page at a time over a bottom bar, the same as the web's Theatre on a narrow screen
 * (components/theatre). Back goes to Home, then [onExit]. "All files" is the file browser.
 */
@Composable
fun PhoneTheatre(repo: HomeRepository, s: HomeState, toHome: () -> Unit, onExit: () -> Unit) {
    val lan by repo.lanBase.collectAsState()
    val t = rememberTheatre(repo)
    var at by rememberSaveable { mutableStateOf(Page.HOME.name) }
    // Bumped when something closes: the places are read again.
    var visit by remember { mutableIntStateOf(0) }
    var held by remember { mutableStateOf<Pair<DriveCard, List<DriveCard>>?>(null) }
    val d = t.drive
    // A page that has nothing to show any more, or not yet, is Home.
    val page = d?.let { pagesOf(it) }?.firstOrNull { it.name == at } ?: Page.HOME
    val places = rememberPlaces(repo, visit)

    // Back in the app after a while: something may have been watched on another device meanwhile.
    LifecycleEventEffect(Lifecycle.Event.ON_START) { visit++ }
    BackHandler { if (at == Page.HOME.name) onExit() else at = Page.HOME.name }
    fun close() {
        t.over = null
        visit++
    }

    ChandrabinduTheme(true) {
        CompositionLocalProvider(LocalSleek provides DarkSleek, LocalContentColor provides DarkSleek.text, LocalTextStyle provides LocalTextStyle.current.copy(letterSpacing = 0.sp)) {
            Column(Modifier.fillMaxSize().background(DriveBg)) {
                Box(Modifier.weight(1f).fillMaxWidth().imePadding()) {
                    when {
                        at == ALL_FILES -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).statusBarsPadding().padding(horizontal = Side, vertical = 16.dp)) {
                            PageTitle("All files", null)
                            Spacer(Modifier.height(16.dp))
                            SleekDrive(repo, s)
                        }
                        d == null -> NoDrive(t, lan, 15)
                        places == null -> Unit
                        page.hasRows -> key(page) {
                            val rowsOf = when (page) { Page.FILMS -> d::filmRows; Page.SERIES -> d::seriesRows; else -> d::homeRows }
                            val rows = remember(d, places, t.taste) { rowsOf(places, t.taste) }
                            RowsPage(repo, t, rows, places, { c, cards -> held = c to cards }) { c, row -> t.open(c, row.cards, row.key) }
                        }
                        else -> SearchPage(repo, t, d, places, { c, cards -> held = c to cards }) { c, cards -> t.open(c, cards, page.name) }
                    }
                }
                // The keyboard needs the room.
                if (WindowInsets.ime.getBottom(LocalDensity.current) == 0) BottomBar(d?.let(::pagesOf) ?: listOf(Page.HOME), if (at == ALL_FILES) null else page, at == ALL_FILES, {
                    if (it == Page.SEARCH && at != it.name) t.q = ""
                    at = it.name
                }, { at = ALL_FILES }, toHome)
            }
            when (val o = t.over) {
                is Over.Show -> PhoneSeries(repo, t, o.series, o.playNow, ::close)
                is Over.Play -> PhonePlayer(repo, t, o.entry, o.row, onClose = ::close)
                null -> Unit
            }
            held?.let { (c, cards) ->
                CardMenu(
                    c, t.taste.ratings[c.id] ?: 0, onOpen = { held = null; t.open(c, cards, page.name) }, onRate = { held = null; t.rate(c.id, it) },
                    onForget = { held = null; visit++; t.forget(c) }.takeIf { places != null && DriveLibrary.isContinuing(c, places) },
                ) { held = null }
            }
        }
    }
}

@Composable
private fun PageTitle(title: String, count: String?, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(title, color = Color.White, fontSize = 30.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold, modifier = Modifier.alignByBaseline())
        count?.let { Text(it, color = Tw.slate400, fontSize = 17.sp, modifier = Modifier.alignByBaseline()) }
    }
}

/** Slides sideways when it doesn't all fit. */
@Composable
private fun BottomBar(pages: List<Page>, page: Page?, allFiles: Boolean, onPage: (Page) -> Unit, onAll: () -> Unit, toHome: () -> Unit) {
    BoxWithConstraints(Modifier.fillMaxWidth().background(DriveBg).navigationBarsPadding()) {
        val width = maxWidth
        Row(Modifier.horizontalScroll(rememberScrollState()).widthIn(min = width).height(60.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
            for (p in pages) BarItem(p.icon, p.label, p == page) { onPage(p) }
            BarItem(Lucide.Folder, "All files", allFiles, onAll)
            BarItem(Lucide.Lightbulb, "Home Control", false, toHome)
        }
        Box(Modifier.fillMaxWidth().height(1.dp).background(Color.White.copy(alpha = 0.1f)))
    }
}

@Composable
private fun BarItem(icon: ImageVector, label: String, here: Boolean, onClick: () -> Unit) {
    val color = if (here) Color.White else BarGrey
    Column(
        Modifier.fillMaxHeight().padding(vertical = 5.dp, horizontal = 2.dp).clip(RoundedCornerShape(12.dp)).background(if (here) Color.White.copy(alpha = 0.1f) else Color.Transparent)
            .selectable(here, role = Role.Tab, onClick = onClick).widthIn(min = 62.dp).padding(horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        SIcon(icon, 21.dp, color)
        Text(label, color = color, fontSize = 10.sp, lineHeight = 14.sp, maxLines = 1, modifier = Modifier.padding(top = 3.dp))
    }
}

/** Home, Films and Series: what the first card is about over its picture, then the rows, all one scroll. */
@Composable
private fun RowsPage(repo: HomeRepository, t: Theatre, rows: List<DriveRow>, places: Places, onHold: (DriveCard, List<DriveCard>) -> Unit, onOpen: (DriveCard, DriveRow) -> Unit) {
    if (rows.isEmpty()) return Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) { CenterNote(Lucide.Film, "No films yet", "Films and series added to the drive show here.") }
    val hero = rows.first().cards.first()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val high = maxHeight
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
            item(key = "hero") {
                Box(Modifier.fillMaxWidth().clickable(remember { MutableInteractionSource() }, null) { onOpen(hero, rows.first()) }) {
                    Box(Modifier.matchParentSize()) { Backdrop(repo, t.folders, hero, PhoneFade) }
                    val w = remember(hero, places) { CardWords.of(hero, places) }
                    Column(
                        Modifier.fillMaxWidth().heightIn(min = high * 0.5f).statusBarsPadding().padding(start = Side, end = Side, top = 24.dp, bottom = 16.dp).widthIn(max = 620.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.Bottom),
                    ) {
                        Text(w.title, color = Color.White, fontSize = 32.sp, lineHeight = 37.sp, fontWeight = FontWeight.ExtraBold, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        if (w.info.isNotEmpty()) Text(w.info, color = Tw.slate300, fontSize = 17.sp, lineHeight = 22.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        w.about?.let { Text(it, color = Tw.slate200, fontSize = 17.sp, lineHeight = 23.sp, maxLines = 3, overflow = TextOverflow.Ellipsis) }
                        val rating = t.taste.ratings[hero.id] ?: 0
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (rating != 0) SIcon(if (rating > 0) Lucide.ThumbsUp else Lucide.ThumbsDown, 16.dp, Tw.slate300)
                            Text(if (rating > 0) "You like this" else if (rating < 0) "Not for you" else "Hold a card to like or dislike", color = Tw.slate400, fontSize = 15.sp, lineHeight = 20.sp)
                        }
                    }
                }
            }
            items(rows, key = { it.key }) { row ->
                // Continue watching lies down, as it shows how far in you are; every other row stands.
                val lying = row.key == "continue"
                Text(
                    row.label, color = Color.White, fontSize = 18.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(start = Side, end = Side, top = 12.dp, bottom = 8.dp).semantics { heading() },
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(horizontal = Side)) {
                    items(row.cards, key = { it.id }) { c ->
                        PhoneCard(repo, t, c, places, if (lying) 212f / 119f else 120f / 180f, words = lying, Modifier.width(if (lying) 212.dp else 120.dp), { onHold(c, row.cards) }) { onOpen(c, row) }
                    }
                }
            }
        }
    }
}

/** One card. A tap opens it, a long press asks whether you like it. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PhoneCard(repo: HomeRepository, t: Theatre, card: DriveCard, places: Places, shape: Float, words: Boolean, modifier: Modifier, onHold: () -> Unit, onOpen: () -> Unit) {
    val d = remember(card, places) { CardWords.of(card, places) }
    Column(
        modifier.semantics(mergeDescendants = true) { contentDescription = card.title }
            .combinedClickable(onLongClickLabel = "Like or dislike", onLongClick = onHold, onClick = onOpen, role = Role.Button),
    ) {
        CardPicture(repo, t.folders, card, tall = shape < 1f, d.progress, Modifier.fillMaxWidth().aspectRatio(shape))
        if (words) {
            Text(card.title, color = Color.White, fontSize = 15.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
            Text(d.under, color = Tw.slate400, fontSize = 13.sp, lineHeight = 17.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun CardGrid(repo: HomeRepository, t: Theatre, cards: List<DriveCard>, places: Places, shape: Float, words: Boolean, onHold: (DriveCard) -> Unit, onOpen: (DriveCard) -> Unit) {
    LazyVerticalGrid(
        GridCells.Adaptive(140.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(start = Side, end = Side, top = 14.dp, bottom = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        items(cards, key = { it.id }) { c -> PhoneCard(repo, t, c, places, shape, words, Modifier, { onHold(c) }) { onOpen(c) } }
    }
}

/**
 * Every film and series by title, genre or year, looked up on the phone. "Search with AI" asks the hub, which keeps
 * what it finds, so the phone then finds it too.
 */
@Composable
private fun SearchPage(repo: HomeRepository, t: Theatre, d: DriveLibrary, places: Places, onHold: (DriveCard, List<DriveCard>) -> Unit, onOpen: (DriveCard, List<DriveCard>) -> Unit) {
    val cards = remember(t.q, d) { d.find(t.q) }
    val keyboard = LocalSoftwareKeyboardController.current
    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Column(Modifier.padding(start = Side, end = Side, top = 16.dp)) {
            PageTitle("Search", null)
            BasicTextField(
                t.q, { t.q = it }, singleLine = true, textStyle = LocalTextStyle.current.copy(color = Color.White, fontSize = 22.sp), cursorBrush = SolidColor(Accent),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search, autoCorrectEnabled = false), keyboardActions = KeyboardActions(onSearch = { keyboard?.hide() }),
                modifier = Modifier.fillMaxWidth().padding(top = 12.dp).semantics { contentDescription = "Search the drive" }
                    .drawBehind { drawLine(Color.White.copy(alpha = 0.3f), Offset(0f, size.height), Offset(size.width, size.height), 2.dp.toPx()) },
                decorationBox = { field ->
                    Row(Modifier.height(48.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) {
                            if (t.q.isEmpty()) Text("Title, genre or year", color = Tw.slate400, fontSize = 22.sp)
                            field()
                        }
                        if (t.q.isNotEmpty()) Box(Modifier.size(48.dp).clip(CircleShape).clickable(onClickLabel = "Clear", role = Role.Button) { t.q = "" }, contentAlignment = Alignment.Center) { SIcon(Lucide.X, 20.dp, Tw.slate300) }
                    }
                },
            )
            if (t.q.isNotBlank()) Row(
                Modifier.padding(top = 14.dp).height(44.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.12f))
                    .clickable(enabled = !t.asking, role = Role.Button) { keyboard?.hide(); t.askAi() }.padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (t.asking) Spinner(20.dp, Tw.amber300) else SIcon(Lucide.Sparkles, 20.dp, Tw.amber300)
                Text(if (t.asking) "Searching…" else "Search with AI", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Medium)
            }
        }
        if (cards.isEmpty()) Text("Nothing on the drive matches that", color = Tw.slate400, fontSize = 17.sp, modifier = Modifier.padding(Side))
        else key(t.q) { CardGrid(repo, t, cards, places, 16f / 9f, words = true, onHold = { onHold(it, cards) }) { onOpen(it, cards) } }
    }
}
