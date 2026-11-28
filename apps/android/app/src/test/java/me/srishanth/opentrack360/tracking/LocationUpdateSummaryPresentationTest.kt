package me.srishanth.opentrack360.tracking

import org.junit.Assert.assertEquals
import org.junit.Test

class LocationUpdateSummaryPresentationTest {
    @Test
    fun duplicateFixShowsProviderAndCaptureAgeWithoutLocationData() {
        val message = LocationUpdateSummaryPresentation.message(
            LocationUpdateSummary(
                stage = LocationUpdateStage.DUPLICATE,
                speedAvailable = true,
                provider = "passive",
                fixAgeSeconds = 141,
                updatedAtEpochMillis = 1_000L,
            ),
            nowEpochMillis = 1_000L,
        )

        assertEquals(
            "Duplicate location update ignored. Last callback just now. Provider passive. " +
                "Fix timestamp 2m 21s old. Speed data present.",
            message,
        )
    }

    @Test
    fun rejectedFixShowsOnlyReasonAndSafeMetadata() {
        val message = LocationUpdateSummaryPresentation.message(
            LocationUpdateSummary(
                stage = LocationUpdateStage.REJECTED,
                reasonCode = SampleRejection.TOO_OLD.name,
                speedAvailable = true,
                updatedAtEpochMillis = 10_000L,
            ),
            nowEpochMillis = 18_000L,
        )

        assertEquals(
            "Location update rejected locally: the fix was older than five minutes (TOO_OLD). " +
                "Last callback 8s ago. Speed data present.",
            message,
        )
    }

    @Test
    fun queuedFixWithoutNetworkIsClearlyMarkedPending() {
        val message = LocationUpdateSummaryPresentation.message(
            LocationUpdateSummary(
                stage = LocationUpdateStage.QUEUED,
                reasonCode = "NETWORK_UNAVAILABLE",
                speedAvailable = false,
                updatedAtEpochMillis = 1_000L,
            ),
            nowEpochMillis = 62_000L,
        )

        assertEquals(
            "Location update queued; waiting for an internet connection. Last callback 1m ago. " +
                "Speed unavailable.",
            message,
        )
    }
}
