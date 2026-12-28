package dev.xeroneon.drivex.domain

import java.io.File

/** A storage root on the device (internal shared storage, SD card, …). */
data class LocalRoot(val path: String, val name: String, val primary: Boolean = false)

/** One file or folder on the device. */
data class LocalEntry(
    val path: String,
    val name: String,
    val isDirectory: Boolean,
    val sizeBytes: Long,
    val modifiedAt: Long,
)

/** Breadcrumb segment for a directory path. */
data class LocalCrumb(val name: String, val path: String)

/** Pure local-filesystem helpers: listing, folder-first sorting, breadcrumbs, MIME hints. */
object LocalBrowse {
    fun entryOf(file: File): LocalEntry = LocalEntry(
        path = file.absolutePath,
        name = file.name.ifEmpty { file.absolutePath },
        isDirectory = file.isDirectory,
        sizeBytes = if (file.isFile) file.length() else 0L,
        modifiedAt = file.lastModified(),
    )

    /** Lists a directory; null when Android denies access or the folder is gone. */
    fun list(dir: File): List<LocalEntry>? {
        val files = dir.listFiles() ?: return null
        return files.map { entryOf(it) }
    }

    /** Folder-first ordering mirroring [NodeSort] for the main drive list. */
    fun sort(entries: List<LocalEntry>, field: SortField, order: SortOrder): List<LocalEntry> {
        val cmp = Comparator<LocalEntry> { a, b ->
            if (a.isDirectory != b.isDirectory) {
                return@Comparator if (a.isDirectory) -1 else 1
            }
            val base = when (field) {
                SortField.NAME -> NodeSort.naturalCompare(a.name, b.name)
                SortField.MODIFIED -> a.modifiedAt.compareTo(b.modifiedAt)
                SortField.SIZE -> a.sizeBytes.compareTo(b.sizeBytes)
            }
            val directed = if (order == SortOrder.ASC) base else -base
            if (directed != 0) directed else a.name.compareTo(b.name, ignoreCase = true)
        }
        return entries.sortedWith(cmp)
    }

    fun crumbs(rootName: String, rootPath: String, currentPath: String): List<LocalCrumb> {
        val root = rootPath.trimEnd('/')
        val rootCrumb = LocalCrumb(rootName, root.ifEmpty { "/" })
        val current = currentPath.trimEnd('/')
        if (root.isEmpty() || current == root || !current.startsWith("$root/")) {
            return listOf(rootCrumb)
        }
        val out = mutableListOf(rootCrumb)
        var acc = root
        for (segment in current.removePrefix("$root/").split('/')) {
            if (segment.isEmpty()) continue
            acc = "$acc/$segment"
            out.add(LocalCrumb(segment, acc))
        }
        return out
    }

    fun canGoUp(rootPath: String, currentPath: String): Boolean {
        val root = rootPath.trimEnd('/')
        val current = currentPath.trimEnd('/')
        return root.isNotEmpty() && current.startsWith("$root/") && current.length > root.length
    }

    /** Parent directory, never above [rootPath]. */
    fun parentWithin(rootPath: String, currentPath: String): String {
        val root = rootPath.trimEnd('/')
        val current = currentPath.trimEnd('/')
        if (!canGoUp(root, current)) return current
        val parent = current.substringBeforeLast('/', missingDelimiterValue = root)
        return if (parent == root || parent.startsWith("$root/")) parent else root
    }

    private val imageMimes = mapOf(
        "png" to "image/png",
        "jpg" to "image/jpeg",
        "jpeg" to "image/jpeg",
        "gif" to "image/gif",
        "webp" to "image/webp",
        "bmp" to "image/bmp",
        "svg" to "image/svg+xml",
        "avif" to "image/avif",
        "heic" to "image/heic",
        "ico" to "image/x-icon",
    )

    /** Image extensions need an explicit MIME so [FileVisuals] shows thumbnails. */
    fun mimeFor(name: String): String? = imageMimes[Format.extensionOf(name)]
}
