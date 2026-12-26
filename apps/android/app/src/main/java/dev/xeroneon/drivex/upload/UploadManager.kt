package dev.xeroneon.drivex.upload

import kotlinx.coroutines.delay
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import okhttp3.Call
import java.io.File
import java.io.RandomAccessFile
import java.util.Collections
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

@Serializable
data class PendingUpload(
    val id: String,
    val folderId: String,
    val name: String,
    val localPath: String,
    val mime: String? = null,
    val sizeBytes: Long,
    val uploadId: String? = null,
    val receivedBytes: Long = 0,
    val replaceNodeId: String? = null,
)

enum class TaskStatus { QUEUED, UPLOADING, PROCESSING, DONE, FAILED, CANCELED }

data class UploadTask(
    val id: String,
    val name: String,
    val folderId: String,
    val sizeBytes: Long,
    val uploadedBytes: Long,
    val status: TaskStatus,
    val error: String? = null,
    val nodeId: String? = null,
    val replaceNodeId: String? = null,
)

/**
 * Resumable background upload queue. Jobs and their byte offsets are persisted
 * to `upload-queue.json`; the source file is copied into app storage first, so
 * killing the app mid-upload and reopening resumes from the server's offset.
 */
class UploadManager(
    private val context: android.content.Context,
    private val api: dev.xeroneon.drivex.data.ApiClient,
    private val prefs: dev.xeroneon.drivex.auth.AppPrefs,
    private val tokens: dev.xeroneon.drivex.auth.TokenStore,
) {
    private val appContext = context.applicationContext
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val json = dev.xeroneon.drivex.data.ApiJson
    private val queueFile = File(appContext.filesDir, "upload-queue.json")
    private val lock = Any()
    private val uploadMutex = Mutex()
    private val activeCalls = ConcurrentHashMap<String, Call>()
    private val canceledIds: MutableSet<String> = Collections.synchronizedSet(mutableSetOf())
    private val runningIds: MutableSet<String> = Collections.synchronizedSet(mutableSetOf())
    private val pending = mutableListOf<PendingUpload>()

    private val _tasks = MutableStateFlow<List<UploadTask>>(emptyList())
    val tasks: StateFlow<List<UploadTask>> = _tasks.asStateFlow()

    private val _completedTick = MutableStateFlow(0L)
    val completedTick: StateFlow<Long> = _completedTick.asStateFlow()

    private var initialized = false

    private class UploadFailure(message: String) : Exception(message)

    fun initialize() {
        if (initialized) return
        initialized = true
        val stored = readQueue()
        val now = System.currentTimeMillis()
        synchronized(lock) {
            pending.clear()
            pending.addAll(stored.filter { File(it.localPath).exists() })
            _tasks.value = pending.map {
                UploadTask(it.id, it.name, it.folderId, it.sizeBytes, it.receivedBytes, TaskStatus.QUEUED)
            }
            saveQueueLocked()
        }
        if (pending.any { it.receivedBytes > 0 }) {
            // Surface a resumable job as queued; the UI resumes once signed in.
            val stamp = now
            _completedTick.value = stamp
        }
    }

    /** Existing uploads waiting for the UI to be foreground/signed-in. */
    fun hasPending(): Boolean = synchronized(lock) { pending.isNotEmpty() }

    /** Names currently queued/uploading into a folder (used for keep-both dedupe). */
    fun activeNames(folderId: String): List<String> =
        synchronized(lock) { pending.filter { it.folderId == folderId }.map { it.name } }

    fun resumePending() {
        val ids = synchronized(lock) {
            pending.filter { File(it.localPath).exists() && it.id !in canceledIds }.map { it.id }
        }
        if (ids.isEmpty()) return
        ensureService()
        ids.forEach { startTask(it) }
    }

    fun enqueue(files: List<IncomingUpload>, folderId: String): Int {
        if (files.isEmpty()) return 0
        val created = files.map {
            PendingUpload(
                id = UUID.randomUUID().toString(),
                folderId = folderId,
                name = it.name,
                localPath = it.localPath,
                mime = it.mime,
                sizeBytes = it.sizeBytes,
                replaceNodeId = it.replaceNodeId,
            )
        }
        synchronized(lock) {
            pending.addAll(created)
            _tasks.value = _tasks.value + created.map {
                UploadTask(it.id, it.name, it.folderId, it.sizeBytes, 0, TaskStatus.QUEUED, replaceNodeId = it.replaceNodeId)
            }
            saveQueueLocked()
        }
        ensureService()
        created.forEach { startTask(it.id) }
        return created.size
    }

    fun cancel(id: String) {
        val task = _tasks.value.find { it.id == id } ?: return
        if (task.status == TaskStatus.DONE || task.status == TaskStatus.CANCELED || task.status == TaskStatus.FAILED) return
        if (task.status == TaskStatus.PROCESSING) return
        canceledIds.add(id)
        activeCalls[id]?.cancel()
        val isRunning = runningIds.contains(id)
        if (!isRunning) {
            finalizeCanceled(id)
            return
        }
        if (task.status == TaskStatus.QUEUED) {
            // Worker has not sent anything yet; mark immediately and let it finalize.
            updateTask(id) { it.copy(status = TaskStatus.CANCELED, error = null) }
        } else {
            updateTask(id) { it.copy(status = TaskStatus.CANCELED, error = null) }
        }
    }

    fun retry(id: String) {
        val task = _tasks.value.find { it.id == id } ?: return
        if (task.status != TaskStatus.FAILED) return
        val exists = synchronized(lock) { pending.any { it.id == id } }
        if (!exists) {
            dismiss(id)
            return
        }
        canceledIds.remove(id)
        updateTask(id) { it.copy(status = TaskStatus.QUEUED, error = null) }
        ensureService()
        startTask(id)
    }

    fun dismiss(id: String) {
        val task = _tasks.value.find { it.id == id } ?: return
        if (task.status == TaskStatus.QUEUED || task.status == TaskStatus.UPLOADING || task.status == TaskStatus.PROCESSING) return
        synchronized(lock) {
            _tasks.value = _tasks.value.filterNot { it.id == id }
            if (task.status == TaskStatus.FAILED) {
                pending.find { it.id == id }?.let { p ->
                    pending.remove(p)
                    runCatching { File(p.localPath).delete() }
                    saveQueueLocked()
                }
            }
            canceledIds.remove(id)
        }
    }

    fun clearFinished() {
        synchronized(lock) {
            _tasks.value = _tasks.value.filter {
                it.status == TaskStatus.QUEUED || it.status == TaskStatus.UPLOADING || it.status == TaskStatus.PROCESSING
            }
        }
    }

    private fun ensureService() {
        try {
            val intent = android.content.Intent(appContext, UploadService::class.java)
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                appContext.startForegroundService(intent)
            } else {
                appContext.startService(intent)
            }
        } catch (_: Exception) {
            // Background-start restrictions: uploads still run in-process; notification is best effort.
        }
    }

    private fun startTask(id: String) {
        synchronized(lock) {
            if (!runningIds.add(id)) return
        }
        scope.launch {
            try {
                uploadMutex.withLock { runTask(id) }
            } finally {
                runningIds.remove(id)
            }
        }
    }

    private suspend fun runTask(id: String) {
        if (id in canceledIds) {
            finalizeCanceled(id)
            return
        }
        val item = synchronized(lock) { pending.find { it.id == id } } ?: return
        val origin = prefs.origin()
        val token = tokens.readToken()
        if (origin == null || token == null) {
            failTask(id, "Sign in to upload files.")
            return
        }
        val file = File(item.localPath)
        if (!file.exists()) {
            failTask(id, "The selected file is no longer available.")
            return
        }
        updateTask(id) { it.copy(status = TaskStatus.UPLOADING, error = null) }
        try {
            var uploadId = item.uploadId
            var received = item.receivedBytes
            var chunkSize = dev.xeroneon.drivex.domain.UploadRules.DEFAULT_CHUNK

            if (uploadId != null) {
                when (val status = api.uploadStatus(origin, token, uploadId)) {
                    is dev.xeroneon.drivex.data.ApiResult.Ok -> {
                        val upload = status.value.upload
                        if (upload.status == "complete" && upload.nodeId != null) {
                            completeLocal(id, upload.nodeId, item)
                            return
                        }
                        received = upload.receivedBytes
                        chunkSize = upload.chunkSize.takeIf { it > 0 }
                            ?: dev.xeroneon.drivex.domain.UploadRules.DEFAULT_CHUNK
                        updatePending(id) { it.copy(receivedBytes = received) }
                        updateTask(id) { it.copy(uploadedBytes = received) }
                    }
                    is dev.xeroneon.drivex.data.ApiResult.Err -> {
                        if (status.code == "not_found") {
                            uploadId = null
                            received = 0
                            updatePending(id) { it.copy(uploadId = null, receivedBytes = 0) }
                        } else {
                            throw UploadFailure(status.message)
                        }
                    }
                }
            }

            if (uploadId == null) {
                when (val created = api.createUpload(origin, token, item.folderId, item.name, item.sizeBytes, item.mime, item.replaceNodeId)) {
                    is dev.xeroneon.drivex.data.ApiResult.Ok -> {
                        uploadId = created.value.upload.id
                        received = created.value.upload.receivedBytes
                        chunkSize = created.value.upload.chunkSize.takeIf { it > 0 }
                            ?: dev.xeroneon.drivex.domain.UploadRules.DEFAULT_CHUNK
                        updatePending(id) { it.copy(uploadId = uploadId, receivedBytes = received) }
                    }
                    is dev.xeroneon.drivex.data.ApiResult.Err -> throw UploadFailure(created.message)
                }
            }

            val currentUploadId = uploadId ?: throw UploadFailure("Upload session could not be created.")

            if (item.sizeBytes > 0) {
                RandomAccessFile(file, "r").use { raf ->
                    var failures = 0
                    while (received < item.sizeBytes) {
                        if (id in canceledIds) {
                            cancelRemote(origin, token, currentUploadId)
                            finalizeCanceled(id)
                            return
                        }
                        val range = dev.xeroneon.drivex.domain.UploadRules.nextChunk(received, chunkSize, item.sizeBytes)
                            ?: break
                        val buffer = ByteArray(range.length.toInt())
                        raf.seek(range.start)
                        raf.readFully(buffer)
                        val res = api.uploadChunk(
                            origin,
                            token,
                            currentUploadId,
                            buffer,
                            range.header,
                            onProgress = { sent ->
                                updateTask(id) { it.copy(uploadedBytes = range.start + minOf(sent, range.length)) }
                            },
                            onCall = { call -> activeCalls[id] = call },
                        )
                        activeCalls.remove(id)
                        when (res) {
                            is dev.xeroneon.drivex.data.ApiResult.Ok -> {
                                received = res.value.upload.receivedBytes
                                updatePending(id) { it.copy(receivedBytes = received) }
                                updateTask(id) { it.copy(uploadedBytes = received) }
                                failures = 0
                            }
                            is dev.xeroneon.drivex.data.ApiResult.Err -> {
                                if (id in canceledIds || res.code == "canceled") {
                                    cancelRemote(origin, token, currentUploadId)
                                    finalizeCanceled(id)
                                    return
                                }
                                if (res.receivedBytes != null) {
                                    received = res.receivedBytes
                                    updatePending(id) { it.copy(receivedBytes = received) }
                                    updateTask(id) { it.copy(uploadedBytes = received) }
                                    failures += 1
                                    if (failures > 5) throw UploadFailure(res.message)
                                    continue
                                }
                                val retryable = res.code == "network_error" || res.code == "internal_error" ||
                                    res.code == "unexpected_response"
                                failures += 1
                                if (!retryable || failures > 5) throw UploadFailure(res.message)
                                delay(minOf(1000L * failures, 5000L))
                                when (val st = api.uploadStatus(origin, token, currentUploadId)) {
                                    is dev.xeroneon.drivex.data.ApiResult.Ok -> {
                                        received = st.value.upload.receivedBytes
                                        updatePending(id) { it.copy(receivedBytes = received) }
                                        updateTask(id) { it.copy(uploadedBytes = received) }
                                    }
                                    is dev.xeroneon.drivex.data.ApiResult.Err -> Unit
                                }
                            }
                        }
                    }
                }
            }

            updateTask(id) { it.copy(status = TaskStatus.PROCESSING, uploadedBytes = it.sizeBytes) }
            when (val done = api.completeUpload(origin, token, currentUploadId)) {
                is dev.xeroneon.drivex.data.ApiResult.Ok -> completeLocal(id, done.value.node.id, item)
                is dev.xeroneon.drivex.data.ApiResult.Err -> {
                    if (done.code == "conflict") {
                        val st = api.uploadStatus(origin, token, currentUploadId)
                        val nodeId = (st as? dev.xeroneon.drivex.data.ApiResult.Ok)?.value?.upload?.nodeId
                        if (nodeId != null) completeLocal(id, nodeId, item) else throw UploadFailure(done.message)
                    } else {
                        throw UploadFailure(done.message)
                    }
                }
            }
        } catch (e: UploadFailure) {
            if (id in canceledIds) finalizeCanceled(id) else failTask(id, e.message ?: "Upload failed.")
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            if (id in canceledIds) finalizeCanceled(id) else failTask(id, e.message ?: "Upload failed.")
        }
    }

    private suspend fun cancelRemote(origin: String, token: String, uploadId: String) {
        runCatching { api.cancelUpload(origin, token, uploadId) }
    }

    private fun completeLocal(id: String, nodeId: String, item: PendingUpload) {
        synchronized(lock) {
            pending.removeAll { it.id == id }
            canceledIds.remove(id)
            saveQueueLocked()
        }
        runCatching { File(item.localPath).delete() }
        updateTask(id) { it.copy(status = TaskStatus.DONE, uploadedBytes = it.sizeBytes, nodeId = nodeId, error = null) }
        _completedTick.value = System.currentTimeMillis()
    }

    private fun failTask(id: String, message: String) {
        updateTask(id) { it.copy(status = TaskStatus.FAILED, error = message) }
    }

    private fun finalizeCanceled(id: String) {
        val removed = synchronized(lock) {
            val found = pending.find { it.id == id }
            if (found != null) {
                pending.remove(found)
                saveQueueLocked()
            }
            found
        }
        removed?.let { runCatching { File(it.localPath).delete() } }
        updateTask(id) { it.copy(status = TaskStatus.CANCELED, error = null) }
    }

    private fun updateTask(id: String, transform: (UploadTask) -> UploadTask) {
        synchronized(lock) {
            _tasks.value = _tasks.value.map { if (it.id == id) transform(it) else it }
        }
    }

    private fun updatePending(id: String, transform: (PendingUpload) -> PendingUpload) {
        synchronized(lock) {
            val index = pending.indexOfFirst { it.id == id }
            if (index >= 0) {
                pending[index] = transform(pending[index])
                saveQueueLocked()
            }
        }
    }

    private fun readQueue(): List<PendingUpload> = runCatching {
        if (queueFile.exists()) {
            json.decodeFromString(ListSerializer(PendingUpload.serializer()), queueFile.readText())
        } else emptyList()
    }.getOrDefault(emptyList())

    private fun saveQueueLocked() {
        runCatching {
            queueFile.writeText(json.encodeToString(ListSerializer(PendingUpload.serializer()), pending.toList()))
        }
    }
}
