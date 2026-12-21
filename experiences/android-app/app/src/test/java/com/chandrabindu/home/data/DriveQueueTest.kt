package com.chandrabindu.home.data

import kotlinx.coroutines.Job
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DriveQueueTest {
    private fun item(id: Int, size: Long = 100, status: UploadStatus = UploadStatus.QUEUED) = UploadItem(id, "f$id", "a", size, status = status)

    @Test fun startsAtMostTwoAtATime() {
        val l = listOf(item(1), item(2), item(3))
        assertEquals(listOf(1, 2), UploadTray.next(l).map { it.id })
        val running = UploadTray.start(UploadTray.start(l, 1), 2)
        assertEquals(emptyList<UploadItem>(), UploadTray.next(running))
        assertEquals(listOf(3), UploadTray.next(UploadTray.done(running, 1)).map { it.id })
    }

    @Test fun progressIsClampedAndOnlyForRunningFiles() {
        val l = UploadTray.start(listOf(item(1), item(2)), 1)
        assertEquals(100, UploadTray.progress(l, 1, 500).first().loaded)
        assertEquals(0, UploadTray.progress(l, 2, 50).last().loaded)
    }

    @Test fun cancelStopsActiveFilesButNotFinishedOnes() {
        val l = UploadTray.done(UploadTray.start(listOf(item(1), item(2)), 1), 1)
        val c = UploadTray.cancel(l, 2)
        assertEquals(UploadStatus.CANCELLED, c.last().status)
        assertEquals(UploadStatus.DONE, UploadTray.cancel(c, 1).first().status)
        assertFalse(UploadTray.busy(c))
    }

    @Test fun failKeepsTheMessageAndClearDropsFinished() {
        val l = UploadTray.fail(UploadTray.start(listOf(item(1), item(2)), 1), 1, DRIVE_UNCONFIRMED)
        assertEquals(DRIVE_UNCONFIRMED, l.first().error)
        assertEquals(listOf(2), UploadTray.clearFinished(l).map { it.id })
    }

    @Test fun overallCountsLiveFilesOnly() {
        assertNull(UploadTray.overall(emptyList()))
        val l = UploadTray.progress(UploadTray.start(listOf(item(1), item(2)), 1), 1, 50)
        assertEquals(0.25f, UploadTray.overall(l)!!, 0.001f)
    }

    @Test fun refusalsAndUnconfirmedUploadsAreNotRetried() {
        assertFalse(UploadTray.retryable(DriveException("no", 403)))
        assertFalse(UploadTray.retryable(DriveException(DRIVE_UNCONFIRMED, 404)))
        assertTrue(UploadTray.retryable(DriveException("x", 409)))
        assertTrue(UploadTray.retryable(DriveException("x", 0)))
        assertTrue(UploadTray.retryable(DriveException("x", 503)))
    }

    @Test fun aMissingLanAddressIsRetriedButAHubLanOnlyIsNot() {
        assertTrue(UploadTray.retryable(DriveException("wifi", 403, lanOnly = true, local = true)))
        assertFalse(UploadTray.retryable(DriveException("lanOnly", 403, lanOnly = true)))
    }

    @Test fun cancelAllStopsAndForgetsEverything() {
        // Like runOne's finally, each job takes itself out of the map the moment it is cancelled.
        val a = Job().also { j -> j.invokeOnCompletion { DriveUploads.jobs.remove(1) } }
        val b = Job().also { j -> j.invokeOnCompletion { DriveUploads.jobs.remove(2) } }
        DriveUploads.jobs[1] = a
        DriveUploads.jobs[2] = b
        DriveUploads._items.value = listOf(item(1, status = UploadStatus.UPLOADING), item(2, status = UploadStatus.UPLOADING), item(3, status = UploadStatus.DONE))
        DriveUploads.cancelAll()
        assertTrue(a.isCancelled && b.isCancelled)
        assertTrue(DriveUploads.jobs.isEmpty())
        assertTrue(DriveUploads.items.value.isEmpty())
    }
}
