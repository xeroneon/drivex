package dev.xeroneon.drivex.domain

/** Pure helpers for the resumable upload state machine. */
data class ChunkRange(val start: Long, val end: Long, val total: Long) {
    val length: Long get() = end - start + 1
    val header: String get() = "bytes $start-$end/$total"
}

object UploadRules {
    const val DEFAULT_CHUNK = 4L * 1024 * 1024

    /** Range of the next chunk to send, or null when the upload has all bytes. */
    fun nextChunk(received: Long, chunkSize: Long, total: Long): ChunkRange? {
        if (received >= total) return null
        val size = if (chunkSize <= 0) DEFAULT_CHUNK else chunkSize
        val end = minOf(received + size, total) - 1
        return ChunkRange(received, end, total)
    }

    fun progressPercent(uploaded: Long, total: Long): Int {
        if (total <= 0) return 0
        return ((uploaded.toDouble() / total.toDouble()) * 100.0).toInt().coerceIn(0, 100)
    }
}
