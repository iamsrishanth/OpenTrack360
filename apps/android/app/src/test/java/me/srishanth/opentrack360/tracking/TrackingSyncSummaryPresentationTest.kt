package me.srishanth.opentrack360.tracking

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TrackingSyncSummaryPresentationTest {
    @Test
    fun completedBatchShowsOnlyCountsAndHttpStatus() {
        val message = TrackingSyncSummaryPresentation.message(
            FlushSummary(
                fixesSent = 2,
                stopReason = FlushStopReason.COMPLETE,
                acceptedFixes = 1,
                duplicateFixes = 1,
                rejectedFixes = 0,
                httpStatusCode = 200,
            ),
        )

        assertEquals("Location sync: 1 accepted, 1 duplicate, 0 rejected (HTTP 200).", message)
    }

    @Test
    fun serverRejectionShowsSanitizedStatusAndCode() {
        val message = TrackingSyncSummaryPresentation.message(
            FlushSummary(
                stopReason = FlushStopReason.TRANSPORT_ERROR,
                httpStatusCode = 403,
                errorCode = "sharing_disabled",
            ),
        )

        assertEquals("Location sync failed: HTTP 403 (sharing_disabled).", message)
    }

    @Test
    fun completedBatchShowsWhenTheSyncResultWasReported() {
        val message = TrackingSyncSummaryPresentation.message(
            FlushSummary(
                stopReason = FlushStopReason.COMPLETE,
                acceptedFixes = 1,
                httpStatusCode = 200,
                updatedAtEpochMillis = 2_000L,
            ),
            nowEpochMillis = 12_500L,
        )

        assertEquals(
            "Location sync: 1 accepted, 0 duplicate, 0 rejected (HTTP 200). Sync result 10s ago.",
            message,
        )
    }

    @Test
    fun transportErrorCodeRejectsFreeformText() {
        val failure = TrackingTransportException(400, "invalid code")

        assertNull(failure.errorCode)
    }
}
