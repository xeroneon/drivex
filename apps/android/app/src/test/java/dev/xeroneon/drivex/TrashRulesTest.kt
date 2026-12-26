package dev.xeroneon.drivex

import dev.xeroneon.drivex.domain.TrashRules
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.Instant

class TrashRulesTest {
    private val now = Instant.parse("2026-12-25T12:00:00Z").toEpochMilli()
    private val day = 24L * 60 * 60 * 1000

    @Test
    fun daysLeftRoundsUpPartialDays() {
        val trashed = Instant.ofEpochMilli(now - 26 * 60 * 60 * 1000L).toString()
        // 30 day retention, 26 hours elapsed -> 29 days left (ceil).
        assertEquals(29, TrashRules.daysLeft(trashed, 30, now))
        assertEquals("Auto-deletes in 29 days", TrashRules.countdownLabel(trashed, 30, now))
    }

    @Test
    fun expiredAndSoonItemsReturnSoon() {
        val old = Instant.ofEpochMilli(now - 31 * day).toString()
        assertEquals(0, TrashRules.daysLeft(old, 30, now))
        assertEquals("Auto-deletes soon", TrashRules.countdownLabel(old, 30, now))
        val almost = Instant.ofEpochMilli(now - 30 * day + 60_000L).toString()
        assertEquals("Auto-deletes in 1 day", TrashRules.countdownLabel(almost, 30, now))
    }

    @Test
    fun missingOrInvalidTimestampFallsBackToRetention() {
        assertEquals(30, TrashRules.daysLeft(null, 30, now))
        assertEquals(7, TrashRules.daysLeft("not-a-date", 7, now))
    }
}
