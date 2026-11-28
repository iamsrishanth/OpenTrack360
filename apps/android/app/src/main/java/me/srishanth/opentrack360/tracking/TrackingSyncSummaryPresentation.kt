package me.srishanth.opentrack360.tracking

/** Safe, body-free status copy for the sender's live-share screen. */
object TrackingSyncSummaryPresentation {
    fun message(summary: FlushSummary, nowEpochMillis: Long = System.currentTimeMillis()): String {
        val http = summary.httpStatusCode?.let { "HTTP $it" } ?: "No HTTP response"
        val code = summary.errorCode?.let { " ($it)" }.orEmpty()
        val resultAge = summary.updatedAtEpochMillis?.let { updatedAt ->
            val ageSeconds = ((nowEpochMillis - updatedAt).coerceAtLeast(0L)) / 1_000L
            val age = when {
                ageSeconds < 5 -> "just now"
                ageSeconds < 60 -> "${ageSeconds}s ago"
                else -> "${ageSeconds / 60}m ago"
            }
            "Sync result $age."
        }
        val message = when (summary.stopReason) {
            FlushStopReason.COMPLETE ->
                "Location sync: ${summary.acceptedFixes} accepted, ${summary.duplicateFixes} duplicate, " +
                    "${summary.rejectedFixes} rejected ($http)."
            FlushStopReason.TRANSPORT_ERROR -> "Location sync failed: $http$code."
            FlushStopReason.SHARING_EPOCH_MISMATCH ->
                "Location sync rejected: $http${code.ifEmpty { " (SHARING_EPOCH_MISMATCH)" }}. Refresh sharing before retrying."
            FlushStopReason.NO_AUTHORITY ->
                "Location sync paused because sharing permission or session scope changed."
            FlushStopReason.SERVER_OMITTED_RESULT ->
                "Location sync response was incomplete ($http). Queued data is retained for retry."
            FlushStopReason.EVENT_PENDING -> "A share end event is pending server confirmation ($http)."
            FlushStopReason.EVENT_EVIDENCE_REJECTED -> "Share event evidence was rejected ($http$code)."
            FlushStopReason.EMPTY -> "No pending location upload."
        }
        return listOfNotNull(message, resultAge).joinToString(" ")
    }
}
