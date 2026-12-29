package dev.xeroneon.drivex.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import dev.xeroneon.drivex.data.NotificationItem
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

/** In-app notification centre (M5): shares, comments, replies and new versions. */
@Composable
fun NotificationsScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var items by remember { mutableStateOf<List<NotificationItem>?>(null) }
    var unread by remember { mutableStateOf(0) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    fun load() {
        if (loading) return
        loading = true
        error = null
        scope.launch {
            when (val res = controller.loadNotifications()) {
                is ApiResult.Ok -> {
                    items = res.value.items
                    unread = res.value.unreadCount
                }
                is ApiResult.Err -> error = res.message
            }
            loading = false
        }
    }

    LaunchedEffect(Unit) { load() }

    fun openItem(item: NotificationItem) {
        if (busy) return
        busy = true
        scope.launch {
            if (item.readAt == null) {
                controller.markNotificationRead(item.id)
                items = items.orEmpty().map { if (it.id == item.id) it.copy(readAt = item.createdAt) else it }
                unread = (unread - 1).coerceAtLeast(0)
            }
            val nodeId = item.nodeId
            if (nodeId != null) {
                when (val res = controller.resolveNotificationNode(nodeId)) {
                    is ApiResult.Ok -> {
                        val node = res.value
                        if (node.kind == "folder") controller.openFolder(node.id)
                        else controller.openPreview(node)
                    }
                    is ApiResult.Err -> controller.showNotice(res.message)
                }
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
        DxTopBar(
            title = "Notifications",
            onMenu = { controller.openDrawer() },
            actions = {
                if (unread > 0) {
                    PillButton(
                        label = if (busy) "…" else "Mark all read",
                        enabled = !busy,
                        onClick = {
                            if (busy) return@PillButton
                            busy = true
                            scope.launch {
                                when (val res = controller.markAllNotificationsRead()) {
                                    is ApiResult.Ok -> {
                                        items = items.orEmpty().map { it.copy(readAt = it.readAt ?: it.createdAt) }
                                        unread = 0
                                    }
                                    is ApiResult.Err -> controller.showNotice(res.message)
                                }
                                busy = false
                            }
                        },
                    )
                }
                IconButton(onClick = { load() }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = colors.textMuted)
                }
            },
        )
        when {
            loading && items == null -> LoadingBox("Loading notifications…")
            error != null && items == null -> MessageState(
                title = "Couldn't load notifications",
                body = error!!,
                action = { PillButton(label = "Try again", onClick = { load() }) },
            )
            items.orEmpty().isEmpty() -> MessageState(
                title = "You're all caught up",
                body = "Shares, comments and new versions will show up here.",
            )
            else -> LazyColumn(
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxSize().navigationBarsPadding(),
            ) {
                items(items.orEmpty(), key = { it.id }) { item ->
                    val isUnread = item.readAt == null
                    val shape = RoundedCornerShape(0.dp)
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(shape)
                            .background(if (isUnread) colors.accentSoft else colors.card)
                            .border(1.dp, colors.border, shape)
                            .clickable(enabled = !busy) { openItem(item) }
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                item.kind.uppercase(),
                                color = colors.accentStrong,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                            )
                            if (isUnread) {
                                Text(
                                    " · NEW",
                                    color = colors.warning,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                        Text(
                            item.title,
                            color = colors.text,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(item.body, color = colors.textMuted, fontSize = 12.5.sp)
                        Text(
                            buildString {
                                if (item.actor != null) append("${item.actor.displayName} · ")
                                append(Format.dateTime(item.createdAt))
                            },
                            color = colors.textSubtle,
                            fontSize = 11.sp,
                        )
                    }
                }
            }
        }
    }
}
