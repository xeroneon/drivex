package dev.xeroneon.drivex.domain

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

/** Human formatting helpers shared across screens (pure, unit-tested). */
object Format {
    private val units = listOf("B", "KB", "MB", "GB", "TB")

    fun bytes(raw: Long, fractionDigits: Int = 0): String {
        if (raw <= 0) return "0 B"
        var value = raw.toDouble()
        var unit = 0
        while (value >= 1024 && unit < units.lastIndex) {
            value /= 1024
            unit += 1
        }
        val digits = if (unit == 0) 0 else if (value >= 100) 0 else fractionDigits
        if (digits == 0) return "${value.roundToInt()} ${units[unit]}"
        return String.format(Locale.US, "%.${digits}f %s", value, units[unit])
    }

    fun date(iso: String): String = parse(iso)?.let {
        DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US).withZone(ZoneId.systemDefault()).format(it)
    } ?: "—"

    fun dateMillis(millis: Long): String =
        if (millis <= 0) "—"
        else DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)
            .withZone(ZoneId.systemDefault())
            .format(Instant.ofEpochMilli(millis))

    fun dateTime(iso: String): String = parse(iso)?.let {
        DateTimeFormatter.ofPattern("MMM d, yyyy, h:mm a", Locale.US).withZone(ZoneId.systemDefault()).format(it)
    } ?: "—"

    private fun parse(iso: String): Instant? = runCatching { Instant.parse(iso) }.getOrNull()

    fun usagePercent(used: Long, quota: Long): Float {
        if (quota <= 0) return 0f
        return ((used.toDouble() / quota.toDouble()) * 100.0).toFloat().coerceIn(0f, 100f)
    }

    fun extensionOf(name: String): String {
        val dot = name.lastIndexOf('.')
        return if (dot > 0 && dot < name.length - 1) name.substring(dot + 1).lowercase(Locale.US) else ""
    }

    /** Keep both uploads when names collide: "report.pdf" → "report (1).pdf". */
    fun dedupeName(name: String, existing: Set<String>): String {
        if (name !in existing) return name
        val dot = name.lastIndexOf('.')
        val hasExt = dot > 0 && dot < name.length - 1
        val base = if (hasExt) name.substring(0, dot) else name
        val ext = if (hasExt) name.substring(dot) else ""
        for (i in 1..9999) {
            val candidate = "$base ($i)$ext"
            if (candidate !in existing) return candidate
        }
        return "$base (${System.currentTimeMillis()})$ext"
    }
}
