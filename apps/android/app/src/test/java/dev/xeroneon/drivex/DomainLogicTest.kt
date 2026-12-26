package dev.xeroneon.drivex

import dev.xeroneon.drivex.data.NodeSummary
import dev.xeroneon.drivex.domain.FileCategory
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.NavState
import dev.xeroneon.drivex.domain.NodeSort
import dev.xeroneon.drivex.domain.OriginRules
import dev.xeroneon.drivex.domain.PreviewKind
import dev.xeroneon.drivex.domain.Screen
import dev.xeroneon.drivex.domain.SortField
import dev.xeroneon.drivex.domain.SortOrder
import dev.xeroneon.drivex.domain.UploadRules
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class DomainLogicTest {

    private fun node(
        id: String,
        name: String,
        kind: String = "file",
        mime: String? = null,
        size: Long? = null,
        modified: String = "2026-12-25T22:00:00.000Z",
        parentId: String? = "root",
    ) = NodeSummary(id = id, driveId = "drv", parentId = parentId, kind = kind, name = name, mime = mime, sizeBytes = size, modifiedAt = modified)

    @Test
    fun originNormalization() {
        assertEquals("https://drive.xeroneon.dev", OriginRules.normalize("  drive.xeroneon.dev/  "))
        assertEquals("https://drive.xeroneon.dev", OriginRules.normalize("https://drive.xeroneon.dev/"))
        assertEquals("http://192.168.1.108:3200", OriginRules.normalize("http://192.168.1.108:3200/"))
        assertEquals("", OriginRules.normalize("   "))
        assertEquals("", OriginRules.normalize("ftp://nope"))
        assertNull(OriginRules.healthFailure("drivex"))
        assertTrue(OriginRules.healthFailure("calendarx") != null)
    }

    @Test
    fun byteFormatting() {
        assertEquals("0 B", Format.bytes(0))
        assertEquals("122 B", Format.bytes(122))
        assertEquals("15 GB", Format.bytes(16106127360L))
        assertEquals("1.5 KB", Format.bytes(1536, 1))
        assertEquals("70 B", Format.bytes(70))
    }

    @Test
    fun dedupeNamesKeepBoth() {
        assertEquals("report.pdf", Format.dedupeName("report.pdf", emptySet()))
        assertEquals("report (1).pdf", Format.dedupeName("report.pdf", setOf("report.pdf")))
        assertEquals("report (2).pdf", Format.dedupeName("report.pdf", setOf("report.pdf", "report (1).pdf")))
        assertEquals("README (1)", Format.dedupeName("README", setOf("README")))
        assertEquals(".gitignore (1)", Format.dedupeName(".gitignore", setOf(".gitignore")))
    }

    @Test
    fun fileVisualClassification() {
        assertEquals(FileCategory.FOLDER, FileVisuals.of("folder", null, "Reports").category)
        val image = FileVisuals.of("file", "image/png", "shot.png")
        assertEquals(FileCategory.IMAGE, image.category)
        assertTrue(image.thumbnail)
        assertEquals("PNG image", image.label)
        assertEquals("IMG", image.badge)
        assertFalse(FileVisuals.of("file", "image/svg+xml", "logo.svg").thumbnail)
        assertEquals(FileCategory.PDF, FileVisuals.of("file", "application/pdf", "a.pdf").category)
        assertEquals(FileCategory.DOC, FileVisuals.of("file", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "a.docx").category)
        assertEquals(FileCategory.SHEET, FileVisuals.of("file", "text/csv", "a.csv").category)
        assertEquals(FileCategory.SLIDE, FileVisuals.of("file", "application/vnd.ms-powerpoint", "a.ppt").category)
        assertEquals(FileCategory.AUDIO, FileVisuals.of("file", "audio/mpeg", "a.mp3").category)
        assertEquals(FileCategory.VIDEO, FileVisuals.of("file", "video/mp4", "a.mp4").category)
        assertEquals(FileCategory.ARCHIVE, FileVisuals.of("file", "application/zip", "a.zip").category)
        assertEquals(FileCategory.CODE, FileVisuals.of("file", "text/typescript", "a.ts").category)
        assertEquals(FileCategory.TEXT, FileVisuals.of("file", "text/markdown", "a.md").category)
        assertEquals(FileCategory.OTHER, FileVisuals.of("file", "application/octet-stream", "blob.xyz").category)
    }

    @Test
    fun previewKinds() {
        assertEquals(PreviewKind.IMAGE, FileVisuals.previewKind("image/jpeg", "photo.jpg"))
        assertEquals(PreviewKind.TEXT, FileVisuals.previewKind("image/svg+xml", "logo.svg"))
        assertEquals(PreviewKind.TEXT, FileVisuals.previewKind("text/plain", "notes.txt"))
        assertEquals(PreviewKind.TEXT, FileVisuals.previewKind("application/json", "data.json"))
        assertEquals(PreviewKind.AUDIO, FileVisuals.previewKind("audio/mpeg", "song.mp3"))
        assertEquals(PreviewKind.VIDEO, FileVisuals.previewKind("video/mp4", "clip.mp4"))
        assertEquals(PreviewKind.EXTERNAL, FileVisuals.previewKind("application/pdf", "report.pdf"))
        assertEquals(PreviewKind.EXTERNAL, FileVisuals.previewKind("application/zip", "archive.zip"))
    }

    @Test
    fun folderFirstSortingAndNaturalNames() {
        val folderB = node("f2", "reports", kind = "folder")
        val folderA = node("f1", "Archive", kind = "folder")
        val file10 = node("n10", "file10.txt", size = 10)
        val file2 = node("n2", "file2.txt", size = 20)
        val alpha = node("n1", "Alpha.txt", size = 20)
        val list = listOf(file10, folderB, alpha, file2, folderA)
        val byName = NodeSort.arrange(list, SortField.NAME, SortOrder.ASC)
        assertEquals(listOf("f1", "f2", "n1", "n2", "n10"), byName.map { it.id })
        val bySize = NodeSort.arrange(list, SortField.SIZE, SortOrder.DESC)
        assertEquals(listOf("f1", "f2", "n1", "n2", "n10"), bySize.map { it.id })
        assertTrue(NodeSort.naturalCompare("file2", "file10") < 0)
        assertTrue(NodeSort.naturalCompare("File2", "file10") < 0)
    }

    @Test
    fun uploadChunkRanges() {
        val first = UploadRules.nextChunk(0, 4, 10)!!
        assertEquals("bytes 0-3/10", first.header)
        assertEquals(4L, first.length)
        val second = UploadRules.nextChunk(8, 4, 10)!!
        assertEquals("bytes 8-9/10", second.header)
        assertEquals(2L, second.length)
        assertNull(UploadRules.nextChunk(10, 4, 10))
        assertNull(UploadRules.nextChunk(0, 4, 0))
        assertEquals(50, UploadRules.progressPercent(5, 10))
        assertEquals(0, UploadRules.progressPercent(0, 0))
        assertEquals(100, UploadRules.progressPercent(12, 10))
    }

    @Test
    fun navStackPopsAndReusesAncestors() {
        val root = NavState.root("root")
        assertEquals(Screen.Folder("root"), root.current)
        assertFalse(root.canGoBack)
        assertNull(root.back())
        val nested = root.openFolder("a").openFolder("b")
        assertEquals(Screen.Folder("b"), nested.current)
        assertTrue(nested.canGoBack)
        val jumped = nested.openFolder("root")
        assertEquals(listOf<Screen>(Screen.Folder("root")), jumped.stack)
        val preview = root.openFolder("a").push(Screen.Preview(node("n1", "a.txt")))
        val back = preview.back()!!
        assertEquals(Screen.Folder("a"), back.current)
        val withSettings = preview.push(Screen.Settings).push(Screen.Trash)
        assertEquals(Screen.Trash, withSettings.current)
        assertEquals(Screen.Settings, withSettings.back()!!.current)
    }

    @Test
    fun rootWithBuildsTopLevelDestination() {
        val myDrive = NavState.rootWith("root", null)
        assertEquals(NavState.root("root"), myDrive)
        val starred = NavState.rootWith("root", Screen.Starred)
        assertEquals(Screen.Folder("root"), starred.stack.first())
        assertEquals(Screen.Starred, starred.current)
        assertEquals(2, starred.stack.size)
        assertTrue(starred.canGoBack)
    }
}
