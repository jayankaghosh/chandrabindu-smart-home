package com.chandrabindu.home.data

enum class UploadStatus { QUEUED, UPLOADING, DONE, FAILED, CANCELLED }

data class UploadItem(
    val id: Int,
    val name: String,
    val dir: String,
    val size: Long,
    val loaded: Long = 0,
    val status: UploadStatus = UploadStatus.QUEUED,
    val error: String? = null,
)

/** The upload tray's state changes, pure so they can be tested (the web's uploadQueue.ts). */
object UploadTray {
    const val CONCURRENCY = 2
    const val RETRIES = 3

    private fun List<UploadItem>.change(id: Int, f: (UploadItem) -> UploadItem) = map { if (it.id == id) f(it) else it }

    private fun UploadItem.active() = status == UploadStatus.QUEUED || status == UploadStatus.UPLOADING

    fun busy(items: List<UploadItem>) = items.any { it.active() }

    /** The next files to start so that at most [CONCURRENCY] run at once, oldest first. */
    fun next(items: List<UploadItem>): List<UploadItem> =
        items.filter { it.status == UploadStatus.QUEUED }.take((CONCURRENCY - items.count { it.status == UploadStatus.UPLOADING }).coerceAtLeast(0))

    fun start(items: List<UploadItem>, id: Int) = items.change(id) { if (it.status == UploadStatus.QUEUED) it.copy(status = UploadStatus.UPLOADING, loaded = 0, error = null) else it }

    fun progress(items: List<UploadItem>, id: Int, loaded: Long) =
        items.change(id) { if (it.status == UploadStatus.UPLOADING) it.copy(loaded = loaded.coerceIn(0, it.size)) else it }

    fun done(items: List<UploadItem>, id: Int) = items.change(id) { if (it.status == UploadStatus.UPLOADING) it.copy(status = UploadStatus.DONE, loaded = it.size) else it }

    fun fail(items: List<UploadItem>, id: Int, error: String) = items.change(id) { if (it.active()) it.copy(status = UploadStatus.FAILED, error = error) else it }

    /** A queued or running file stops; finished ones are left alone. */
    fun cancel(items: List<UploadItem>, id: Int) = items.change(id) { if (it.active()) it.copy(status = UploadStatus.CANCELLED) else it }

    /** Forget finished, failed and cancelled files, keeping the tray short. */
    fun clearFinished(items: List<UploadItem>) = items.filter { it.active() }

    /** 0..1 over the files still going or just done; null when nothing is in flight. */
    fun overall(items: List<UploadItem>): Float? {
        if (!busy(items)) return null
        val live = items.filter { it.status != UploadStatus.CANCELLED && it.status != UploadStatus.FAILED }
        val total = live.sumOf { it.size }
        return if (total == 0L) 0f else (live.sumOf { it.loaded }.toDouble() / total).toFloat()
    }

    /** A retry can't fix a refusal (4xx other than 409/413) or an unconfirmed upload. */
    fun retryable(e: DriveException) = !(e.status in 400..499 && e.status != 409 && e.status != 413) && e.message != DRIVE_UNCONFIRMED
}
