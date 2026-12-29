package dev.xeroneon.drivex.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.domain.NodeSort
import dev.xeroneon.drivex.domain.SortField
import dev.xeroneon.drivex.domain.SortOrder
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.FolderGlyph
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

@Composable
fun MoveScreen(controller: DriveXController, nodeIds: List<String>, sourceFolderId: String) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var pickerFolderId by remember { mutableStateOf(sourceFolderId) }
    val children by remember(pickerFolderId) { controller.repoRef.observeChildren(pickerFolderId) }
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val folder by remember(pickerFolderId) { controller.repoRef.observeFolder(pickerFolderId) }
        .collectAsStateWithLifecycle(initialValue = null)
    val breadcrumb = remember(folder) { controller.repoRef.breadcrumbOf(folder) }
    val folders = remember(children, nodeIds) {
        NodeSort.arrange(
            children.filter { it.kind == "folder" && it.id !in nodeIds },
            SortField.NAME,
            SortOrder.ASC,
        )
    }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(pickerFolderId) {
        error = null
        when (val res = controller.refreshFolder(pickerFolderId, showError = false)) {
            is ApiResult.Ok -> Unit
            is ApiResult.Err -> {
                error = if (res.code == "network_error" && folder != null) {
                    "Offline — showing cached folders."
                } else res.message
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        DxTopBar(
            title = if (nodeIds.size == 1) "Move item" else "Move ${nodeIds.size} items",
            onBack = { controller.back() },
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val crumbs = breadcrumb.ifEmpty {
                listOf(dev.xeroneon.drivex.data.BreadcrumbItem(pickerFolderId, folder?.name ?: "My Drive"))
            }
            crumbs.forEachIndexed { index, crumb ->
                if (index > 0) {
                    Icon(
                        Icons.Default.KeyboardArrowRight,
                        contentDescription = null,
                        tint = colors.textSubtle,
                        modifier = Modifier.size(16.dp),
                    )
                }
                val isLast = index == crumbs.lastIndex
                Text(
                    text = crumb.name,
                    color = if (isLast) colors.text else colors.textMuted,
                    fontWeight = if (isLast) FontWeight.SemiBold else FontWeight.Medium,
                    fontSize = if (isLast) 15.sp else 13.sp,
                    maxLines = 1,
                    modifier = Modifier
                        .clip(RoundedCornerShape(0.dp))
                        .clickable(enabled = !isLast) { pickerFolderId = crumb.id }
                        .padding(horizontal = 6.dp, vertical = 6.dp),
                )
            }
        }
        if (error != null) {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (error!!.startsWith("Offline")) {
                    StatusPill(error!!, colors.warning)
                } else {
                    Icon(Icons.Default.Warning, contentDescription = null, tint = colors.danger, modifier = Modifier.size(15.dp))
                    Text(error!!, color = colors.danger, fontSize = 12.sp, modifier = Modifier.padding(start = 8.dp))
                }
            }
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            when {
                children.isEmpty() && folder == null && error == null -> LoadingBox("Loading folders…", Modifier.align(Alignment.Center))
                folders.isEmpty() -> MessageState(
                    title = "No subfolders here",
                    body = "You can still move items into this folder.",
                    modifier = Modifier.align(Alignment.Center),
                )
                else -> LazyColumn(
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    items(folders, key = { it.id }) { child ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(0.dp))
                                .clickable { pickerFolderId = child.id }
                                .padding(horizontal = 8.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            FolderGlyph(modifier = Modifier.size(26.dp), tint = colors.accentStrong)
                            Text(
                                child.name,
                                color = colors.text,
                                fontSize = 14.5.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f).padding(horizontal = 12.dp),
                            )
                            Icon(Icons.Default.KeyboardArrowRight, contentDescription = null, tint = colors.textSubtle)
                        }
                    }
                }
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                "Destination: ${folder?.name ?: "…"}",
                color = colors.textMuted,
                fontSize = 12.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            PillButton(
                label = if (busy) "Moving…" else "Move here",
                onClick = {
                    if (busy) return@PillButton
                    scope.launch {
                        busy = true
                        when (val res = controller.moveNodes(nodeIds, pickerFolderId)) {
                            is ApiResult.Ok -> {
                                busy = false
                                controller.popToFolder(sourceFolderId)
                                controller.showNotice(if (nodeIds.size == 1) "Moved item" else "Moved ${nodeIds.size} items")
                            }
                            is ApiResult.Err -> {
                                busy = false
                                error = res.message
                            }
                        }
                    }
                },
                primary = true,
                enabled = !busy,
            )
        }
    }
}
