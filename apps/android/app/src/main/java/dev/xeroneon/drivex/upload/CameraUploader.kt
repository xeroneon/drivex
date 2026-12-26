package dev.xeroneon.drivex.upload

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.provider.MediaStore
import dev.xeroneon.drivex.DriveXApplication
import dev.xeroneon.drivex.data.ApiJson
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.MeData
import dev.xeroneon.drivex.domain.Format
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Camera auto-upload: finds photos/videos added to MediaStore after the stored
 * watermark media id, copies them into app storage and enqueues them into the
 * "Camera Uploads" folder in My Drive. Runs from the foreground app loop and a
 * periodic JobScheduler service when enabled.
 */
object CameraUploader {
    const val FOLDER_NAME = "Camera Uploads"
    private const val DEFAULT_BATCH = 200

    private val mutex = Mutex()

    data class ScanResult(val queued: Int, val folderId: String)

    fun neededPermissions(): List<String> = if (Build.VERSION.SDK_INT >= 33) {
        listOf(Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO)
    } else {
        listOf(Manifest.permission.READ_EXTERNAL_STORAGE)
    }

    fun hasPermissions(context: Context): Boolean =
        neededPermissions().all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

    /** Highest existing MediaStore id; used as the "only media added from now on" watermark. */
    suspend fun currentMaxMediaId(context: Context): Long = withContext(Dispatchers.IO) {
        val collection = MediaStore.Files.getContentUri("external")
        val projection = arrayOf(MediaStore.Files.FileColumns._ID)
        val selection = "${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (?, ?)"
        val args = arrayOf(
            MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE.toString(),
            MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO.toString(),
        )
        context.contentResolver.query(
            collection,
            projection,
            selection,
            args,
            "${MediaStore.Files.FileColumns._ID} DESC",
        )?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getLong(0) else 0L
        } ?: 0L
    }

    private data class MediaRow(val id: Long, val name: String, val mime: String?)

    private fun newMedia(context: Context, afterId: Long, limit: Int): List<MediaRow> {
        val collection = MediaStore.Files.getContentUri("external")
        val idColumn = MediaStore.MediaColumns._ID
        val projection = arrayOf(idColumn, MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.MIME_TYPE)
        val selection = "$idColumn > ? AND ${MediaStore.Files.FileColumns.MEDIA_TYPE} IN (?, ?)"
        val args = arrayOf(
            afterId.toString(),
            MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE.toString(),
            MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO.toString(),
        )
        val rows = mutableListOf<MediaRow>()
        context.contentResolver.query(
            collection,
            projection,
            selection,
            args,
            "$idColumn ASC",
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndexOrThrow(idColumn)
            val nameIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
            val mimeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
            while (cursor.moveToNext() && rows.size < limit) {
                val id = cursor.getLong(idIdx)
                val name = if (nameIdx >= 0) cursor.getString(nameIdx) else null
                val mime = if (mimeIdx >= 0) cursor.getString(mimeIdx) else null
                rows.add(MediaRow(id, name?.takeIf { it.isNotBlank() } ?: "IMG_$id.jpg", mime))
            }
        }
        return rows
    }

    private suspend fun rootFolderId(app: DriveXApplication): String? {
        val snapshot = app.prefs.sessionJson() ?: return null
        return runCatching {
            val me = ApiJson.decodeFromString(MeData.serializer(), snapshot)
            (me.drives.firstOrNull { it.kind == "personal" } ?: me.drives.firstOrNull())?.rootNodeId
        }.getOrNull()?.takeIf { it.isNotBlank() }
    }

    private suspend fun ensureFolder(app: DriveXApplication, origin: String, token: String): ApiResult<String> {
        var folderId = app.prefs.cameraFolderId()
        if (folderId != null) {
            when (val check = app.api.children(origin, token, folderId, "name", "asc")) {
                is ApiResult.Ok -> return ApiResult.Ok(folderId)
                is ApiResult.Err -> {
                    if (check.code == "not_found" || check.code == "forbidden") {
                        folderId = null
                    } else {
                        return check
                    }
                }
            }
        }
        val rootId = rootFolderId(app) ?: app.sessionOrNullRootId() ?: return ApiResult.Err("No folder for camera uploads.")
        return when (val created = app.api.createFolder(origin, token, rootId, FOLDER_NAME)) {
            is ApiResult.Ok -> {
                val id = created.value.node.id
                app.prefs.saveCameraFolderId(id)
                ApiResult.Ok(id)
            }
            is ApiResult.Err -> created
        }
    }

    private fun DriveXApplication.sessionOrNullRootId(): String? {
        val snapshot = prefs.sessionJson() ?: return null
        return runCatching {
            val me = ApiJson.decodeFromString(MeData.serializer(), snapshot)
            (me.drives.firstOrNull { it.kind == "personal" } ?: me.drives.firstOrNull())?.rootNodeId
        }.getOrNull()
    }

    suspend fun scanAndEnqueue(
        app: DriveXApplication,
        context: Context = app,
        maxPerRun: Int = DEFAULT_BATCH,
    ): ApiResult<ScanResult> = mutex.withLock {
        withContext(Dispatchers.IO) {
            try {
                if (!app.prefs.cameraUploadEnabled()) return@withContext ApiResult.Ok(ScanResult(0, ""))
                if (!hasPermissions(context)) {
                    return@withContext ApiResult.Err(
                        "Allow photo and video access in Android settings to use camera auto-upload.",
                    )
                }
                val token = app.tokens.readToken()
                    ?: return@withContext ApiResult.Err("Sign in to use camera auto-upload.")
                val origin = app.prefs.origin()
                    ?: return@withContext ApiResult.Err("Server not configured.")
                val folderId = when (val folder = ensureFolder(app, origin.trimEnd('/'), token)) {
                    is ApiResult.Ok -> folder.value
                    is ApiResult.Err -> return@withContext folder
                }
                val afterId = app.prefs.cameraLastMediaId()
                val rows = newMedia(context, afterId, maxPerRun)
                if (rows.isEmpty()) return@withContext ApiResult.Ok(ScanResult(0, folderId))

                val existing = mutableSetOf<String>()
                existing.addAll(runCatching { app.repo.childrenOnce(folderId).map { it.name } }.getOrDefault(emptyList()))
                existing.addAll(app.uploads.activeNames(folderId))
                val destDir = File(app.filesDir, "upload-src")
                val accepted = mutableListOf<IncomingUpload>()
                val collection = MediaStore.Files.getContentUri("external")
                var highWater = afterId
                for (row in rows) {
                    highWater = row.id
                    val docUri = ContentUris.withAppendedId(collection, row.id)
                    val incoming = FileIntake.intake(context, docUri, destDir) ?: continue
                    val baseName = incoming.name.ifBlank { row.name }
                    val unique = Format.dedupeName(baseName, existing)
                    existing.add(unique)
                    accepted.add(incoming.copy(name = unique, mime = incoming.mime ?: row.mime))
                }
                app.prefs.saveCameraLastMediaId(highWater)
                val queued = if (accepted.isNotEmpty()) app.uploads.enqueue(accepted, folderId) else 0
                ApiResult.Ok(ScanResult(queued, folderId))
            } catch (err: Exception) {
                ApiResult.Err(err.message ?: "Camera upload scan failed.")
            }
        }
    }
}
