package dev.xeroneon.drivex.ui

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.Settings
import android.webkit.MimeTypeMap
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.LocalBrowse
import dev.xeroneon.drivex.domain.LocalRoot
import java.io.File

/** Device-storage permission probing and root discovery for the Local files tab. */
object LocalAccess {
    @Suppress("DEPRECATION")
    fun hasAccess(context: Context): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Environment.isExternalStorageManager()
        } else {
            context.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) ==
                PackageManager.PERMISSION_GRANTED
        }

    /** Opens the "All files access" app settings page on Android 11+. */
    fun openAccessSettings(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
        val intent = Intent(
            Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
            Uri.parse("package:${context.packageName}"),
        )
        if (runCatching { context.startActivity(intent) }.isFailure) {
            runCatching { context.startActivity(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)) }
        }
    }

    /** Internal shared storage plus any mounted SD cards. */
    @Suppress("DEPRECATION")
    fun storageRoots(context: Context): List<LocalRoot> {
        val out = LinkedHashMap<String, LocalRoot>()
        val primary = runCatching { Environment.getExternalStorageDirectory()?.absolutePath }
            .getOrNull()
            ?.trimEnd('/')
            .orEmpty()
        if (primary.isNotEmpty()) {
            out[primary] = LocalRoot(primary, "Internal storage", true)
        }
        val dirs = runCatching { context.getExternalFilesDirs(null) }.getOrNull().orEmpty()
        var extraIndex = 0
        for (dir in dirs) {
            val appPath = dir?.absolutePath ?: continue
            val rootPath = appPath.substringBefore("/Android/data/").trimEnd('/')
            if (rootPath.isEmpty() || rootPath == primary || out.containsKey(rootPath)) continue
            if (!File(rootPath).isDirectory) continue
            extraIndex += 1
            val label = if (extraIndex == 1) "SD card" else "Storage card $extraIndex"
            out[rootPath] = LocalRoot(rootPath, label, false)
        }
        return out.values.toList()
    }

    /** Returns (availableBytes, totalBytes) for the storage containing [rootPath]. */
    fun storageStats(rootPath: String): Pair<Long, Long>? = runCatching {
        val stat = StatFs(rootPath)
        stat.availableBytes to stat.totalBytes
    }.getOrNull()

    fun mimeType(name: String): String? =
        LocalBrowse.mimeFor(name)
            ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(Format.extensionOf(name))
}
