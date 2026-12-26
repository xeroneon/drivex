package dev.xeroneon.drivex.data

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import java.io.File

@Serializable
private data class CachedTrash(val items: List<NodeSummary>, val retentionDays: Int = 30, val savedAt: Long = 0)

@Serializable
private data class CachedNodeList(val items: List<NodeSummary>, val savedAt: Long = 0)

@Serializable
private data class CachedShared(val items: List<SharedWithMeItem>, val savedAt: Long = 0)

@Serializable
private data class CollectionCacheFile(
    val userId: String,
    val trash: CachedTrash? = null,
    val starred: CachedNodeList? = null,
    val recent: CachedNodeList? = null,
    val shared: CachedShared? = null,
)

/**
 * Last successful snapshots of the special views (Trash, Starred, Recent, Shared with me),
 * scoped to one user id so another account on the same device never sees stale entries.
 * Folder listings already live in Room; these views are served by separate API endpoints.
 */
class CollectionCacheStore(context: Context) {
    private val file = File(context.applicationContext.filesDir, "collection-cache.json")

    private fun read(userId: String): CollectionCacheFile {
        if (!file.exists()) return CollectionCacheFile(userId)
        val decoded = runCatching {
            ApiJson.decodeFromString(CollectionCacheFile.serializer(), file.readText())
        }.getOrNull() ?: return CollectionCacheFile(userId)
        return if (decoded.userId == userId) decoded else CollectionCacheFile(userId)
    }

    private fun write(value: CollectionCacheFile) {
        runCatching {
            file.parentFile?.mkdirs()
            file.writeText(ApiJson.encodeToString(CollectionCacheFile.serializer(), value))
        }
    }

    @Synchronized
    fun loadTrash(userId: String): TrashData? =
        read(userId).trash?.let { TrashData(it.items, it.retentionDays, fromCache = true) }

    @Synchronized
    fun saveTrash(userId: String, data: TrashData) {
        val current = read(userId)
        write(
            current.copy(
                trash = CachedTrash(data.items, data.retentionDays, System.currentTimeMillis()),
            ),
        )
    }

    @Synchronized
    fun loadStarred(userId: String): NodeListResult? =
        read(userId).starred?.let { NodeListResult(it.items, fromCache = true, savedAt = it.savedAt) }

    @Synchronized
    fun saveStarred(userId: String, items: List<NodeSummary>) {
        val current = read(userId)
        write(current.copy(starred = CachedNodeList(items, System.currentTimeMillis())))
    }

    @Synchronized
    fun loadRecent(userId: String): NodeListResult? =
        read(userId).recent?.let { NodeListResult(it.items, fromCache = true, savedAt = it.savedAt) }

    @Synchronized
    fun saveRecent(userId: String, items: List<NodeSummary>) {
        val current = read(userId)
        write(current.copy(recent = CachedNodeList(items, System.currentTimeMillis())))
    }

    @Synchronized
    fun loadShared(userId: String): SharedListResult? =
        read(userId).shared?.let { SharedListResult(it.items, fromCache = true, savedAt = it.savedAt) }

    @Synchronized
    fun saveShared(userId: String, items: List<SharedWithMeItem>) {
        val current = read(userId)
        write(current.copy(shared = CachedShared(items, System.currentTimeMillis())))
    }

    @Synchronized
    fun updateRename(userId: String, nodeId: String, name: String) {
        val current = read(userId)
        fun renameNodes(items: List<NodeSummary>) = items.map { if (it.id == nodeId) it.copy(name = name) else it }
        write(
            current.copy(
                trash = current.trash?.let { it.copy(items = renameNodes(it.items)) },
                starred = current.starred?.let { it.copy(items = renameNodes(it.items)) },
                recent = current.recent?.let { it.copy(items = renameNodes(it.items)) },
                shared = current.shared?.let { cached ->
                    cached.copy(items = cached.items.map { if (it.id == nodeId) it.copy(name = name) else it })
                },
            ),
        )
    }

    @Synchronized
    fun updateStar(userId: String, node: NodeSummary) {
        val current = read(userId)
        val starred = current.starred?.let { cached ->
            val exists = cached.items.any { it.id == node.id }
            val next = when {
                node.starred && !exists -> listOf(node) + cached.items
                node.starred -> cached.items.map { if (it.id == node.id) it.copy(starred = true) else it }
                else -> cached.items.filter { it.id != node.id }
            }
            cached.copy(items = next)
        }
        val recent = current.recent?.let { cached ->
            cached.copy(items = cached.items.map { if (it.id == node.id) it.copy(starred = node.starred) else it })
        }
        write(current.copy(starred = starred, recent = recent))
    }

    /** Put a trashed node in the Trash snapshot and drop it from Starred/Recent. */
    @Synchronized
    fun addTrash(userId: String, node: NodeSummary) {
        val current = read(userId)
        val nowIso = java.time.Instant.now().toString()
        val trashed = node.copy(inTrash = true, trashedAt = node.trashedAt ?: nowIso)
        val existingTrash = current.trash
        val nextTrash = if (existingTrash == null) {
            CachedTrash(listOf(trashed), 30, System.currentTimeMillis())
        } else {
            existingTrash.copy(
                items = listOf(trashed) + existingTrash.items.filter { it.id != node.id },
                savedAt = System.currentTimeMillis(),
            )
        }
        write(
            current.copy(
                trash = nextTrash,
                starred = current.starred?.let { it.copy(items = it.items.filter { item -> item.id != node.id }) },
                recent = current.recent?.let { it.copy(items = it.items.filter { item -> item.id != node.id }) },
            ),
        )
    }

    /** Remove a node that was permanently deleted or restored from the Trash snapshot. */
    @Synchronized
    fun removeFromTrash(userId: String, nodeId: String) {
        val current = read(userId)
        val trash = current.trash ?: return
        write(
            current.copy(
                trash = trash.copy(
                    items = trash.items.filter { it.id != nodeId },
                    savedAt = System.currentTimeMillis(),
                ),
            ),
        )
    }

    @Synchronized
    fun clearTrash(userId: String) {
        val current = read(userId)
        write(current.copy(trash = CachedTrash(emptyList(), 30, System.currentTimeMillis())))
    }

    @Synchronized
    fun clear() {
        runCatching { if (file.exists()) file.delete() }
    }
}
