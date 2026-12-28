package dev.xeroneon.drivex

import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.LocalBrowse
import dev.xeroneon.drivex.domain.LocalEntry
import dev.xeroneon.drivex.domain.SortField
import dev.xeroneon.drivex.domain.SortOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class LocalBrowseTest {
    private fun entry(name: String, dir: Boolean = false, size: Long = 0, modified: Long = 0) =
        LocalEntry(path = "/root/$name", name = name, isDirectory = dir, sizeBytes = size, modifiedAt = modified)

    @Test
    fun listReadsFoldersAndFiles() {
        val folder = Files.createTempDirectory("drivex-local").toFile()
        try {
            File(folder, "sub").mkdirs()
            File(folder, "readme.txt").writeText("hello")
            File(folder, "photo.PNG").writeText("not really a png")
            val listed = LocalBrowse.list(folder)
            assertTrue(listed != null)
            val names = listed!!.map { it.name }.toSet()
            assertEquals(setOf("sub", "readme.txt", "photo.PNG"), names)
            val sub = listed.first { it.name == "sub" }
            assertTrue(sub.isDirectory)
            assertEquals(0L, sub.sizeBytes)
            val readme = listed.first { it.name == "readme.txt" }
            assertFalse(readme.isDirectory)
            assertEquals(5L, readme.sizeBytes)
        } finally {
            folder.deleteRecursively()
        }
    }

    @Test
    fun sortIsFolderFirstAndNatural() {
        val entries = listOf(
            entry("file10.txt", size = 10),
            entry("beta", dir = true, modified = 20),
            entry("file2.txt", size = 20),
            entry("alpha", dir = true, modified = 10),
        )
        val byName = LocalBrowse.sort(entries, SortField.NAME, SortOrder.ASC)
        assertEquals(listOf("alpha", "beta", "file2.txt", "file10.txt"), byName.map { it.name })

        val byNameDesc = LocalBrowse.sort(entries, SortField.NAME, SortOrder.DESC)
        assertEquals(listOf("beta", "alpha", "file10.txt", "file2.txt"), byNameDesc.map { it.name })

        val bySize = LocalBrowse.sort(entries, SortField.SIZE, SortOrder.DESC)
        assertEquals(listOf("alpha", "beta", "file2.txt", "file10.txt"), bySize.map { it.name })

        val byModified = LocalBrowse.sort(entries, SortField.MODIFIED, SortOrder.DESC)
        assertEquals(listOf("beta", "alpha", "file10.txt", "file2.txt"), byModified.map { it.name })
    }

    @Test
    fun breadcrumbsTrackRootAndSubfolders() {
        val root = "/storage/emulated/0"
        val crumbs = LocalBrowse.crumbs("Internal storage", root, "$root/Download/Music")
        assertEquals(listOf("Internal storage", "Download", "Music"), crumbs.map { it.name })
        assertEquals(root, crumbs[0].path)
        assertEquals("$root/Download", crumbs[1].path)
        assertEquals("$root/Download/Music", crumbs[2].path)

        // A path outside the root falls back to just the root crumb.
        val outside = LocalBrowse.crumbs("SD card", "/storage/1234-5678", "$root/Download")
        assertEquals(1, outside.size)
        assertEquals("SD card", outside[0].name)
    }

    @Test
    fun parentWithinNeverEscapesRoot() {
        val root = "/storage/emulated/0"
        assertTrue(LocalBrowse.canGoUp(root, "$root/Download"))
        assertFalse(LocalBrowse.canGoUp(root, root))
        assertEquals(root, LocalBrowse.parentWithin(root, "$root/Download"))
        assertEquals("$root/Download", LocalBrowse.parentWithin(root, "$root/Download/Music"))
        assertEquals(root, LocalBrowse.parentWithin(root, root))
        // A sibling prefix is not inside the root.
        assertFalse(LocalBrowse.canGoUp(root, "/storage/emulated/01"))
    }

    @Test
    fun imageMimeHints() {
        assertEquals("image/jpeg", LocalBrowse.mimeFor("PHOTO.JPG"))
        assertEquals("image/png", LocalBrowse.mimeFor("shot.png"))
        assertEquals("image/svg+xml", LocalBrowse.mimeFor("logo.svg"))
        assertNull(LocalBrowse.mimeFor("notes.txt"))
        assertNull(LocalBrowse.mimeFor("no-extension"))
    }

    @Test
    fun dateMillisHandlesMissingTimestamp() {
        assertEquals("—", Format.dateMillis(0))
        assertEquals("—", Format.dateMillis(-1))
        assertTrue(Regex("[A-Z][a-z]{2} \\d{1,2}, \\d{4}").matches(Format.dateMillis(1767225600000)))
    }
}
