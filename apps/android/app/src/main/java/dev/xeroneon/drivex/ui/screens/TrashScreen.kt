package dev.xeroneon.drivex.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.NodeSummary
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.FileBadge
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.theme.LocalDx
import kotlinx.coroutines.launch

@Composable
fun TrashScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<NodeSummary>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var busyId by remember { mutableStateOf<String?>(null) }

    fun load() {
        if (loading) return
        loading = true
        error = null
        scope.launch {
            when (val res = controller.loadTrash()) {
                is ApiResult.Ok -> items = res.value
                is ApiResult.Err -> error = res.message
            }
            loading = false
        }
    }

    LaunchedEffect(Unit) { load() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding(),
    ) {
        DxTopBar(
            title = "Trash",
            onBack = { controller.back() },
            actions = {
                IconButton(onClick = { load() }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh trash", tint = colors.textMuted)
                }
            },
        )
        Column(Modifier.fillMaxSize().navigationBarsPadding()) {
            when {
                loading && items == null -> LoadingBox("Loading trash…")
                error != null && items == null -> MessageState(
                    title = "Couldn't load the trash",
                    body = error!!,
                    action = { PillButton(label = "Try again", onClick = { load() }) },
                )
                items?.isEmpty() == true -> MessageState(
                    title = "Trash is empty",
                    body = "Items you move to trash show up here and can be restored to My Drive.",
                )
                else -> {
                    if (error != null) {
                        Text(
                            error!!,
                            color = colors.danger,
                            fontSize = 12.5.sp,
                            modifier = Modifier.padding(horizontal = 18.dp, vertical = 6.dp),
                        )
                    }
                    LazyColumn(
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        items(items.orEmpty(), key = { it.id }) { node ->
                            val visual = remember(node) { FileVisuals.of(node.kind, node.mime, node.name) }
                            val shape = RoundedCornerShape(14.dp)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(shape)
                                    .background(colors.card)
                                    .border(1.dp, colors.border, shape)
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                FileBadge(visual = visual, size = 42.dp)
                                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                                    Text(
                                        node.name,
                                        color = colors.text,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        buildString {
                                            append(visual.label)
                                            if (node.kind == "file") append(" · ${Format.bytes(node.sizeBytes ?: 0)}")
                                            append(" · Trashed ${Format.date(node.trashedAt ?: node.modifiedAt)}")
                                        },
                                        color = colors.textSubtle,
                                        fontSize = 11.5.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                TextButton(
                                    onClick = {
                                        if (busyId != null) return@TextButton
                                        busyId = node.id
                                        scope.launch {
                                            when (val res = controller.restoreNode(node)) {
                                                is ApiResult.Ok -> {
                                                    controller.showNotice("Restored “${node.name}”")
                                                    load()
                                                }
                                                is ApiResult.Err -> error = res.message
                                            }
                                            busyId = null
                                        }
                                    },
                                    enabled = busyId != node.id,
                                ) {
                                    Text(
                                        if (busyId == node.id) "Restoring…" else "Restore",
                                        color = colors.accentStrong,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
