package dev.xeroneon.drivex.data

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import java.io.File

@Serializable
data class OfflineMutation(
    val id: String,
    val op: String,
    val nodeId: String? = null,
    val tempId: String? = null,
    val parentId: String? = null,
    val name: String? = null,
    val starred: Boolean? = null,
)

/** Persistent FIFO of mutations queued while offline. */
class OfflineQueueStore(context: Context) {
    private val file = File(context.applicationContext.filesDir, "offline-mutations.json")

    fun list(): List<OfflineMutation> {
        if (!file.exists()) return emptyList()
        return runCatching {
            ApiJson.decodeFromString(kotlinx.serialization.builtins.ListSerializer(OfflineMutation.serializer()), file.readText())
        }.getOrDefault(emptyList())
    }

    fun save(items: List<OfflineMutation>) {
        runCatching {
            file.parentFile?.mkdirs()
            file.writeText(ApiJson.encodeToString(kotlinx.serialization.builtins.ListSerializer(OfflineMutation.serializer()), items))
        }
    }

    fun clear() {
        runCatching { if (file.exists()) file.delete() }
    }
}
