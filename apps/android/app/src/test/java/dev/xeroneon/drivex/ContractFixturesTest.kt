package dev.xeroneon.drivex

import dev.xeroneon.drivex.data.ActivityData
import dev.xeroneon.drivex.data.AuthData
import dev.xeroneon.drivex.data.HealthData
import dev.xeroneon.drivex.data.ListNodesData
import dev.xeroneon.drivex.data.MeData
import dev.xeroneon.drivex.data.NodeListData
import dev.xeroneon.drivex.data.NodeEnvelope
import dev.xeroneon.drivex.data.SearchData
import dev.xeroneon.drivex.data.SessionsData
import dev.xeroneon.drivex.data.StorageOverviewData
import dev.xeroneon.drivex.data.TrashData
import dev.xeroneon.drivex.data.UploadEnvelope
import dev.xeroneon.drivex.data.VersionsData
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * Contract drift guard: the same JSON fixtures validated by the TypeScript
 * suite (`packages/contract/test/fixtures.test.ts`) are decoded into the
 * Android DTOs, so an API change breaks the Kotlin build before shipping.
 */
class ContractFixturesTest {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    private fun fixturesDir(): File {
        val candidates = listOf(
            File("../.."),
            File("../../packages/contract/fixtures"),
            File("../../../packages/contract/fixtures"),
            File("../../../../packages/contract/fixtures"),
        )
        return candidates.map { it.absoluteFile.normalize() }
            .firstOrNull { dir -> dir.isDirectory && File(dir, "me.json").exists() }
            ?: error("contract fixtures directory not found from ${File(".").absolutePath}")
    }

    private inline fun <reified T> dataOf(name: String): T {
        val file = File(fixturesDir(), name)
        assertTrue("fixture missing: ${file.path}", file.exists())
        val root = json.parseToJsonElement(file.readText()).jsonObject
        assertEquals("ok envelope in $name", true, root["ok"]?.jsonPrimitive?.booleanOrNull)
        val data = root["data"] ?: error("missing data in $name")
        return json.decodeFromJsonElement<T>(data)
    }

    @Test
    fun healthFixtureDecodes() {
        val health = dataOf<HealthData>("health.json")
        assertEquals("drivex", health.name)
        assertEquals("ok", health.status)
    }

    @Test
    fun meFixtureDecodesWithRootNodeAndStorage() {
        val me = dataOf<MeData>("me.json")
        assertEquals("jane@example.com", me.user.email)
        assertEquals("admin", me.user.role)
        assertEquals("personal", me.drives.first().kind)
        assertEquals("nd_5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d", me.drives.first().rootNodeId)
        assertEquals(73400320L, me.storage.usedBytes)
        assertEquals(16106127360L, me.storage.quotaBytes)
        assertEquals("ses_a1b2c3d4e5f60718293a4b5c6d7e8f90", me.session.id)
    }

    @Test
    fun deviceAuthFixtureCarriesToken() {
        val auth = dataOf<AuthData>("auth-device.json")
        assertNotNull(auth.token)
        assertEquals("device", auth.session.kind)
        assertEquals("Pixel 9", auth.session.deviceName)
        assertEquals(auth.drives.first().rootNodeId, "nd_5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d")
    }

    @Test
    fun browserAuthFixtureOmitsToken() {
        val auth = dataOf<AuthData>("auth-browser.json")
        assertEquals(null, auth.token)
        assertEquals("browser", auth.session.kind)
    }

    @Test
    fun childrenFixtureDecodesTree() {
        val listing = dataOf<ListNodesData>("nodes-children.json")
        assertEquals("My Drive", listing.parent.name)
        assertEquals(1, listing.breadcrumb.size)
        assertEquals(2, listing.children.size)
        val folder = listing.children.first { it.kind == "folder" }
        assertEquals("Reports", folder.name)
        val file = listing.children.first { it.kind == "file" }
        assertEquals("notes.md", file.name)
        assertEquals("text/markdown", file.mime)
        assertEquals(1234L, file.sizeBytes)
    }

    @Test
    fun uploadFixturesDecode() {
        val created = dataOf<UploadEnvelope>("upload-created.json").upload
        assertEquals("pending", created.status)
        assertEquals(0L, created.receivedBytes)
        assertEquals(4194304L, created.chunkSize)
        val node = dataOf<NodeEnvelope>("upload-complete.json").node
        assertEquals("notes.md", node.name)
        assertEquals(1, node.version)
    }

    @Test
    fun sessionsFixtureDecodes() {
        val data = dataOf<SessionsData>("sessions.json")
        assertTrue(data.sessions.isNotEmpty())
        assertTrue(data.sessions.any { it.current })
    }

    @Test
    fun discoveryFixturesDecode() {
        val search = dataOf<SearchData>("search.json")
        assertEquals(1, search.items.size)
        assertTrue(search.items.first().starred)
        assertTrue(search.errors.isEmpty())
        val starred = dataOf<NodeListData>("starred.json")
        assertEquals(1, starred.items.size)
        val recent = dataOf<NodeListData>("recent.json")
        assertEquals(1, recent.items.size)
    }

    @Test
    fun trashFixtureCarriesRetentionDays() {
        val trash = dataOf<TrashData>("trash.json")
        assertEquals(30, trash.retentionDays)
        assertEquals(1, trash.items.size)
        assertTrue(trash.items.first().inTrash)
    }

    @Test
    fun versionsFixtureDecodesHistory() {
        val versions = dataOf<VersionsData>("versions.json").versions
        assertEquals(2, versions.size)
        assertEquals(2, versions.first().version)
        assertTrue(versions.first().current)
        assertEquals("v1", "v${versions.last().version}")
    }

    @Test
    fun activityFixtureAllowsNullActor() {
        val activity = dataOf<ActivityData>("activity.json").items
        assertEquals(2, activity.size)
        assertEquals("jane@example.com", activity.first().actor?.email)
        assertEquals(null, activity.last().actor)
    }

    @Test
    fun storageOverviewFixtureDecodes() {
        val data = dataOf<StorageOverviewData>("storage.json")
        assertEquals(73400320L, data.usedBytes)
        assertEquals(4096L, data.trashedBytes)
        assertEquals(12, data.fileCount)
        assertTrue(data.disk.totalBytes > 0)
    }
}
