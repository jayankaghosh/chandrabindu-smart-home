package com.chandrabindu.home.ui.tv

import android.graphics.Bitmap
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.LocalBringIntoViewSpec
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.Episode
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Places
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.SeriesProgress
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.theatre.Accent
import com.chandrabindu.home.ui.theatre.Backdrop
import com.chandrabindu.home.ui.theatre.CardMenu
import com.chandrabindu.home.ui.theatre.DriveBg
import com.chandrabindu.home.ui.theatre.DriveFolders
import com.chandrabindu.home.ui.theatre.LAN_ONLY
import com.chandrabindu.home.ui.theatre.ProgressLine
import com.chandrabindu.home.ui.theatre.SeriesFade
import com.chandrabindu.home.ui.theatre.rememberPlaces
import com.chandrabindu.home.ui.theatre.seriesSaver
import kotlinx.coroutines.launch

/** An episode and the gap under it. */
private val EpisodeRow = 126.dp
private val Small = Color(0xFFA3AEBD)
private val Selected = Accent.copy(alpha = 0.25f)

/**
 * A series, full screen: what it's about, Resume and the seasons on the left, every episode in one list on the right.
 * Moving along the seasons scrolls the list, and moving down the list moves the season along. Where it was left is kept
 * per person and series, saved as the player goes. [playNow] plays that one at once, and closes with the player.
 */
@Composable
internal fun TvSeriesScreen(
    repo: HomeRepository, folders: DriveFolders, series: Series, playNow: Episode?, ratings: Map<String, Int>, onRate: (String, Int) -> Unit, onClose: () -> Unit,
) {
    var playing by remember {
        mutableStateOf(playNow?.let { ep ->
            val resume = series.resume(SeriesProgress.parse(repo.places.read().series[series.id]))
            ep to resume?.takeIf { it.first == ep }?.second
        })
    }
    // The episode watched last, to come back to.
    var watched by remember { mutableStateOf<String?>(null) }
    Box(Modifier.fillMaxSize().background(DriveBg))
    playing?.let { (ep, at) ->
        TvPlayer(repo, folders, ep.entry, series.entries, series, at, remember { seriesSaver(repo, series) }, { series.id }, ratings, onRate) { last ->
            if (playNow != null) onClose()
            else {
                watched = last.path
                playing = null
            }
        }
        return
    }
    BackHandler(onBack = onClose)
    val places = rememberPlaces(repo) ?: return
    SeriesPage(repo, folders, series, places, watched, ratings, onRate) { ep, at ->
        if (repo.lanBase.value == null) repo.show(LAN_ONLY) else playing = ep to at
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun SeriesPage(
    repo: HomeRepository, folders: DriveFolders, series: Series, places: Places, watched: String?, ratings: Map<String, Int>, onRate: (String, Int) -> Unit,
    play: (Episode, Long?) -> Unit,
) {
    val progress = remember { SeriesProgress.parse(places.series[series.id]) }
    val resume = remember { series.resume(progress) }
    val main = resume?.first ?: series.episodes.first()
    val mainAt = series.episodes.indexOf(main)
    /** The episode Right goes to. */
    var aim by remember { mutableIntStateOf(series.episodes.indexOfFirst { it.entry.path == watched }.takeIf { it >= 0 } ?: mainAt) }
    var season by remember { mutableIntStateOf(series.episodes[aim].season) }
    var held by remember { mutableStateOf<Episode?>(null) }
    val top = remember { FocusRequester() }
    val aimed = remember { FocusRequester() }
    val seasonNow = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    // The episode before the focused one stays in view, cut at the top of the screen.
    val (row, safe) = with(LocalDensity.current) { EpisodeRow.toPx() to SafeY.roundToPx() }
    val list = rememberLazyListState((aim - 1).coerceAtLeast(0), if (aim > 0) safe else 0)
    fun pickSeason(n: Int) {
        // Already on it: coming back from an episode keeps the list where it is.
        if (n == season) return
        season = n
        aim = if (main.season == n && resume != null) mainAt else series.episodes.indexOfFirst { it.season == n }
        val i = aim
        scope.launch { list.scrollToItem((i - 1).coerceAtLeast(0), if (i > 0) safe else 0) }
    }
    // Resume, or after the player the episode watched last.
    LaunchedEffect(Unit) {
        withFrameNanos { }
        runCatching { (if (watched == null) top else aimed).requestFocus() }
    }

    Backdrop(repo, folders, remember(series) { DriveCard(series.episodes.first().entry, series) }, SeriesFade)
    Box(Modifier.fillMaxSize()) {
        Column(
            Modifier.padding(start = 48.dp, top = 30.dp, bottom = SafeY).width(278.dp).fillMaxHeight()
                .focusProperties { onEnter = { if (requestedFocusDirection == FocusDirection.Left) runCatching { seasonNow.requestFocus() } } }
                .trapFocus(setOf(FocusDirection.Up, FocusDirection.Down, FocusDirection.Left)),
        ) {
            Text(series.title, color = Color.White, fontSize = 38.sp, lineHeight = 42.sp, fontWeight = FontWeight.ExtraBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(listOfNotNull(series.year, series.info).joinToString("  ·  "), color = Tw.slate300, fontSize = 16.sp, lineHeight = 22.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
            series.description?.let { Text(it, color = Tw.slate300, fontSize = 15.sp, lineHeight = 20.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 6.dp)) }
            val now = progress?.takeIf { resume != null && resume.second > 0 }
            val verb = "${if (now != null) "Resume" else "Play"} ${main.code}"
            TvPress("$verb. ${main.label}", 14.dp, Modifier.padding(top = 14.dp).focusRequester(top), grow = 1.02f, onClick = { play(main, resume?.second ?: 0) }) { on ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(if (on) Color.White else Color.White.copy(alpha = 0.14f)).padding(horizontal = 16.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(13.dp),
                ) {
                    SIcon(Lucide.Play, 22.dp, ink(on))
                    Column(Modifier.weight(1f)) {
                        Text(verb, color = ink(on), fontSize = 18.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                        SmallText(listOfNotNull(main.label, now?.let { Resume.timeLeft(it.pos, it.dur) }).joinToString("  ·  "), on)
                        now?.takeIf { it.dur > 0 }?.let { ProgressLine(it.pos.toFloat() / it.dur, Modifier.padding(top = 6.dp), 4.dp, Accent) }
                    }
                }
            }
            Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                for (v in listOf(1, -1)) {
                    val picked = ratings[series.id] == v
                    val label = if (v > 0) (if (picked) "Liked" else "Like") else if (picked) "Disliked" else "Dislike"
                    TvPress(label, 12.dp, Modifier.weight(1f), grow = 1.03f, onClick = { onRate(series.id, if (picked) 0 else v) }) { on ->
                        Row(
                            Modifier.fillMaxWidth().height(38.dp).clip(RoundedCornerShape(12.dp)).background(if (on) Color.White else if (picked) Selected else Color.White.copy(alpha = 0.08f)),
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                        ) {
                            SIcon(if (v > 0) Lucide.ThumbsUp else Lucide.ThumbsDown, 18.dp, ink(on))
                            Text(label, color = ink(on), fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
            // The rest of the height; more seasons than fit scroll.
            Column(Modifier.weight(1f).padding(top = 10.dp).verticalScroll(rememberScrollState()).padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                for (n in series.seasons) {
                    val sel = n == season
                    TvPress(
                        Series.seasonLabel(n), 14.dp, if (sel) Modifier.focusRequester(seasonNow) else Modifier, onFocus = { pickSeason(n) }, onClick = { runCatching { aimed.requestFocus() } },
                    ) { on ->
                        Row(
                            Modifier.fillMaxWidth().height(54.dp).clip(RoundedCornerShape(14.dp)).background(if (on) Color.White else if (sel) Selected else Color.Transparent).padding(horizontal = 16.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(Series.seasonLabel(n), color = ink(on), fontSize = 18.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                                SmallText(series.season(n).let { eps -> Resume.seasonInfo(eps, places.films) }, on)
                            }
                            if (sel) SIcon(Lucide.ChevronRight, 20.dp, ink(on))
                        }
                    }
                }
            }
        }
        CompositionLocalProvider(LocalBringIntoViewSpec provides remember(row) { FocusAt { row } }) {
            LazyColumn(
                Modifier.padding(start = 350.dp).fillMaxSize()
                    .focusProperties { onEnter = { if (requestedFocusDirection == FocusDirection.Right) runCatching { aimed.requestFocus() } } }
                    .trapFocus(setOf(FocusDirection.Up, FocusDirection.Down, FocusDirection.Right)),
                state = list, contentPadding = PaddingValues(start = 12.dp, end = 48.dp, top = SafeY, bottom = SafeY),
            ) {
                itemsIndexed(series.episodes, key = { _, e -> e.entry.path }) { i, ep ->
                    EpisodeCard(
                        repo, ep, Resume.parse(places.films[ep.entry.path]), ratings[ep.entry.path] ?: 0, if (i == aim) Modifier.focusRequester(aimed) else Modifier,
                        onFocus = { aim = i; season = ep.season }, onHold = { held = ep },
                    ) { play(ep, null) }
                }
            }
        }
    }
    held?.let { ep ->
        CardMenu(DriveCard(ep.entry, series, ep), ratings[ep.entry.path] ?: 0, onOpen = { held = null; play(ep, null) }, onRate = { held = null; onRate(ep.entry.path, it) }) { held = null }
    }
}

private fun ink(on: Boolean) = if (on) Tw.slate900 else Color.White

@Composable
private fun SmallText(text: String, on: Boolean) = Text(text, color = if (on) Tw.slate500 else Small, fontSize = 14.sp, lineHeight = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)

/** An episode: a frame of it, its number and title, how far in you are ([place] is the position and length), and what happens. */
@Composable
private fun EpisodeCard(repo: HomeRepository, ep: Episode, place: Pair<Long, Long>?, rating: Int, modifier: Modifier, onFocus: () -> Unit, onHold: () -> Unit, onClick: () -> Unit) {
    val seen = place != null && Resume.watched(place.first, place.second)
    val at = place?.takeIf { Resume.shouldOffer(it.first, it.second) }
    val bmp by produceState<Bitmap?>(null, ep.entry.path) { value = DriveMedia.bitmap(repo.drive.thumbUrl(ep.entry.path), repo.client.token, 480) }
    val name = "${ep.number}. ${ep.label}"
    Box(Modifier.height(EpisodeRow)) {
        TvPress(listOfNotNull(name, "Watched".takeIf { seen }, ep.description).joinToString(". "), 16.dp, modifier, onHold = onHold, onFocus = onFocus, onClick = onClick) { on ->
            Row(
                Modifier.fillMaxWidth().height(EpisodeRow - 4.dp).clip(RoundedCornerShape(16.dp)).background(if (on) Color.White.copy(alpha = 0.13f) else Color.Transparent).padding(9.dp),
                horizontalArrangement = Arrangement.spacedBy(18.dp),
            ) {
                Box(Modifier.size(185.dp, 104.dp).clip(RoundedCornerShape(10.dp)).background(Color(0xFF1C1C24)), contentAlignment = Alignment.Center) {
                    bmp?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
                    if (on) Box(Modifier.fillMaxSize().background(Color(0x52050509)), contentAlignment = Alignment.Center) { SIcon(Lucide.Play, 34.dp, Color.White) }
                    at?.let { (pos, dur) -> ProgressLine(pos.toFloat() / dur, Modifier.align(Alignment.BottomCenter).padding(start = 8.dp, end = 8.dp, bottom = 7.dp), 4.dp, Accent) }
                }
                Column(Modifier.weight(1f).padding(top = 3.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(name, color = Color.White, fontSize = 19.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                        if (rating != 0) SIcon(if (rating > 0) Lucide.ThumbsUp else Lucide.ThumbsDown, 18.dp, Tw.slate300)
                        if (at != null) Text(Resume.timeLeft(at.first, at.second), color = Tw.sky400, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                        else if (seen) SIcon(Lucide.Check, 20.dp, Accent)
                    }
                    ep.description?.let { Text(it, color = if (on) Tw.slate200 else Small, fontSize = 16.sp, lineHeight = 21.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp)) }
                }
            }
        }
    }
}
