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

    suspend fun clearAll() {
        dao.clearNodes()
        dao.clearFolders()
    }
}
