package dev.xeroneon.drivex.domain

enum class FileCategory { FOLDER, IMAGE, PDF, DOC, SHEET, SLIDE, TEXT, CODE, AUDIO, VIDEO, ARCHIVE, OTHER }

enum class PreviewKind { IMAGE, TEXT, AUDIO, VIDEO, EXTERNAL }

data class FileVisual(
    val category: FileCategory,
    val label: String,
    val badge: String,
    val thumbnail: Boolean,
)

/** Mime/extension classification mirroring the web client's file-visual rules. */
object FileVisuals {
    private val imageMimes = setOf(
        "image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp",
        "image/svg+xml", "image/x-icon",
    )
    private val textExt = setOf("txt", "md", "markdown", "log", "csv", "tsv", "rtf")
    private val codeExt = setOf(
        "js", "mjs", "jsx", "ts", "tsx", "py", "rb", "go", "rs", "sh", "css", "html", "htm",
        "json", "yaml", "yml", "xml", "sql", "toml", "ini", "conf", "c", "h", "cpp", "java", "kt",
    )
    private val extLabels = mapOf(
        "png" to "PNG image", "jpg" to "JPEG image", "jpeg" to "JPEG image", "gif" to "GIF image",
        "webp" to "WebP image", "avif" to "AVIF image", "bmp" to "BMP image", "svg" to "SVG image",
        "ico" to "Icon", "heic" to "HEIC image", "pdf" to "PDF document", "doc" to "Word document",
        "docx" to "Word document", "odt" to "Document", "rtf" to "Rich text", "xls" to "Excel spreadsheet",
        "xlsx" to "Excel spreadsheet", "ods" to "Spreadsheet", "ppt" to "PowerPoint presentation",
        "pptx" to "PowerPoint presentation", "odp" to "Presentation", "zip" to "ZIP archive",
        "tar" to "TAR archive", "gz" to "Gzip archive", "tgz" to "Gzip archive", "7z" to "7z archive",
        "rar" to "RAR archive", "mp3" to "MP3 audio", "wav" to "WAV audio", "flac" to "FLAC audio",
        "aac" to "AAC audio", "m4a" to "M4A audio", "ogg" to "OGG audio", "mp4" to "MP4 video",
        "m4v" to "MP4 video", "webm" to "WebM video", "mov" to "QuickTime video", "mkv" to "MKV video",
        "avi" to "AVI video", "md" to "Markdown", "txt" to "Text file", "log" to "Log file",
        "csv" to "CSV file", "json" to "JSON file", "html" to "HTML file", "htm" to "HTML file",
        "epub" to "EPUB book",
    )

    fun of(kind: String, mime: String?, name: String): FileVisual {
        if (kind == "folder") return FileVisual(FileCategory.FOLDER, "Folder", "FLD", false)
        val m = (mime ?: "").lowercase()
        val ext = Format.extensionOf(name)
        fun visual(category: FileCategory, badge: String = ext.uppercase().take(3).ifEmpty { "FILE" }) =
            FileVisual(category, extLabels[ext] ?: defaultLabel(category, ext), badge, false)

        if (m in imageMimes || (m.startsWith("image/") && m != "image/heic")) {
            val svg = m == "image/svg+xml" || ext == "svg"
            return FileVisual(
                FileCategory.IMAGE,
                extLabels[ext] ?: "Image",
                "IMG",
                thumbnail = !svg,
            )
        }
        if (m == "application/pdf" || ext == "pdf") return visual(FileCategory.PDF, "PDF")
        if (m.contains("wordprocessingml") || m == "application/msword" || m.contains("opendocument.text") ||
            ext in setOf("doc", "docx", "odt", "rtf")
        ) return visual(FileCategory.DOC, "DOC")
        if (m.contains("spreadsheetml") || m == "application/vnd.ms-excel" || m.contains("opendocument.spreadsheet") ||
            ext in setOf("xls", "xlsx", "ods", "csv", "tsv")
        ) return visual(FileCategory.SHEET, "XLS")
        if (m.contains("presentationml") || m == "application/vnd.ms-powerpoint" ||
            m.contains("opendocument.presentation") || ext in setOf("ppt", "pptx", "odp")
        ) return visual(FileCategory.SLIDE, "PPT")
        if (m.startsWith("audio/") || ext in setOf("mp3", "wav", "flac", "aac", "m4a", "ogg", "opus")) {
            return visual(FileCategory.AUDIO, "AUD")
        }
        if (m.startsWith("video/") || ext in setOf("mp4", "m4v", "webm", "mov", "mkv", "avi", "ogv")) {
            return visual(FileCategory.VIDEO, "VID")
        }
        if (m.contains("zip") || m.contains("gzip") || m.contains("tar") || m.contains("compressed") ||
            m.contains("rar") || ext in setOf("zip", "tar", "gz", "tgz", "bz2", "xz", "7z", "rar", "iso")
        ) return visual(FileCategory.ARCHIVE, "ZIP")
        if (ext in codeExt) return visual(FileCategory.CODE, "</>")
        if (m.startsWith("text/") || ext in textExt || m == "application/json") {
            return visual(FileCategory.TEXT, ext.uppercase().take(3).ifEmpty { "TXT" })
        }
        return FileVisual(FileCategory.OTHER, extLabels[ext] ?: if (ext.isNotEmpty()) "${ext.uppercase()} file" else "File", ext.uppercase().take(4).ifEmpty { "FILE" }, false)
    }

    private fun defaultLabel(category: FileCategory, ext: String): String = when (category) {
        FileCategory.PDF -> "PDF document"
        FileCategory.DOC -> "Document"
        FileCategory.SHEET -> "Spreadsheet"
        FileCategory.SLIDE -> "Presentation"
        FileCategory.AUDIO -> "Audio"
        FileCategory.VIDEO -> "Video"
        FileCategory.ARCHIVE -> "Archive"
        FileCategory.CODE -> if (ext.isNotEmpty()) "${ext.uppercase()} file" else "Code"
        FileCategory.TEXT -> "Text file"
        FileCategory.IMAGE -> "Image"
        FileCategory.FOLDER -> "Folder"
        FileCategory.OTHER -> "File"
    }

    /** How the in-app preview renders the node. */
    fun previewKind(mime: String?, name: String): PreviewKind {
        val v = of("file", mime, name)
        val m = (mime ?: "").lowercase()
        return when (v.category) {
            FileCategory.IMAGE -> if (m == "image/svg+xml" || Format.extensionOf(name) == "svg") PreviewKind.TEXT else PreviewKind.IMAGE
            FileCategory.TEXT, FileCategory.CODE -> PreviewKind.TEXT
            FileCategory.AUDIO -> PreviewKind.AUDIO
            FileCategory.VIDEO -> PreviewKind.VIDEO
            else -> PreviewKind.EXTERNAL
        }
    }
}

