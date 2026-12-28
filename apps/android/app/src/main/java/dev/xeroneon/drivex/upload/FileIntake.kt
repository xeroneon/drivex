package dev.xeroneon.drivex.upload

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import java.io.File
import java.util.UUID

@Serializable
data class IncomingUpload(
    val id: String,
    val localPath: String,
    val name: String,
    val mime: String? = null,
    val sizeBytes: Long,
    val replaceNodeId: String? = null,
)

/** Copies a content:// (SAF / share) file into app-private storage so uploads can resume. */
object FileIntake {
    /** Copies a plain File from device storage (Local files explorer) into app storage. */
    suspend fun intakeFile(source: File, destDir: File): IncomingUpload? = withContext(Dispatchers.IO) {
        if (!source.isFile || !source.canRead()) return@withContext null
        val safeName = source.name.replace('/', '_').take(180).ifBlank { "file" }
        destDir.mkdirs()
        val id = UUID.randomUUID().toString()
        val target = File(destDir, "$id-$safeName")
        try {
            source.inputStream().use { input ->
                target.outputStream().use { sink -> input.copyTo(sink, 64 * 1024) }
            }
        } catch (_: Exception) {
            target.delete()
            return@withContext null
        }
        if (!target.exists()) return@withContext null
        val mime = dev.xeroneon.drivex.domain.LocalBrowse.mimeFor(safeName)
            ?: android.webkit.MimeTypeMap.getSingleton()
                .getMimeTypeFromExtension(dev.xeroneon.drivex.domain.Format.extensionOf(safeName))
        IncomingUpload(
            id = id,
            localPath = target.absolutePath,
            name = safeName,
            mime = mime,
            sizeBytes = target.length(),
        )
    }

    suspend fun intake(context: Context, uri: Uri, destDir: File): IncomingUpload? = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        var displayName: String? = null
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) displayName = cursor.getString(idx)
            }
        }
        val rawName = displayName?.takeIf { it.isNotBlank() }
            ?: uri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() }
            ?: "upload.bin"
        val safeName = rawName.replace('/', '_').take(180)
        destDir.mkdirs()
        val id = UUID.randomUUID().toString()
        val target = File(destDir, "$id-$safeName")
        try {
            val input = resolver.openInputStream(uri) ?: return@withContext null
            input.use { source ->
                target.outputStream().use { sink -> source.copyTo(sink, 64 * 1024) }
            }
        } catch (_: Exception) {
            target.delete()
            return@withContext null
        }
        if (!target.exists()) return@withContext null
        IncomingUpload(
            id = id,
            localPath = target.absolutePath,
            name = safeName,
            mime = resolver.getType(uri)?.takeIf { it.isNotBlank() },
            sizeBytes = target.length(),
        )
    }
}

@Serializable
data class InboxFile(
    val id: String,
    val localPath: String,
    val name: String,
    val mime: String? = null,
    val sizeBytes: Long,
)

/**
 * Share-target inbox ("Save to DriveX"): incoming share streams are copied
 * immediately (while the URI permission is live) and persisted until the user
 * is signed in, then drained into the upload queue for My Drive.
 */
class ShareInbox(context: Context) {
    private val appContext = context.applicationContext
    private val dir = File(appContext.filesDir, "share-inbox")
    private val file = File(appContext.filesDir, "share-inbox.json")
    private val json = dev.xeroneon.drivex.data.ApiJson
    private val lock = Any()

    fun extractUris(intent: android.content.Intent?): List<Uri> {
        if (intent == null) return emptyList()
        val action = intent.action
        if (action != android.content.Intent.ACTION_SEND && action != android.content.Intent.ACTION_SEND_MULTIPLE) {
            return emptyList()
        }
        val uris = mutableListOf<Uri>()
        if (action == android.content.Intent.ACTION_SEND) {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra<Uri>(android.content.Intent.EXTRA_STREAM)?.let { uris.add(it) }
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableArrayListExtra<Uri>(android.content.Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        }
        intent.clipData?.let { clip ->
            for (i in 0 until clip.itemCount) clip.getItemAt(i).uri?.let { if (it !in uris) uris.add(it) }
        }
        return uris.distinct()
    }

    suspend fun accept(uris: List<Uri>): Int {
        if (uris.isEmpty()) return 0
        val accepted = mutableListOf<InboxFile>()
        for (uri in uris) {
            val incoming = FileIntake.intake(appContext, uri, dir) ?: continue
            accepted.add(InboxFile(incoming.id, incoming.localPath, incoming.name, incoming.mime, incoming.sizeBytes))
        }
        if (accepted.isNotEmpty()) {
            synchronized(lock) {
                val list = readLocked().toMutableList()
                list.addAll(accepted)
                writeLocked(list)
            }
        }
        return accepted.size
    }

    fun peek(): List<InboxFile> = synchronized(lock) { readLocked() }

    fun clear() {
        synchronized(lock) { writeLocked(emptyList()) }
    }

    private fun readLocked(): List<InboxFile> = runCatching {
        if (file.exists()) {
            json.decodeFromString(
                kotlinx.serialization.builtins.ListSerializer(InboxFile.serializer()),
                file.readText(),
            )
        } else emptyList()
    }.getOrDefault(emptyList())

    private fun writeLocked(list: List<InboxFile>) {
        runCatching {
            file.writeText(
                json.encodeToString(kotlinx.serialization.builtins.ListSerializer(InboxFile.serializer()), list),
            )
        }
    }
}
