package dev.xeroneon.drivex

import dev.xeroneon.drivex.domain.OfficeRules
import dev.xeroneon.drivex.domain.ShareRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant

class ShareRulesTest {
    @Test
    fun roleLabelsMatchApiRoles() {
        assertEquals(listOf("Viewer", "Commenter", "Editor"), ShareRules.roles.map { ShareRules.roleLabel(it) })
        assertEquals("custom", ShareRules.roleLabel("custom"))
    }

    @Test
    fun remainingDaysRoundsUpAndHandlesMissingExpiry() {
        val now = Instant.parse("2026-12-25T12:00:00.000Z").toEpochMilli()
        assertEquals("", ShareRules.remainingDays(null, now))
        assertEquals("", ShareRules.remainingDays("2026-12-25T11:59:59.000Z", now))
        assertEquals("1", ShareRules.remainingDays("2026-12-25T12:00:01.000Z", now))
        assertEquals("3", ShareRules.remainingDays("2026-12-28T12:00:00.000Z", now))
    }

    @Test
    fun expiresAtFromDaysProducesIsoOrNull() {
        val now = Instant.parse("2026-12-25T12:00:00.000Z").toEpochMilli()
        assertNull(ShareRules.expiresAtFromDays(null, now))
        assertNull(ShareRules.expiresAtFromDays(0, now))
        assertEquals("2026-12-27T12:00:00Z", ShareRules.expiresAtFromDays(2, now))
    }

    @Test
    fun quotaTextConvertsBothWays() {
        assertEquals(15L * ShareRules.GB, ShareRules.gbToBytes("15"))
        assertEquals(1536L * 1024L * 1024L, ShareRules.gbToBytes("1.5"))
        assertNull(ShareRules.gbToBytes("-1"))
        assertNull(ShareRules.gbToBytes("abc"))
        assertEquals("15", ShareRules.bytesToGbText(15L * ShareRules.GB))
        assertEquals("1.50", ShareRules.bytesToGbText(1536L * 1024L * 1024L))
    }

    @Test
    fun officeRulesCoverWordSheetSlide() {
        assertEquals(true, OfficeRules.isOfficeEditable("Plan.docx"))
        assertEquals(true, OfficeRules.isOfficeEditable("budget.XLSX"))
        assertEquals(true, OfficeRules.isOfficeEditable("deck.pptx"))
        assertEquals(false, OfficeRules.isOfficeEditable("notes.txt"))
        assertEquals(false, OfficeRules.isOfficeEditable("noext"))
    }
}
