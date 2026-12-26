package dev.xeroneon.drivex.upload

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/**
 * Reads a SAF document tree (from OpenDocumentTree) recursively, copying each
 * file into app-private storage immediately while the URI grant is live so the
 * existing resumable upload queue can take over. Folder creation on DriveX is
 * handled by the controller after this snapshot is built.
 */
object SafTree {
    data class Tree(
        val name: String,
        val files: List<IncomingUpload>,
        val folders: List<Tree>,
    )

    private data class Row(
        val docId: String,
        val name: String,
        val mime: String?,
    )

    private const val MAX_DEPTH = 32

    suspend fun read(context: Context, treeUri: Uri, destDir: File): Tree? = withContext(Dispatchers.IO) {
        runCatching {
            val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
            val rootName = queryName(context, treeUri, rootDocId)?.takeIf { it.isNotBlank() } ?: "Uploaded folder"
            readDirectory(context, treeUri, rootDocId, rootName, destDir, 0)
        }.getOrNull()
    }

    private fun queryName(context: Context, treeUri: Uri, docId: String): String? {
        val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
        return context.contentResolver.query(
            docUri,
            arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
            null,
            null,
            null,
        )?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(0) else null
        }
    }

    private fun children(context: Context, treeUri: Uri, parentDocId: String): List<Row> {
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
        )
        val rows = mutableListOf<Row>()
        context.contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
            val idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
            val nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
            val mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
            while (cursor.moveToNext()) {
                val id = if (idIdx >= 0) cursor.getString(idIdx) else null
                val name = if (nameIdx >= 0) cursor.getString(nameIdx) else null
                if (id.isNullOrBlank() || name.isNullOrBlank()) continue
                val mime = if (mimeIdx >= 0) cursor.getString(mimeIdx) else null
                rows.add(Row(id, name, mime))
            }
        }
        return rows
    }

    private suspend fun readDirectory(
        context: Context,
        treeUri: Uri,
        docId: String,
        name: String,
        destDir: File,
        depth: Int,
    ): Tree {
        val files = mutableListOf<IncomingUpload>()
        val folders = mutableListOf<Tree>()
        if (depth >= MAX_DEPTH) return Tree(name, emptyList(), emptyList())
        for (row in children(context, treeUri, docId)) {
            if (row.mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                folders.add(
                    readDirectory(
                        context,
                        treeUri,
                        row.docId,
                        row.name.replace('/', '_').take(180),
                        destDir,
                        depth + 1,
                    ),
                )
            } else {
                val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, row.docId)
                val incoming = FileIntake.intake(context, docUri, destDir) ?: continue
                files.add(incoming.copy(name = row.name.replace('/', '_').take(180)))
            }
        }
        return Tree(name.replace('/', '_').take(180), files, folders)
    }
}
