package dev.xeroneon.drivex.ui.screens

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaPlayer
import android.net.Uri
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import dev.xeroneon.drivex.data.NodeSummary
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.PreviewKind
import dev.xeroneon.drivex.ui.DriveXController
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
import android.content.Intent

private fun decodeSampledBitmap(bytes: ByteArray, maxDim: Int = 2048): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    var sample = 1
    while (bounds.outWidth / sample > maxDim || bounds.outHeight / sample > maxDim) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
}

@Composable
fun PreviewScreen(controller: DriveXController, node: NodeSummary) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val session = controller.session ?: return
    val visual = remember(node) { FileVisuals.of(node.kind, node.mime, node.name) }
    val previewKind = remember(node) { FileVisuals.previewKind(node.mime, node.name) }

    var image by remember(node) { mutableStateOf<Bitmap?>(null) }
    var text by remember(node) { mutableStateOf<String?>(null) }
    var loading by remember(node) {
        mutableStateOf(previewKind == PreviewKind.IMAGE || previewKind == PreviewKind.TEXT)
    }
    var error by remember(node) { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var pendingSave by remember { mutableStateOf<NodeSummary?>(null) }

    LaunchedEffect(node.id) {
        when (previewKind) {
            PreviewKind.IMAGE -> when (val res = controller.fetchImage(node)) {
                is ApiResult.Ok -> {
                    val decoded = withContext(Dispatchers.Default) { decodeSampledBitmap(res.value) }
                    if (decoded != null) image = decoded else error = "Could not decode this image."
                }
                is ApiResult.Err -> error = res.message
            }
            PreviewKind.TEXT -> when (val res = controller.fetchPreviewText(node)) {
                is ApiResult.Ok -> text = res.value
                is ApiResult.Err -> error = res.message
            }
            else -> Unit
        }
        loading = false
    }

    val saveLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uri = result.data?.data
        val target = pendingSave
        pendingSave = null
        if (uri != null && target != null) {
            scope.launch {
                busy = true
                when (val res = controller.saveNodeToUri(target, uri)) {
                    is ApiResult.Ok -> controller.showNotice("Saved ${target.name}")
                    is ApiResult.Err -> controller.showNotice(res.message)
                }
                busy = false
            }
        }
    }

    fun startSave() {
        pendingSave = node
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(node.mime ?: "application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, node.name)
        runCatching { saveLauncher.launch(intent) }.onFailure {
            pendingSave = null
            controller.showNotice("No file manager available to save this file.")
        }
    }

    fun shareOrOpen(share: Boolean) {
        if (busy) return
        scope.launch {
            busy = true
            when (val res = controller.downloadToCache(node)) {
                is ApiResult.Ok -> {
                    val ok = if (share) controller.shareFile(context, res.value, node.mime)
                    else controller.openWith(context, res.value, node.mime)
                    if (!ok) {
                        controller.showNotice(
                            if (share) "No app available to share this file."
                            else "No app can open this file type.",
                        )
                    }
                }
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
        DxTopBar(title = node.name, onBack = { controller.back() }) {
            IconButton(onClick = { shareOrOpen(true) }, enabled = !busy) {
                Icon(Icons.Default.Share, contentDescription = "Share", tint = colors.textMuted)
            }
        }
        Row(
            modifier = Modifier.padding(horizontal = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "${visual.label} · ${Format.bytes(node.sizeBytes ?: 0)} · ${Format.date(node.modifiedAt)}",
                color = colors.textSubtle,
                fontSize = 12.sp,
            )
        }

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 10.dp),
            contentAlignment = Alignment.Center,
        ) {
            when (previewKind) {
                PreviewKind.IMAGE -> when {
                    loading -> LoadingBox("Loading image…")
                    error != null -> MessageState("Couldn't open image", error!!)
                    image != null -> Image(
                        bitmap = image!!.asImageBitmap(),
                        contentDescription = node.name,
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
                        if ((node.sizeBytes ?: 0) > TEXT_PREVIEW_LIMIT) {
                            Text(
                                "Showing the first 256 KB — use Save to get the whole file.",
                                color = colors.textSubtle,
                                fontSize = 11.5.sp,
                                modifier = Modifier.padding(top = 10.dp),
                            )
                        }
                    }
                }
                PreviewKind.AUDIO -> AudioPreview(controller, node)
                PreviewKind.VIDEO -> VideoPreview(controller, node)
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
                        onClick = { shareOrOpen(false) },
                        primary = true,
                        enabled = !busy,
                    )
                    Text(
                        "The file is downloaded to a temporary folder and handed to the app you pick.",
                        color = colors.textSubtle,
                        fontSize = 11.5.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 24.dp),
                    )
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
            PillButton(label = if (busy) "Working…" else "Save", onClick = { startSave() }, enabled = !busy, modifier = Modifier.weight(1f))
            PillButton(label = "Open with", onClick = { shareOrOpen(false) }, enabled = !busy, modifier = Modifier.weight(1f))
            PillButton(label = "Share", onClick = { shareOrOpen(true) }, enabled = !busy, primary = true, modifier = Modifier.weight(1f))
        }
    }
}

@Composable
private fun AudioPreview(controller: DriveXController, node: NodeSummary) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val session = controller.session ?: return
    var playing by remember { mutableStateOf(false) }
    var prepared by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val player = remember { MediaPlayer() }
    DisposableEffect(node.id) {
        try {
            val url = controller.apiRef.contentUrl(session.origin, node.id, "inline")
            player.setDataSource(context, Uri.parse(url), mapOf("Authorization" to "Bearer ${session.token}"))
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
        onDispose { runCatching { player.release() } }
    }
    val visual = remember(node) { FileVisuals.of(node.kind, node.mime, node.name) }
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        FileBadge(visual = visual, size = 88.dp)
        Text(node.name, color = colors.text, fontSize = 14.sp, textAlign = TextAlign.Center)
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
private fun VideoPreview(controller: DriveXController, node: NodeSummary) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val session = controller.session ?: return
    val url = remember(node.id) { controller.apiRef.contentUrl(session.origin, node.id, "inline") }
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
                    setVideoURI(Uri.parse(url), mapOf("Authorization" to "Bearer ${session.token}"))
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
