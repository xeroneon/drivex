package dev.xeroneon.drivex.data

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "cached_nodes")
data class CachedNode(
    @PrimaryKey val id: String,
    val driveId: String,
    val parentId: String?,
    val kind: String,
    val name: String,
    val mime: String?,
    val sizeBytes: Long?,
    val version: Int,
    val createdAt: String,
    val modifiedAt: String,
    val trashedAt: String?,
    val inTrash: Boolean,
    val starred: Boolean = false,
    val readOnly: Boolean = false,
    val cachedAt: Long,
)

@Entity(tableName = "cached_folders")
data class CachedFolder(
    @PrimaryKey val nodeId: String,
    val name: String,
    val breadcrumbJson: String,
    val syncedAt: Long,
    val readOnly: Boolean = false,
)

fun NodeSummary.toCached(now: Long): CachedNode = CachedNode(
    id = id,
    driveId = driveId,
    parentId = parentId,
    kind = kind,
    name = name,
    mime = mime,
    sizeBytes = sizeBytes,
    version = version,
    createdAt = createdAt,
    modifiedAt = modifiedAt,
    trashedAt = trashedAt,
    inTrash = inTrash,
    starred = starred,
    readOnly = readOnly,
    cachedAt = now,
)

fun CachedNode.toSummary(): NodeSummary = NodeSummary(
    id = id,
    driveId = driveId,
    parentId = parentId,
    kind = kind,
    name = name,
    mime = mime,
    sizeBytes = sizeBytes,
    version = version,
    createdAt = createdAt,
    modifiedAt = modifiedAt,
    trashedAt = trashedAt,
    inTrash = inTrash,
    starred = starred,
    readOnly = readOnly,
)

@Dao
interface NodeDao {
    @Query("SELECT * FROM cached_nodes WHERE parentId = :parentId AND inTrash = 0")
    fun observeChildren(parentId: String): Flow<List<CachedNode>>

    @Query("SELECT * FROM cached_nodes WHERE parentId = :parentId AND inTrash = 0")
    suspend fun children(parentId: String): List<CachedNode>

    @Query("SELECT * FROM cached_folders WHERE nodeId = :nodeId")
    fun observeFolder(nodeId: String): Flow<CachedFolder?>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertNodes(nodes: List<CachedNode>)

    @Query("DELETE FROM cached_nodes WHERE parentId = :parentId")
    suspend fun deleteChildren(parentId: String)

    @Query("SELECT * FROM cached_nodes WHERE id = :nodeId")
    suspend fun node(nodeId: String): CachedNode?

    @Query("UPDATE cached_nodes SET name = :name WHERE id = :nodeId")
    suspend fun renameNode(nodeId: String, name: String)

    @Query("UPDATE cached_folders SET name = :name WHERE nodeId = :nodeId")
    suspend fun renameFolder(nodeId: String, name: String)

    @Query("UPDATE cached_nodes SET parentId = :parentId WHERE id = :nodeId")
    suspend fun moveNode(nodeId: String, parentId: String)

    @Query("UPDATE cached_nodes SET inTrash = 1, trashedAt = :now WHERE id = :nodeId")
    suspend fun trashNode(nodeId: String, now: String)

    @Query("UPDATE cached_nodes SET inTrash = 0, trashedAt = NULL WHERE id = :nodeId")
    suspend fun restoreNode(nodeId: String)

    @Query("UPDATE cached_nodes SET starred = :starred WHERE id = :nodeId")
    suspend fun starNode(nodeId: String, starred: Boolean)

    @Query("DELETE FROM cached_nodes WHERE id = :nodeId")
    suspend fun deleteNode(nodeId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertFolder(folder: CachedFolder)

    @Transaction
    suspend fun replaceChildren(parentId: String, nodes: List<CachedNode>) {
        deleteChildren(parentId)
        upsertNodes(nodes)
    }

    @Query("DELETE FROM cached_nodes")
    suspend fun clearNodes()

    @Query("DELETE FROM cached_folders")
    suspend fun clearFolders()
}

@Database(entities = [CachedNode::class, CachedFolder::class], version = 3, exportSchema = false)
abstract class NodeCacheDatabase : RoomDatabase() {
    abstract fun nodeDao(): NodeDao
}
