package dev.xeroneon.drivex

import dev.xeroneon.drivex.data.ActivityData
import dev.xeroneon.drivex.data.ApiTokensData
import dev.xeroneon.drivex.data.CreatedApiTokenData
import dev.xeroneon.drivex.data.CommentsData
import dev.xeroneon.drivex.data.AdminUsersData
import dev.xeroneon.drivex.data.GrantsData
import dev.xeroneon.drivex.data.AuthData
import dev.xeroneon.drivex.data.HealthData
import dev.xeroneon.drivex.data.ListNodesData
import dev.xeroneon.drivex.data.MeData
import dev.xeroneon.drivex.data.NodeListData
import dev.xeroneon.drivex.data.NodeEnvelope
import dev.xeroneon.drivex.data.NotificationsData
import dev.xeroneon.drivex.data.SearchData
import dev.xeroneon.drivex.data.SharedWithMeData
import dev.xeroneon.drivex.data.SessionsData
import dev.xeroneon.drivex.data.StorageOverviewData
import dev.xeroneon.drivex.data.OnlyOfficeLinkData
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

    @Test
    fun grantsFixtureDecodesUsersGroupsAndLink() {
        val data = dataOf<GrantsData>("grants.json")
        assertEquals("nd_5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d", data.nodeId)
        assertEquals(2, data.grants.size)
        assertEquals("user", data.grants[0].granteeType)
        assertEquals("bob@example.com", data.grants[0].email)
        assertEquals("editor", data.grants[0].role)
        assertEquals("group", data.grants[1].granteeType)
        assertEquals(3, data.grants[1].memberCount)
        val link = data.link
        assertNotNull(link)
        assertEquals("dxl_a1b2c3d4e5f60718", link!!.token)
        assertEquals("https://drive.xeroneon.dev/s/dxl_a1b2c3d4e5f60718", link.url)
        assertTrue(link.allowDownload)
    }

    @Test
    fun sharedWithMeFixtureDecodesOwnerAndRole() {
        val data = dataOf<SharedWithMeData>("shared-with-me.json")
        assertEquals(1, data.items.size)
        val item = data.items.first()
        assertEquals("notes.md", item.name)
        assertEquals("jane@example.com", item.owner.email)
        assertEquals("viewer", item.role)
        assertTrue(item.shared)
        assertEquals("notes.md", item.toNode().name)
    }

    @Test
    fun adminUsersFixtureDecodesQuotaAndStatus() {
        val data = dataOf<AdminUsersData>("admin-users.json")
        assertEquals(2, data.users.size)
        assertEquals("admin", data.users[0].role)
        assertEquals(16106127360L, data.users[0].quotaBytes)
        assertEquals(12, data.users[0].fileCount)
        assertEquals("disabled", data.users[1].status)
        assertEquals(0L, data.users[1].usedBytes)
    }

    @Test
    fun commentsFixtureDecodes() {
        val data = dataOf<CommentsData>("comments.json")
        assertEquals(2, data.threads.size)
        assertEquals(1, data.threads[0].replies.size)
        assertEquals("Bob", data.threads[0].createdBy.displayName)
        assertTrue(data.threads[1].resolvedAt != null)
    }

    @Test
    fun notificationsFixtureDecodes() {
        val data = dataOf<NotificationsData>("notifications.json")
        assertEquals(1, data.unreadCount)
        assertEquals(2, data.items.size)
        assertEquals("share", data.items[0].kind)
        assertTrue(data.items[1].readAt != null)
    }

    @Test
    fun apiTokenFixturesDecode() {
        val list = dataOf<ApiTokensData>("api-tokens.json")
        assertEquals(1, list.tokens.size)
        assertEquals("rclone", list.tokens.first().name)
        assertEquals(listOf("webdav", "api"), list.tokens.first().scopes)
        val created = dataOf<CreatedApiTokenData>("api-token-created.json")
        assertEquals("rclone", created.apiToken.name)
        assertTrue(created.token.startsWith("dx_"))
    }
}
