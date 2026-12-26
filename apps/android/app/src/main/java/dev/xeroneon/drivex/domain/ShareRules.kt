package dev.xeroneon.drivex.domain

import java.time.Instant

/** Pure helpers for the sharing UI (tested in ShareRulesTest). */
object ShareRules {
    const val GB: Long = 1024L * 1024L * 1024L

    val roles: List<String> = listOf("viewer", "commenter", "editor")

    fun roleLabel(role: String): String = when (role) {
        "viewer" -> "Viewer"
        "commenter" -> "Commenter"
        "editor" -> "Editor"
        else -> role
    }

    /** Whole days left before an ISO expiry, rounded up; blank when no expiry or already past. */
    fun remainingDays(expiresAtIso: String?, nowMs: Long = System.currentTimeMillis()): String {
        if (expiresAtIso == null) return ""
        val expiry = runCatching { Instant.parse(expiresAtIso).toEpochMilli() }.getOrNull() ?: return ""
        val diff = expiry - nowMs
        if (diff <= 0) return ""
        return ((diff + 86_399_999L) / 86_400_000L).toString()
    }

    /** ISO timestamp `days` from now, or null for no expiry. */
    fun expiresAtFromDays(days: Int?, nowMs: Long = System.currentTimeMillis()): String? {
        if (days == null || days <= 0) return null
        return Instant.ofEpochMilli(nowMs + days * 86_400_000L).toString()
    }

    /** Parse a GB text field into bytes; null when invalid or negative. */
    fun gbToBytes(text: String): Long? {
        val gb = text.trim().toDoubleOrNull() ?: return null
        if (gb < 0 || gb.isNaN() || gb.isInfinite()) return null
        return Math.round(gb * GB)
    }

    fun bytesToGbText(bytes: Long): String {
        val gb = bytes.toDouble() / GB
        return if (gb % 1.0 == 0.0) gb.toLong().toString() else String.format(java.util.Locale.US, "%.2f", gb)
    }
}
