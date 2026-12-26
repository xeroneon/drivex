package dev.xeroneon.drivex.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.SharedWithMeItem
import dev.xeroneon.drivex.domain.FileCategory
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.ui.DriveXController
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

private fun roleLabel(role: String): String = when (role) {
    "viewer" -> "Viewer"
    "commenter" -> "Commenter"
    "editor" -> "Editor"
    else -> role
}

/** "Shared with me" — direct shares from other accounts, grouped by owner. */
@Composable
fun SharedScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    val session = controller.session ?: return
    var items by remember { mutableStateOf<List<SharedWithMeItem>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var fromCache by remember { mutableStateOf(false) }

    fun load() {
        if (loading) return
        loading = true
        error = null
        scope.launch {
            when (val res = controller.loadSharedWithMe()) {
                is ApiResult.Ok -> {
                    items = res.value.items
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
            title = "Shared with me",
            onMenu = { controller.openDrawer() },
            actions = {
                IconButton(onClick = { load() }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = colors.textMuted)
                }
            },
        )
        DriveFilterRow(controller, DriveFilter.SHARED)
        if (fromCache) {
            Row(modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp)) {
                StatusPill("Offline — showing saved shared items", colors.warning)
            }
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            when {
                loading && items == null -> LoadingBox("Loading shared items…", Modifier.align(Alignment.Center))
                error != null && items == null -> MessageState(
                    title = "Couldn't load shared items",
                    body = error!!,
                    modifier = Modifier.align(Alignment.Center),
                    action = { PillButton(label = "Try again", onClick = { load() }) },
                )
                items?.isEmpty() == true && fromCache -> MessageState(
                    title = "No saved shared items yet",
                    body = "You're offline and Shared with me hasn't been cached on this device yet. Open it once while online and its items will be available offline.",
                    modifier = Modifier.align(Alignment.Center),
                    action = { PillButton(label = "Try again", onClick = { load() }) },
                )
                items?.isEmpty() == true -> MessageState(
                    title = "Nothing shared with you yet",
                    body = "When someone shares a file or folder with you, it shows up here grouped by who shared it.",
                    modifier = Modifier.align(Alignment.Center),
                )
                else -> {
                    val list = items.orEmpty()
                    LazyColumn(
                        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 6.dp, bottom = 96.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxSize().navigationBarsPadding(),
                    ) {
                        if (error != null) {
                            item { Text(error!!, color = colors.danger, fontSize = 12.5.sp) }
                        }
                        var lastOwner = ""
                        items(list, key = { it.id }) { item ->
                            if (lastOwner.isNotEmpty() && lastOwner != item.owner.email) {
                                Spacer(Modifier.height(6.dp))
                            }
                            lastOwner = item.owner.email
                            SharedRow(
                                item = item,
                                imageUrl = controller.apiRef.contentUrl(session.origin, item.id),
                                onOpen = {
                                    val node = item.toNode()
                                    if (node.kind == "folder") controller.openFolder(node.id)
                                    else controller.openPreview(node)
                                },
                                onDetails = { controller.openDetails(item.toNode()) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SharedRow(
    item: SharedWithMeItem,
    imageUrl: String,
    onOpen: () -> Unit,
    onDetails: () -> Unit,
) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val visual = remember(item.kind, item.mime, item.name) { FileVisuals.of(item.kind, item.mime, item.name) }
    val shape = RoundedCornerShape(14.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.card)
            .border(1.dp, colors.border, shape),
    ) {
        Text(
            text = "${item.owner.displayName} · ${item.owner.email}",
            color = colors.textSubtle,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(start = 12.dp, top = 8.dp),
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onOpen)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier.size(42.dp).clip(RoundedCornerShape(11.dp)),
                contentAlignment = Alignment.Center,
            ) {
                if (visual.thumbnail && visual.category != FileCategory.FOLDER) {
                    AsyncImage(
                        model = ImageRequest.Builder(context).data(imageUrl).crossfade(true).build(),
                        contentDescription = null,
                        contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                        modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(11.dp)),
                    )
                } else {
                    FileBadge(visual = visual, size = 40.dp)
                }
            }
            Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                Text(
                    item.name,
                    color = colors.text,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    buildString {
                        append(visual.label)
                        if (item.kind == "file") append(" · ${Format.bytes(item.sizeBytes ?: 0)}")
                        append(" · ${Format.date(item.modifiedAt)}")
                    },
                    color = colors.textSubtle,
                    fontSize = 11.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text(
                roleLabel(item.role),
                color = colors.accentStrong,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(colors.accentSoft)
                    .padding(horizontal = 8.dp, vertical = 3.dp),
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 0.dp),
            horizontalArrangement = Arrangement.End,
        ) {
            Text(
                "Details",
                color = colors.textMuted,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable(onClick = onDetails)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
            )
        }
    }
}
