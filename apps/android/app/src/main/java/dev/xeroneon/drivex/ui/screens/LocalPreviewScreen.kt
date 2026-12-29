package dev.xeroneon.drivex.ui.screens

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaPlayer
import android.widget.MediaController
import android.widget.VideoView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.domain.FileVisual
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.LocalBrowse
import dev.xeroneon.drivex.domain.PreviewKind
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.LocalAccess
import dev.xeroneon.drivex.ui.TEXT_PREVIEW_LIMIT
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.FileBadge
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

private fun decodeSampledFile(path: String, maxDim: Int = 2048): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
    var sample = 1
    while (bounds.outWidth / sample > maxDim || bounds.outHeight / sample > maxDim) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    return BitmapFactory.decodeFile(path, options)
}

private fun readPreviewText(file: File): String {
    val limit = minOf(file.length(), TEXT_PREVIEW_LIMIT.toLong()).coerceAtLeast(0L).toInt()
    if (limit == 0) return ""
    return file.inputStream().use { input ->
        val buffer = ByteArray(limit)
        var read = 0
        while (read < limit) {
            val count = input.read(buffer, read, limit - read)
            if (count <= 0) break
            read += count
        }
        String(buffer, 0, read, Charsets.UTF_8)
    }
}

/** In-app preview for a file in the Local files explorer (image, text, audio, video, external). */
@Composable
fun LocalPreviewScreen(controller: DriveXController, path: String, onBack: () -> Unit) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val file = remember(path) { File(path) }
    val entry = remember(path) { LocalBrowse.entryOf(file) }
    val mime = remember(path, entry.name) { LocalAccess.mimeType(entry.name) }
    val visual = remember(entry.name, mime) { FileVisuals.of("file", mime, entry.name) }
    val previewKind = remember(entry.name, mime) { FileVisuals.previewKind(mime, entry.name) }

    var missing by remember(path) { mutableStateOf(!file.exists()) }
    var image by remember(path) { mutableStateOf<Bitmap?>(null) }
    var text by remember(path) { mutableStateOf<String?>(null) }
    var loading by remember(path) {
        mutableStateOf(previewKind == PreviewKind.IMAGE || previewKind == PreviewKind.TEXT)
    }
    var error by remember(path) { mutableStateOf<String?>(null) }
    var busy by remember(path) { mutableStateOf(false) }

    LaunchedEffect(path) {
        if (!file.exists()) {
            missing = true
            loading = false
            return@LaunchedEffect
        }
        loading = true
        error = null
        when (previewKind) {
            PreviewKind.IMAGE -> {
                val decoded = withContext(Dispatchers.IO) { decodeSampledFile(path) }
                if (decoded != null) image = decoded else error = "Could not decode this image."
            }
            PreviewKind.TEXT -> {
                val result = withContext(Dispatchers.IO) {
                    runCatching { readPreviewText(file) }
                }
                result.fold(
                    onSuccess = { text = it },
                    onFailure = { error = it.message ?: "Could not read this file." },
                )
            }
            PreviewKind.AUDIO, PreviewKind.VIDEO, PreviewKind.EXTERNAL -> Unit
        }
        loading = false
    }

    fun openExternal(share: Boolean) {
        if (busy || missing) return
        val ok = if (share) controller.shareFile(context, file, mime)
        else controller.openWith(context, file, mime)
        if (!ok) {
            controller.showNotice(
                if (share) "No app available to share this file."
                else "No app can open this file type.",
            )
        }
    }

    fun upload() {
        if (busy || missing) return
        busy = true
        scope.launch {
            when (val res = controller.uploadLocalFile(file)) {
                is ApiResult.Ok -> Unit // controller shows the upload notice
                is ApiResult.Err -> controller.showNotice(res.message)
            }
            busy = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        DxTopBar(title = entry.name, onBack = onBack)
        Text(
            "${visual.label} · ${Format.bytes(entry.sizeBytes)} · ${Format.dateMillis(entry.modifiedAt)}",
            color = colors.textSubtle,
            fontSize = 12.sp,
            modifier = Modifier.padding(horizontal = 18.dp),
        )

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            contentAlignment = Alignment.Center,
        ) {
            if (missing) {
                MessageState(
                    title = "File not found",
                    body = "It may have been moved or deleted from this device.",
                    action = { PillButton(label = "Back to files", onClick = onBack) },
                )
            } else {
                when (previewKind) {
                    PreviewKind.IMAGE -> when {
                        loading -> LoadingBox("Loading image…")
                        error != null -> MessageState("Couldn't open image", error!!)
                        image != null -> Image(
                            bitmap = image!!.asImageBitmap(),
                            contentDescription = entry.name,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(0.dp)),
                        )
                    }
                    PreviewKind.TEXT -> when {
                        loading -> LoadingBox("Loading preview…")
                        error != null -> MessageState("Couldn't load preview", error!!)
                        text != null -> Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(RoundedCornerShape(0.dp))
                                .background(colors.card)
                                .border(1.dp, colors.border, RoundedCornerShape(0.dp))
                                .verticalScroll(rememberScrollState())
                                .padding(14.dp),
                        ) {
                            Text(
                                text = text!!,
                                color = colors.text,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 12.5.sp,
                                lineHeight = 18.sp,
                            )
                            if (entry.sizeBytes > TEXT_PREVIEW_LIMIT) {
                                Text(
                                    "Showing the first 256 KB — open with another app for the rest.",
                                    color = colors.textSubtle,
                                    fontSize = 11.5.sp,
                                    modifier = Modifier.padding(top = 10.dp),
                                )
                            }
                        }
                    }
                    PreviewKind.AUDIO -> LocalAudioPreview(path, entry.name, visual, missing)
                    PreviewKind.VIDEO -> LocalVideoPreview(path)
                    PreviewKind.EXTERNAL -> Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        FileBadge(visual = visual, size = 78.dp)
                        Text(
                            "Preview isn't available in the app for this file type.",
                            color = colors.textMuted,
                            fontSize = 13.sp,
                            textAlign = TextAlign.Center,
                        )
                        PillButton(
                            label = "Open with a device app",
                            onClick = { openExternal(false) },
                            primary = true,
                            enabled = !busy,
                        )
                        Text(
                            "The file stays on your device; another app will open it.",
                            color = colors.textSubtle,
                            fontSize = 11.5.sp,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(horizontal = 24.dp),
                        )
                    }
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            PillButton(
                label = if (busy) "Working…" else "Upload",
                onClick = { upload() },
                enabled = !busy && !missing,
                primary = true,
                modifier = Modifier.weight(1f),
            )
            PillButton(
                label = "Open with",
                onClick = { openExternal(false) },
                enabled = !busy && !missing,
                modifier = Modifier.weight(1f),
            )
            PillButton(
                label = "Share",
                onClick = { openExternal(true) },
                enabled = !busy && !missing,
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
private fun LocalAudioPreview(path: String, name: String, visual: FileVisual, missing: Boolean) {
    val colors = LocalDx.current
    var playing by remember(path) { mutableStateOf(false) }
    var prepared by remember(path) { mutableStateOf(false) }
    var error by remember(path) { mutableStateOf<String?>(null) }
    val player = remember(path) { MediaPlayer() }
    DisposableEffect(path, missing) {
        if (!missing) {
            try {
                player.setDataSource(path)
                player.setOnPreparedListener { prepared = true }
                player.setOnCompletionListener { playing = false }
                player.setOnErrorListener { _, _, _ ->
                    error = "Playback failed."
                    true
                }
                player.prepareAsync()
            } catch (e: Exception) {
                error = e.message ?: "Playback failed."
            }
        }
        onDispose { runCatching { player.release() } }
    }
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        FileBadge(visual = visual, size = 88.dp)
        Text(name, color = colors.text, fontSize = 14.sp, textAlign = TextAlign.Center)
        when {
            error != null -> Text(error!!, color = colors.danger, fontSize = 13.sp)
            !prepared -> Text("Buffering…", color = colors.textMuted, fontSize = 13.sp)
            else -> PillButton(
                label = if (playing) "Pause" else "Play audio",
                onClick = {
                    if (playing) {
                        player.pause()
                        playing = false
                    } else {
                        player.start()
                        playing = true
                    }
                },
                primary = true,
            )
        }
    }
}

@Composable
private fun LocalVideoPreview(path: String) {
    val colors = LocalDx.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(260.dp)
            .clip(RoundedCornerShape(0.dp))
            .background(colors.surface),
    ) {
        AndroidView(
            factory = { ctx ->
                VideoView(ctx).apply {
                    val controllerMedia = MediaController(ctx)
                    controllerMedia.setAnchorView(this)
                    setMediaController(controllerMedia)
                    setVideoPath(path)
                    setOnPreparedListener { mp ->
                        mp.isLooping = false
                        start()
                    }
                    setOnErrorListener { _, _, _ -> true }
                }
            },
            update = {},
            modifier = Modifier.fillMaxSize(),
        )
    }
}
