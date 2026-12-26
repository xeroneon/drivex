package dev.xeroneon.drivex.data

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/**
 * Node listing repository: Room is the offline cache, the API is the truth.
 * Screens observe Room (so lists render instantly and offline) and call
 * [refreshChildren] to sync a visited folder.
 */
class NodesRepository(
    private val dao: NodeDao,
    private val json: Json = ApiJson,
) {
    fun observeChildren(parentId: String): Flow<List<NodeSummary>> =
        dao.observeChildren(parentId).map { list -> list.map { it.toSummary() } }

    fun observeFolder(nodeId: String): Flow<CachedFolder?> = dao.observeFolder(nodeId)

    suspend fun childrenOnce(parentId: String): List<NodeSummary> = dao.children(parentId).map { it.toSummary() }

    fun breadcrumbOf(folder: CachedFolder?): List<BreadcrumbItem> {
        if (folder == null) return emptyList()
        return runCatching {
            json.decodeFromString(ListSerializer(BreadcrumbItem.serializer()), folder.breadcrumbJson)
        }.getOrDefault(emptyList())
    }

    suspend fun refreshChildren(
        api: ApiClient,
        origin: String,
        token: String,
        folderId: String,
    ): ApiResult<ListNodesData> {
        val res = api.children(origin, token, folderId)
        if (res is ApiResult.Ok) {
            val now = System.currentTimeMillis()
            val data = res.value
            dao.replaceChildren(folderId, data.children.map { it.toCached(now) })
            dao.upsertFolder(
                CachedFolder(
                    nodeId = folderId,
                    name = data.parent.name,
                    breadcrumbJson = json.encodeToString(
                        ListSerializer(BreadcrumbItem.serializer()),
                        data.breadcrumb,
                    ),
                    syncedAt = now,
                    readOnly = data.parent.readOnly,
                ),
            )
        }
        return res
    }

    suspend fun cachedNode(nodeId: String): NodeSummary? = dao.node(nodeId)?.toSummary()

    suspend fun insertPlaceholderFolder(
        nodeId: String,
        parentId: String,
        name: String,
        driveId: String,
    ) {
        val now = java.time.Instant.now().toString()
        dao.upsertNodes(
            listOf(
                CachedNode(
                    id = nodeId,
                    driveId = driveId,
                    parentId = parentId,
                    kind = "folder",
                    name = name,
                    mime = null,
                    sizeBytes = null,
                    version = 1,
                    createdAt = now,
                    modifiedAt = now,
                    trashedAt = null,
                    inTrash = false,
                    starred = false,
                    readOnly = false,
                    cachedAt = System.currentTimeMillis(),
                ),
            ),
        )
    }

    suspend fun optimisticRename(nodeId: String, name: String) {
        dao.renameNode(nodeId, name)
        dao.renameFolder(nodeId, name)
    }

    suspend fun optimisticMove(nodeId: String, parentId: String) {
        dao.moveNode(nodeId, parentId)
    }

    suspend fun optimisticTrash(nodeId: String) {
        dao.trashNode(nodeId, java.time.Instant.now().toString())
    }

    suspend fun optimisticStar(nodeId: String, starred: Boolean) {
        dao.starNode(nodeId, starred)
    }

    suspend fun optimisticRestore(nodeId: String) {
        dao.restoreNode(nodeId)
    }

    suspend fun deleteCachedNode(nodeId: String) {
        dao.deleteNode(nodeId)
    }

    suspend fun clearAll() {
        dao.clearNodes()
        dao.clearFolders()
    }
}
