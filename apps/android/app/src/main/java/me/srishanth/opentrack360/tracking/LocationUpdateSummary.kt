package me.srishanth.opentrack360.tracking

enum class LocationUpdateStage {
    CHECKING,
    REJECTED,
    DUPLICATE,
    QUEUED,
}

/** In-memory, coordinate-free state for the newest location callback. */
data class LocationUpdateSummary(
    val stage: LocationUpdateStage,
    val reasonCode: String? = null,
    val speedAvailable: Boolean,
    val provider: String? = null,
    val fixAgeSeconds: Long? = null,
    val updatedAtEpochMillis: Long = System.currentTimeMillis(),
)

object LocationUpdateSummaryPresentation {
    fun message(summary: LocationUpdateSummary, nowEpochMillis: Long = System.currentTimeMillis()): String {
        val ageSeconds = ((nowEpochMillis - summary.updatedAtEpochMillis).coerceAtLeast(0L)) / 1_000L
        val age = when {
            ageSeconds < 5 -> "just now"
            ageSeconds < 60 -> "${ageSeconds}s ago"
            else -> "${ageSeconds / 60}m ago"
        }
        val outcome = when (summary.stage) {
            LocationUpdateStage.CHECKING -> "Location callback received; validating it."
            LocationUpdateStage.DUPLICATE -> "Duplicate location update ignored."
            LocationUpdateStage.QUEUED -> if (summary.reasonCode == "NETWORK_UNAVAILABLE") {
                "Location update queued; waiting for an internet connection."
            } else {
                "Location update queued for sync."
            }
            LocationUpdateStage.REJECTED -> "Location update rejected locally: ${reason(summary.reasonCode)}."
        }
        val speed = if (summary.speedAvailable) "Speed data present." else "Speed unavailable."
        val provider = summary.provider?.takeIf(String::isNotBlank)?.let { "Provider $it." }
        val fixAge = summary.fixAgeSeconds?.let { "Fix timestamp ${formatAge(it)} old." }
        return listOfNotNull(outcome, "Last callback $age.", provider, fixAge, speed).joinToString(" ")
    }

    private fun formatAge(seconds: Long): String = when {
        seconds < 60 -> "${seconds}s"
        seconds < 3_600 -> "${seconds / 60}m ${seconds % 60}s"
        else -> "${seconds / 3_600}h ${(seconds % 3_600) / 60}m"
    }

    private fun reason(code: String?): String = when (code) {
        "INVALID_TIMESTAMP" -> "the fix timestamp was invalid (INVALID_TIMESTAMP)"
        "FUTURE_TIMESTAMP" -> "the fix timestamp was too far in the future (FUTURE_TIMESTAMP)"
        "TOO_OLD" -> "the fix was older than five minutes (TOO_OLD)"
        "OUT_OF_ORDER" -> "the fix arrived out of capture order (OUT_OF_ORDER)"
        "POOR_ACCURACY" -> "accuracy was missing or outside the accepted range (POOR_ACCURACY)"
        "INVALID_COORDINATE" -> "the fix coordinates were invalid (INVALID_COORDINATE)"
        "INVALID_SPEED" -> "the speed value was outside the accepted range (INVALID_SPEED)"
        "WRONG_SCOPE" -> "the sharing scope changed (WRONG_SCOPE)"
        "QUEUE_FULL" -> "the offline queue is full (QUEUE_FULL)"
        "STOP_PENDING" -> "a sharing stop is pending (STOP_PENDING)"
        "SYNC_UNAVAILABLE" -> "the upload service was unavailable (SYNC_UNAVAILABLE)"
        "TRACKING_SCOPE_CHANGED" -> "sharing consent or session changed (TRACKING_SCOPE_CHANGED)"
        "TRACKING_NOT_ACTIVE" -> "location sharing is not active (TRACKING_NOT_ACTIVE)"
        else -> "the fix did not pass local validation"
    }
}
