package dev.xeroneon.drivex.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.CommentThread
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

/** Comments (M5): threads, replies, resolve/reopen, delete — role-aware. */
@Composable
fun CommentsScreen(controller: DriveXController, nodeId: String, nodeName: String) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    val session = controller.session ?: return
    var threads by remember { mutableStateOf<List<CommentThread>?>(null) }
    var role by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var newBody by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf<String?>(null) }
    val replyDrafts = remember { mutableStateMapOf<String, String>() }

    val canComment = role == "commenter" || role == "editor" || role == "organizer" || role == "owner"
    val canEdit = role == "editor" || role == "organizer" || role == "owner"

    fun load() {
        if (loading) return
        loading = true
        error = null
        scope.launch {
            when (val res = controller.loadComments(nodeId)) {
                is ApiResult.Ok -> threads = res.value
                is ApiResult.Err -> error = res.message
            }
            if (role == null) {
                val detail = controller.loadNodeDetail(nodeId)
                if (detail is ApiResult.Ok) role = detail.value.role
            }
            loading = false
        }
    }

    LaunchedEffect(nodeId) { load() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        DxTopBar(
            title = "Comments",
            onBack = { controller.back() },
            actions = {
                IconButton(onClick = { load() }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = colors.textMuted)
                }
            },
        )
        Text(
            nodeName,
            color = colors.textSubtle,
            fontSize = 12.5.sp,
            maxLines = 1,
            modifier = Modifier.padding(horizontal = 18.dp, vertical = 2.dp),
        )
        when {
            loading && threads == null -> LoadingBox("Loading comments…")
            error != null && threads == null -> MessageState(
                title = "Couldn't load comments",
                body = error!!,
                action = { PillButton(label = "Try again", onClick = { load() }) },
            )
            else -> LazyColumn(
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxSize().navigationBarsPadding(),
            ) {
                item {
                    CommentComposer(
                        enabled = canComment,
                        role = role,
                        value = newBody,
                        onValueChange = { newBody = it },
                        busy = busy == "new",
                        onSend = {
                            val text = newBody.trim()
                            if (text.isEmpty() || busy != null) return@CommentComposer
                            busy = "new"
                            scope.launch {
                                when (val res = controller.createComment(nodeId, text)) {
                                    is ApiResult.Ok -> {
                                        newBody = ""
                                        threads = (threads.orEmpty() + res.value).sortedBy { it.createdAt }
                                    }
                                    is ApiResult.Err -> controller.showNotice(res.message)
                                }
                                busy = null
                            }
                        },
                    )
                }
                if (threads.orEmpty().isEmpty() && !loading) {
                    item {
                        Text(
                            "No comments yet.",
                            color = colors.textSubtle,
                            fontSize = 12.5.sp,
                            modifier = Modifier.padding(horizontal = 4.dp, vertical = 8.dp),
                        )
                    }
                }
                items(threads.orEmpty(), key = { it.id }) { thread ->
                    val resolved = thread.resolvedAt != null
                    val shape = RoundedCornerShape(0.dp)
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(shape)
                            .background(colors.card)
                            .border(1.dp, colors.border, shape)
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    thread.createdBy.displayName,
                                    color = colors.text,
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    Format.dateTime(thread.createdAt),
                                    color = colors.textSubtle,
                                    fontSize = 11.sp,
                                )
                            }
                            if (resolved) {
                                Text(
                                    "Resolved",
                                    color = colors.accentStrong,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(colors.accentSoft)
                                        .padding(horizontal = 8.dp, vertical = 3.dp),
                                )
                            }
                        }
                        SelectionContainer {
                            Text(thread.body, color = colors.text, fontSize = 13.sp, lineHeight = 19.sp)
                        }
                        thread.replies.forEach { reply ->
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(start = 10.dp)
                                    .border(1.dp, colors.border, RoundedCornerShape(0.dp))
                                    .padding(8.dp),
                            ) {
                                Text(
                                    reply.author.displayName,
                                    color = colors.text,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    Format.dateTime(reply.createdAt),
                                    color = colors.textSubtle,
                                    fontSize = 10.5.sp,
                                )
                                Spacer(Modifier.height(2.dp))
                                SelectionContainer {
                                    Text(reply.body, color = colors.text, fontSize = 12.5.sp, lineHeight = 18.sp)
                                }
                            }
                        }
                        if (canComment) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                TextButton(
                                    enabled = busy == null,
                                    onClick = {
                                        busy = "resolve:${thread.id}"
                                        scope.launch {
                                            when (val res = controller.resolveComment(thread.id, !resolved)) {
                                                is ApiResult.Ok -> threads = threads.orEmpty().map {
                                                    if (it.id == thread.id) res.value else it
                                                }
                                                is ApiResult.Err -> controller.showNotice(res.message)
                                            }
                                            busy = null
                                        }
                                    },
                                ) {
                                    Text(
                                        if (resolved) "Reopen" else "Resolve",
                                        color = colors.accentStrong,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                                Spacer(Modifier.weight(1f))
                                if (canEdit || thread.createdBy.id == session.me.user.id) {
                                    TextButton(
                                        enabled = busy == null,
                                        onClick = {
                                            busy = "delete:${thread.id}"
                                            scope.launch {
                                                when (val res = controller.deleteComment(thread.id)) {
                                                    is ApiResult.Ok -> {
                                                        threads = threads.orEmpty().filterNot { it.id == thread.id }
                                                        controller.showNotice("Comment thread deleted")
                                                    }
                                                    is ApiResult.Err -> controller.showNotice(res.message)
                                                }
                                                busy = null
                                            }
                                        },
                                    ) {
                                        Text("Delete", color = colors.danger, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                DxTextField(
                                    value = replyDrafts[thread.id].orEmpty(),
                                    onValueChange = { replyDrafts[thread.id] = it },
                                    label = "Reply…",
                                    modifier = Modifier.weight(1f),
                                    enabled = busy == null,
                                    keyboardType = KeyboardType.Text,
                                )
                                Spacer(Modifier.width(8.dp))
                                PillButton(
                                    label = if (busy == "reply:${thread.id}") "…" else "Reply",
                                    enabled = busy == null && replyDrafts[thread.id].orEmpty().isNotBlank(),
                                    onClick = {
                                        val text = replyDrafts[thread.id].orEmpty().trim()
                                        if (text.isEmpty() || busy != null) return@PillButton
                                        busy = "reply:${thread.id}"
                                        scope.launch {
                                            when (val res = controller.replyComment(thread.id, text)) {
                                                is ApiResult.Ok -> {
                                                    replyDrafts[thread.id] = ""
                                                    threads = threads.orEmpty().map {
                                                        if (it.id == thread.id) it.copy(replies = it.replies + res.value) else it
                                                    }
                                                }
                                                is ApiResult.Err -> controller.showNotice(res.message)
                                            }
                                            busy = null
                                        }
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CommentComposer(
    enabled: Boolean,
    role: String?,
    value: String,
    onValueChange: (String) -> Unit,
    busy: Boolean,
    onSend: () -> Unit,
) {
    val colors = LocalDx.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (enabled) {
            DxTextField(
                value = value,
                onValueChange = onValueChange,
                label = "Add a comment…",
                modifier = Modifier.fillMaxWidth(),
                enabled = !busy,
                singleLine = false,
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                PillButton(
                    label = if (busy) "Posting…" else "Comment",
                    primary = true,
                    enabled = !busy && value.isNotBlank(),
                    onClick = onSend,
                )
            }
        } else {
            Text(
                if (role == null) "Checking permissions…" else "Viewers can read comments but cannot post.",
                color = colors.textSubtle,
                fontSize = 12.5.sp,
            )
        }
    }
}
