package com.chandrabindu.home.ui.tv

import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.ScrollableState
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.createBitmap
import com.chandrabindu.home.data.DriveEntry
import com.chandrabindu.home.data.DriveKind
import com.chandrabindu.home.data.DriveMedia
import com.chandrabindu.home.data.HomeRepository
import com.chandrabindu.home.ui.sleek.Spinner
import com.chandrabindu.home.ui.sleek.Tw
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

// Enough to read on a TV; a bigger file shows its start.
private const val TEXT_LIMIT = 64 * 1024

/** A PDF page by page, or a text file scrolling. Up and down move, Back closes. */
@Composable
internal fun TvDocument(repo: HomeRepository, entry: DriveEntry) {
    if (entry.kind == DriveKind.PDF) TvPdf(repo, entry) else TvText(repo, entry)
}

/** Up and down scroll by most of a screen; past either end goes to [edge] (another page), if any. */
private fun KeyEvent.scrollOrTurn(scroll: ScrollableState, scope: CoroutineScope, viewport: Int, edge: (Int) -> Boolean): Boolean {
    if (type != KeyEventType.KeyDown) return false
    val dir = when (key) {
        Key.DirectionDown, Key.PageDown, Key.MediaFastForward -> 1
        Key.DirectionUp, Key.PageUp, Key.MediaRewind -> -1
        Key.DirectionRight, Key.MediaNext -> return edge(1)
        Key.DirectionLeft, Key.MediaPrevious -> return edge(-1)
        else -> return false
    }
    val atEnd = if (dir > 0) !scroll.canScrollForward else !scroll.canScrollBackward
    if (atEnd && edge(dir)) return true
    scope.launch { scroll.animateScrollBy(dir * viewport * 0.7f) }
    return true
}

@Composable
private fun Caption(text: String, modifier: Modifier) = Text(
    text, color = Color.White.copy(alpha = 0.85f), fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis,
    modifier = modifier.padding(bottom = 27.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.6f)).padding(horizontal = 14.dp, vertical = 6.dp),
)

/** The renderer and its file. PdfRenderer allows one call at a time, so every use holds the lock. */
private class Pdf {
    private var fd: ParcelFileDescriptor? = null
    private var renderer: PdfRenderer? = null
    private var file: File? = null
    private var closed = false

    /** The page count, or null if it won't open (or the screen already closed). */
    @Synchronized fun open(f: File): Int? {
        file = f
        if (closed) { f.delete(); return null }
        return try {
            val d = ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY).also { fd = it }
            PdfRenderer(d).also { renderer = it }.pageCount
        } catch (_: Exception) {
            null
        }
    }

    /** Page [i] at [width] pixels wide, or null if it can't be drawn (too big for memory, say). */
    @Synchronized fun render(i: Int, width: Int): Bitmap? {
        val r = renderer ?: return null
        return try {
            val page = r.openPage(i)
            try {
                // Capped so a very tall page can't ask for a huge bitmap.
                val h = (width.toLong() * page.height / page.width.coerceAtLeast(1)).toInt().coerceIn(1, width * 3)
                createBitmap(width, h).also {
                    it.eraseColor(android.graphics.Color.WHITE)
                    page.render(it, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                }
            } finally {
                page.close()
            }
        } catch (_: OutOfMemoryError) {
            null
        } catch (_: Exception) {
            null
        }
    }

    @Synchronized fun close() {
        closed = true
        runCatching { renderer?.close() }
        runCatching { fd?.close() }
        file?.delete()
        renderer = null
        fd = null
    }
}

@Composable
private fun TvPdf(repo: HomeRepository, entry: DriveEntry) {
    val context = LocalContext.current
    val pdf = remember { Pdf() }
    var pages by remember { mutableIntStateOf(-1) }
    var page by remember { mutableIntStateOf(0) }
    // Off the main thread: close waits for a page still being drawn.
    DisposableEffect(Unit) { onDispose { CoroutineScope(Dispatchers.IO).launch { pdf.close() } } }
    LaunchedEffect(Unit) {
        val f = DriveMedia.toCache(context, repo.drive.fileUrl(entry.path), repo.client.token, entry.name)
        // Not cancellable: if the screen already closed, open() deletes the copy instead of leaving it behind.
        pages = f?.let { withContext(NonCancellable + Dispatchers.IO) { pdf.open(it) } } ?: 0
    }
    val scroll = rememberScrollState()
    val scope = rememberCoroutineScope()
    val fr = rememberKeyFocus()
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val width = constraints.maxWidth
        val viewport = constraints.maxHeight
        // Only the page on screen is held: the last one is let go before the next is drawn.
        val bmp by produceState<Bitmap?>(null, page, pages, width) {
            value = null
            if (pages > 0) value = withContext(Dispatchers.IO) { pdf.render(page, width) }
            scroll.scrollTo(0)
        }
        Box(
            Modifier.fillMaxSize().focusRequester(fr).focusable().onKeyEvent { e ->
                e.scrollOrTurn(scroll, scope, viewport) { dir ->
                    val to = page + dir
                    if (pages > 0 && to in 0 until pages) { page = to; true } else false
                }
            },
            contentAlignment = Alignment.Center,
        ) {
            val b = bmp
            when {
                pages == 0 -> Note("Couldn't open this PDF")
                b != null -> Column(Modifier.fillMaxSize().verticalScroll(scroll)) {
                    Image(b.asImageBitmap(), null, Modifier.fillMaxWidth(), contentScale = ContentScale.FillWidth)
                }
                else -> Spinner(32.dp, Tw.slate400)
            }
            if (pages > 0) Caption("${entry.name}  ${page + 1} / $pages", Modifier.align(Alignment.BottomCenter))
        }
    }
}

@Composable
private fun TvText(repo: HomeRepository, entry: DriveEntry) {
    var failed by remember { mutableStateOf(false) }
    val lines by produceState<List<String>?>(null, entry.path) {
        value = DriveMedia.text(repo.drive.fileUrl(entry.path), repo.client.token, TEXT_LIMIT)?.lines()
        failed = value == null
    }
    val scroll = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val fr = rememberKeyFocus()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val viewport = constraints.maxHeight
        Box(Modifier.fillMaxSize().focusRequester(fr).focusable().onKeyEvent { it.scrollOrTurn(scroll, scope, viewport) { false } }, contentAlignment = Alignment.Center) {
            when (val t = lines) {
                null -> if (failed) Note("Couldn't open this file") else Spinner(32.dp, Tw.slate400)
                // Line by line, so only what's on screen is laid out.
                else -> LazyColumn(Modifier.fillMaxSize(), state = scroll, contentPadding = PaddingValues(horizontal = 64.dp, vertical = 40.dp)) {
                    items(t) { Text(it, color = Tw.slate200, fontSize = 20.sp, lineHeight = 30.sp) }
                }
            }
            Caption(entry.name, Modifier.align(Alignment.BottomCenter))
        }
    }
}
