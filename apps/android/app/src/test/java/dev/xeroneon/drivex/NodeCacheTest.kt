package dev.xeroneon.drivex

import dev.xeroneon.drivex.data.toCached
import dev.xeroneon.drivex.data.toSummary
import dev.xeroneon.drivex.data.NodeSummary
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class NodeCacheTest {
    @Test
    fun starredSurvivesRoomCacheRoundTrip() {
        val starred = NodeSummary(id = "nd_1", kind = "file", name = "a.txt", starred = true)
        val cached = starred.toCached(123L)
        assertTrue(cached.starred)
        assertTrue(cached.toSummary().starred)

        val plain = NodeSummary(id = "nd_2", kind = "folder", name = "B")
        assertFalse(plain.toCached(123L).starred)
        assertFalse(plain.toCached(123L).toSummary().starred)
    }

    @Test
    fun readOnlySurvivesRoomCacheRoundTrip() {
        val mount = NodeSummary(id = "nd_3", kind = "file", name = "m.txt", readOnly = true)
        assertTrue(mount.toCached(123L).readOnly)
        assertTrue(mount.toCached(123L).toSummary().readOnly)
        val managed = NodeSummary(id = "nd_4", kind = "file", name = "n.txt")
        assertFalse(managed.toCached(123L).toSummary().readOnly)
    }
}
