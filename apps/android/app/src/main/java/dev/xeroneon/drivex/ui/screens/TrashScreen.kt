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
import dev.xeroneon.drivex.domain.TrashRules
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.ConfirmDialog
import dev.xeroneon.drivex.ui.components.DriveFilter
import dev.xeroneon.drivex.ui.components.DriveFilterRow
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.FileBadge
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.theme.LocalDx
import kotlinx.coroutines.launch

@Composable
fun TrashScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<NodeSummary>?>(null) }
    var retentionDays by remember { mutableStateOf(30) }
    var error by remember { mutableStateOf<String?>(null) }
    var fromCache by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    var busyId by remember { mutableStateOf<String?>(null) }
    var deleteTarget by remember { mutableStateOf<NodeSummary?>(null) }
    var confirmEmpty by remember { mutableStateOf(false) }

    fun load() {
        if (loading) return
        loading = true
        error = null
        scope.launch {
            when (val res = controller.loadTrash()) {
                is ApiResult.Ok -> {
                    items = res.value.items
                    retentionDays = res.value.retentionDays
                    fromCache = res.value.fromCache
                }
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
            onMenu = { controller.openDrawer() },
            actions = {
                IconButton(onClick = { load() }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh trash", tint = colors.textMuted)
                }
                if (!items.isNullOrEmpty()) {
                    TextButton(onClick = { confirmEmpty = true }) {
                        Text("Empty trash", color = colors.danger, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            },
        )
        DriveFilterRow(controller, DriveFilter.TRASH)
        if (fromCache) {
            Row(modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp)) {
                StatusPill("Offline — showing saved trash", colors.warning)
            }
        }
        Column(Modifier.fillMaxSize().navigationBarsPadding()) {
            when {
                loading && items == null -> LoadingBox("Loading trash…")
                error != null && items == null -> MessageState(
                    title = "Couldn't load the trash",
                    body = error!!,
                    action = { PillButton(label = "Try again", onClick = { load() }) },
                )
                items?.isEmpty() == true && fromCache -> MessageState(
                    title = "No saved trash yet",
                    body = "You're offline and Trash hasn't been cached on this device yet. Open Trash once while online and its items will be available offline.",
                    action = { PillButton(label = "Try again", onClick = { load() }) },
                )
                items?.isEmpty() == true -> MessageState(
                    title = "Trash is empty",
                    body = "Items you move to trash show up here and can be restored to My Drive. Deleted items are purged after $retentionDays days.",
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
                    Text(
                        "Items stay in Trash for $retentionDays days before being deleted automatically.",
                        color = colors.textSubtle,
                        fontSize = 11.5.sp,
                        modifier = Modifier.padding(horizontal = 18.dp, vertical = 4.dp),
                    )
                    LazyColumn(
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        items(items.orEmpty(), key = { it.id }) { node ->
                            val visual = remember(node) { FileVisuals.of(node.kind, node.mime, node.name) }
                            val shape = RoundedCornerShape(14.dp)
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(shape)
                                    .background(colors.card)
                                    .border(1.dp, colors.border, shape)
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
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
                                                append(" · ")
                                                append(
                                                    TrashRules.countdownLabel(
                                                        node.trashedAt,
                                                        retentionDays,
                                                        System.currentTimeMillis(),
                                                    ),
                                                )
                                            },
                                            color = colors.textSubtle,
                                            fontSize = 11.5.sp,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                                    horizontalArrangement = Arrangement.End,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    TextButton(
                                        onClick = {
                                            if (busyId != null) return@TextButton
                                            busyId = node.id
                                            scope.launch {
                                                when (val res = controller.restoreNode(node)) {
                                                    is ApiResult.Ok -> {
                                                        controller.showNotice(if (controller.offline) "Restore queued for “${node.name}” — will sync when online" else "Restored “${node.name}”")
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
                                    TextButton(
                                        onClick = { deleteTarget = node },
                                        enabled = busyId != node.id,
                                    ) {
                                        Text(
                                            "Delete forever",
                                            color = colors.danger,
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

    deleteTarget?.let { node ->
        ConfirmDialog(
            title = "Delete forever?",
            body = "“${node.name}” will be permanently deleted. This cannot be undone.",
            confirmLabel = "Delete forever",
            onDismiss = { deleteTarget = null },
            onConfirm = {
                val res = controller.deleteForever(node)
                if (res is ApiResult.Ok) {
                    controller.showNotice("Deleted “${node.name}” forever")
                    load()
                }
                res
            },
        )
    }

    if (confirmEmpty) {
        ConfirmDialog(
            title = "Empty trash?",
            body = "All ${items?.size ?: 0} items in Trash will be permanently deleted. This cannot be undone.",
            confirmLabel = "Empty trash",
            onDismiss = { confirmEmpty = false },
            onConfirm = {
                when (val res = controller.emptyTrash()) {
                    is ApiResult.Ok -> {
                        controller.showNotice("Deleted ${res.value} ${if (res.value == 1) "item" else "items"} forever")
                        load()
                        ApiResult.Ok(Unit)
                    }
                    is ApiResult.Err -> res
                }
            },
        )
    }
}
