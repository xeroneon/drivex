package dev.xeroneon.drivex.domain

import java.time.Instant

/** Pure helper for the trash retention countdown shown in the Trash view. */
object TrashRules {
    private const val DAY_MS = 24L * 60L * 60L * 1000L

    fun epochMs(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        return try {
            Instant.parse(iso).toEpochMilli()
        } catch (_: Exception) {
            null
        }
    }

    /** Whole days left before an item is purged (0 = today / already due). */
    fun daysLeft(trashedAtIso: String?, retentionDays: Int, nowMs: Long): Int {
        val trashed = epochMs(trashedAtIso) ?: return retentionDays.coerceAtLeast(0)
        val expires = trashed + retentionDays.coerceAtLeast(0) * DAY_MS
        val remaining = expires - nowMs
        if (remaining <= 0) return 0
        return ((remaining + DAY_MS - 1) / DAY_MS).toInt()
    }

    fun countdownLabel(trashedAtIso: String?, retentionDays: Int, nowMs: Long): String {
        val days = daysLeft(trashedAtIso, retentionDays, nowMs)
        return when {
            days <= 0 -> "Auto-deletes soon"
            days == 1 -> "Auto-deletes in 1 day"
            else -> "Auto-deletes in $days days"
        }
    }
}
