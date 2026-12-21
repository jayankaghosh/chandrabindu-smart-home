package com.chandrabindu.home.ui.tv

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.data.MediaTitles
import com.chandrabindu.home.data.Resume
import com.chandrabindu.home.ui.sleek.BtnIcon
import com.chandrabindu.home.ui.sleek.BtnPrimary
import com.chandrabindu.home.ui.sleek.BtnText
import com.chandrabindu.home.ui.sleek.CenterNote
import com.chandrabindu.home.ui.sleek.Lucide
import com.chandrabindu.home.ui.sleek.Rounded2xl
import com.chandrabindu.home.ui.sleek.Tw
import com.chandrabindu.home.ui.sleek.fmtSize
import kotlinx.coroutines.delay

private const val RECENT = 30

/**
 * Theatre: videos only. A backdrop of the focused video with its title and Play or Resume, then
 * rows: Continue watching, Recently added, and one per top-level folder. [watched] changes when
 * a player closes, so the resume places are read again.
 */
@Composable
internal fun TvTheatre(repo: HomeRepository, videos: List<DriveEntry>, watched: Int, firstCard: FocusRequester, onOpen: (DriveEntry, List<DriveEntry>) -> Unit) {
    if (videos.isEmpty()) return CenterNote(Lucide.Film, "No videos yet", "Videos added to the drive show here.")
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences(Resume.PREFS, Context.MODE_PRIVATE) }
    val saved = remember(watched) { prefs.all }
    val rows = remember(videos, saved) {
        listOf(
            TvRowData("Continue watching", MediaTitles.continueWatching(saved, videos)),
            TvRowData("Recently added", videos.take(RECENT)),
        ).filter { it.entries.isNotEmpty() } + MediaTitles.byTopFolder(videos).map { TvRowData(it.first, it.second) }
    }
    fun progress(e: DriveEntry): Float? = Resume.parse(saved[e.path] as? String)?.let { (p, d) -> if (Resume.shouldOffer(p, d)) p.toFloat() / d else null }

    var focused by remember { mutableStateOf(rows.first().entries.first() to rows.first().entries) }
    // The backdrop follows focus only once it settles, so scrolling along a row fetches nothing.
    var hero by remember { mutableStateOf(focused) }
    LaunchedEffect(focused) {
        delay(300)
        hero = focused
    }

    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Hero(repo, hero.first, progress(hero.first)?.let { Resume.parse(saved[hero.first.path] as? String)?.first }) { onOpen(hero.first, hero.second) }
        LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(16.dp), contentPadding = PaddingValues(bottom = 48.dp)) {
            items(rows, key = { it.label }) { row ->
                TvRow(
                    repo, row, if (row === rows.first()) firstCard else null,
                    progress = ::progress, onFocus = { focused = it to row.entries },
                ) { onOpen(it, row.entries) }
            }
        }
    }
}

@Composable
private fun Hero(repo: HomeRepository, e: DriveEntry, resumeAt: Long?, onPlay: () -> Unit) {
    val title = MediaTitles.cleanTitle(e.name)
    // One backdrop at a time: the old one is let go before the next is fetched.
    val bmp by produceState<Bitmap?>(null, e.path) {
        value = null
        value = DriveMedia.bitmap(repo.drive.thumbUrl(e.path, backdrop = true), repo.client.token, 1280, cache = false)
    }
    Box(Modifier.fillMaxWidth().height(230.dp).clip(Rounded2xl).background(tileColor(title))) {
        bmp?.let { Image(it.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color.Black.copy(alpha = 0.88f), Color.Black.copy(alpha = 0.55f), Color.Transparent))))
        Column(Modifier.fillMaxHeight().padding(28.dp).widthIn(max = 560.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val folder = MediaTitles.topFolder(e.path)
            Text(listOfNotNull(folder, fmtSize(e.size)).joinToString("  ·  "), color = Tw.slate300, fontSize = 17.sp, maxLines = 1)
            Box(Modifier.weight(1f))
            BtnPrimary(padding = PaddingValues(horizontal = 22.dp, vertical = 12.dp), onClick = onPlay) {
                BtnIcon(Lucide.Play, 20.dp)
                BtnText(if (resumeAt != null) "Resume from ${Resume.clock(resumeAt)}" else "Play", 18)
            }
        }
    }
}
