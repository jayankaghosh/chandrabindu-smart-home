package com.chandrabindu.home.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import androidx.core.content.ContextCompat
import com.chandrabindu.home.App
import com.chandrabindu.home.DriveUploadService
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * The app-wide upload queue. It runs on the repository's scope, not a screen's, and the
 * foreground [DriveUploadService] keeps the process alive while files are going.
 */
object DriveUploads {
    internal val _items = MutableStateFlow<List<UploadItem>>(emptyList())
    val items: StateFlow<List<UploadItem>> = _items.asStateFlow()

    internal val jobs = mutableMapOf<Int, Job>()
    private val sources = mutableMapOf<Int, Uri>()
    // Items holding a persisted read grant on their Uri, released when the item ends.
    private val granted = mutableSetOf<Int>()
    private var seq = 0

    private fun info(context: Context, uri: Uri): Pair<String, Long>? =
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst() && !c.isNull(1)) c.getString(0).orEmpty() to c.getLong(1) else null
        }?.takeIf { it.first.isNotBlank() && it.second >= 0 }

    fun add(context: Context, uris: List<Uri>, dir: String) {
        val app = context.applicationContext
        var any = false
        for (uri in uris) {
            val i = info(app, uri)
            val id = ++seq
            if (i == null) {
                _items.update { it + UploadItem(id, "File", dir, 0, status = UploadStatus.FAILED, error = "Can't read that file.") }
                continue
            }
            sources[id] = uri
            // The picker's grant dies with the activity, and every chunk reopens the Uri.
            if (runCatching { app.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }.isSuccess) granted += id
            _items.update { it + UploadItem(id, i.first, dir, i.second) }
            any = true
        }
        if (!any) return
        // The service is what lets uploads outlive the screen; a refused start still uploads while the app is open.
        runCatching { ContextCompat.startForegroundService(app, Intent(app, DriveUploadService::class.java)) }
        pump(app)
    }

    private fun pump(app: Context) {
        for (item in UploadTray.next(_items.value)) {
            _items.update { UploadTray.start(it, item.id) }
            jobs[item.id] = App.repo.scope.launch { runOne(app, item) }
        }
    }

    private suspend fun runOne(app: Context, item: UploadItem) {
        val uri = sources[item.id] ?: return
        var last = 0L
        try {
            var attempt = 0
            while (true) {
                try {
                    App.repo.drive.upload(app.contentResolver, uri, item.dir) { n ->
                        // Keep the state calm: a few hundred KB between updates.
                        if (n == item.size || n - last >= 256 * 1024 || n < last) {
                            last = n
                            _items.update { UploadTray.progress(it, item.id, n) }
                        }
                    }
                    _items.update { UploadTray.done(it, item.id) }
                    break
                } catch (e: DriveException) {
                    if (attempt >= UploadTray.RETRIES || !UploadTray.retryable(e)) throw e
                    delay(800L shl attempt++)
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: DriveException) {
            _items.update { UploadTray.fail(it, item.id, e.message ?: "Upload failed") }
        } catch (e: Exception) {
            _items.update { UploadTray.fail(it, item.id, "Upload failed") }
        } finally {
            jobs.remove(item.id)
            forget(item.id)
            pump(app)
        }
    }

    fun cancel(id: Int) {
        _items.update { UploadTray.cancel(it, id) }
        jobs.remove(id)?.cancel()
        forget(id)
    }

    /** Stop and forget everything (sign-out): nothing may upload later under someone else's token. */
    fun cancelAll() {
        // Empty first, so a cancelled job's finally finds nothing queued to start.
        _items.value = emptyList()
        sources.keys.toList().forEach(::forget)
        // A cancel can run that job's finally inline, which removes it from [jobs]: iterate a copy.
        jobs.values.toList().forEach { it.cancel() }
        jobs.clear()
    }

    private fun forget(id: Int) {
        val uri = sources.remove(id) ?: return
        // The same file can be queued twice; keep the grant while another item still needs it.
        if (granted.remove(id) && uri !in sources.values) {
            runCatching { App.instance.contentResolver.releasePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
        }
    }

    fun clearFinished() = _items.update { UploadTray.clearFinished(it) }
}
