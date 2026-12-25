package com.chandrabindu.home.ui.theatre

import androidx.activity.compose.BackHandler
import androidx.annotation.OptIn
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.DriveCard
import com.chandrabindu.home.data.Episode
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.Places
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.data.Series
import com.chandrabindu.home.data.SeriesProgress
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.SIcon
import com.chandrabindu.home.ui.sleek.Tw
import kotlin.coroutines.resume
import kotlin.math.max
import kotlinx.coroutines.flow.first

private val Small = Color(0xFFA3AEBD)
private val Selected = Accent.copy(alpha = 0.25f)

/** A series on a phone, over the page it was opened from: what it's about, Resume, the seasons, and the chosen season's episodes. [playNow] plays that one at once, and closes with the player. */
@Composable
internal fun PhoneSeries(repo: HomeRepository, t: Theatre, series: Series, playNow: Episode?, onClose: () -> Unit) {
    var playing by remember {
        mutableStateOf(playNow?.let { ep ->
            val resume = series.resume(SeriesProgress.parse(repo.places.read().series[series.id]))
            ep to resume?.takeIf { it.first == ep }?.second
        })
    }
    var visit by remember { mutableIntStateOf(0) }
    // Taps between its parts stop here, not on the page behind.
    if (playNow == null) Box(Modifier.fillMaxSize().background(DriveBg).pointerInput(Unit) { detectTapGestures { } }) {
        BackHandler(onBack = onClose)
        val places = rememberPlaces(repo, visit)
        if (places != null) SeriesPage(repo, t, series, places, onClose) { ep, at -> if (repo.lanBase.value == null) repo.show(LAN_ONLY) else playing = ep to at }
    }
    playing?.let { (ep, at) ->
        PhonePlayer(repo, t, ep.entry, series.entries, series, at, remember { seriesSaver(repo, series) }, { series.id }) {
            if (playNow != null) onClose()
            else {
                playing = null
                visit++
            }
        }
    }
}

@Composable
private fun SeriesPage(repo: HomeRepository, t: Theatre, series: Series, places: Places, onClose: () -> Unit, play: (Episode, Long?) -> Unit) {
    val progress = remember(places) { SeriesProgress.parse(places.series[series.id]) }
    val resume = remember(places) { series.resume(progress) }
    val main = resume?.first ?: series.episodes.first()
    var season by remember { mutableIntStateOf(main.season) }
    var held by remember { mutableStateOf<Episode?>(null) }
    val ratings = t.taste.ratings
    Backdrop(repo, t.folders, remember(series) { DriveCard(series.episodes.first().entry, series) }, SeriesFade)
    LazyColumn(Modifier.fillMaxSize().safeDrawingPadding(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 40.dp)) {
        item(key = "about") {
            Row(Modifier.clip(CircleShape).clickable(role = Role.Button, onClick = onClose).padding(vertical = 12.dp, horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                SIcon(Lucide.ChevronLeft, 22.dp, Color.White)
                Text("Back", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Medium)
            }
            Text(series.title, color = Color.White, fontSize = 34.sp, lineHeight = 39.sp, fontWeight = FontWeight.ExtraBold, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
            Text(listOfNotNull(series.year, series.info).joinToString("  ·  "), color = Tw.slate300, fontSize = 16.sp, lineHeight = 22.sp, modifier = Modifier.padding(top = 4.dp))
            series.description?.let { Text(it, color = Tw.slate300, fontSize = 15.sp, lineHeight = 21.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 6.dp)) }
            val now = progress?.takeIf { resume != null && resume.second > 0 }
            Row(
                Modifier.padding(top = 14.dp).widthIn(max = 480.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White.copy(alpha = 0.14f)).clickable(role = Role.Button) { play(main, resume?.second ?: 0) }
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(13.dp),
            ) {
                SIcon(Lucide.Play, 22.dp, Color.White)
                Column(Modifier.weight(1f)) {
                    Text("${if (now != null) "Resume" else "Play"} ${main.code}", color = Color.White, fontSize = 18.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                    Text(listOfNotNull(main.label, now?.let { Resume.timeLeft(it.pos, it.dur) }).joinToString("  ·  "), color = Small, fontSize = 14.sp, lineHeight = 18.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    now?.takeIf { it.dur > 0 }?.let { ProgressLine(it.pos.toFloat() / it.dur, Modifier.padding(top = 6.dp), 4.dp, Accent) }
                }
            }
            Row(Modifier.padding(top = 10.dp).widthIn(max = 480.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                for (v in listOf(1, -1)) {
                    val picked = ratings[series.id] == v
                    Row(
                        Modifier.weight(1f).height(44.dp).clip(RoundedCornerShape(12.dp)).background(if (picked) Selected else Color.White.copy(alpha = 0.08f)).clickable(role = Role.Button) { t.rate(series.id, if (picked) 0 else v) },
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                    ) {
                        SIcon(if (v > 0) Lucide.ThumbsUp else Lucide.ThumbsDown, 18.dp, Color.White)
                        Text(if (v > 0) (if (picked) "Liked" else "Like") else if (picked) "Disliked" else "Dislike", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
        item(key = "seasons") {
            LazyRow(Modifier.padding(top = 16.dp, bottom = 8.dp), rememberLazyListState(series.seasons.indexOf(season).coerceAtLeast(0)), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(series.seasons, key = { it }) { n ->
                    Column(
                        Modifier.height(54.dp).clip(RoundedCornerShape(14.dp)).background(if (n == season) Selected else Color.White.copy(alpha = 0.08f)).selectable(n == season, role = Role.Tab) { season = n }.padding(horizontal = 16.dp),
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Text(Series.seasonLabel(n), color = Color.White, fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                        Text(Resume.seasonInfo(series.season(n), places.films), color = Small, fontSize = 13.sp, lineHeight = 17.sp, maxLines = 1)
                    }
                }
            }
        }
        items(series.season(season), key = { it.entry.path }) { ep ->
            EpisodeRow(repo, ep, Resume.parse(places.films[ep.entry.path]), ratings[ep.entry.path] ?: 0, { held = ep }) { play(ep, null) }
        }
    }
    held?.let { ep ->
        CardMenu(DriveCard(ep.entry, series, ep), ratings[ep.entry.path] ?: 0, onOpen = { held = null; play(ep, null) }, onRate = { held = null; t.rate(ep.entry.path, it) }) { held = null }
    }
}

/** An episode: a frame of it, its number and title, how far in you are ([place] is the position and length), and what it is about. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun EpisodeRow(repo: HomeRepository, ep: Episode, place: Pair<Long, Long>?, rating: Int, onHold: () -> Unit, onClick: () -> Unit) {
    val seen = place != null && Resume.watched(place.first, place.second)
    val at = place?.takeIf { Resume.shouldOffer(it.first, it.second) }
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).combinedClickable(onLongClickLabel = "Like or dislike", onLongClick = onHold, onClick = onClick, role = Role.Button).padding(vertical = 9.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box(Modifier.size(128.dp, 72.dp).clip(RoundedCornerShape(10.dp)).background(Color(0xFF1C1C24))) {
            Thumb(repo, ep.entry.path, Modifier.fillMaxSize())
            at?.let { (pos, dur) -> ProgressLine(pos.toFloat() / dur, Modifier.align(Alignment.BottomCenter).padding(start = 6.dp, end = 6.dp, bottom = 5.dp), 4.dp, Accent) }
        }
        Column(Modifier.weight(1f)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("${ep.number}. ${ep.label}", color = Color.White, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                if (rating != 0) SIcon(if (rating > 0) Lucide.ThumbsUp else Lucide.ThumbsDown, 17.dp, Tw.slate300)
                if (seen) SIcon(Lucide.Check, 20.dp, Accent, Modifier.size(20.dp).semantics { contentDescription = "Watched" })
            }
            at?.let { Text(Resume.timeLeft(it.first, it.second), color = Tw.sky400, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.Medium) }
            ep.description?.let { Text(it, color = Small, fontSize = 14.sp, lineHeight = 19.sp, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp)) }
        }
    }
}
