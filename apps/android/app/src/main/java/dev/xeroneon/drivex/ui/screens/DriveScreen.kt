package dev.xeroneon.drivex.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import coil.request.ImageRequest
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.NodeSummary
import dev.xeroneon.drivex.domain.FileCategory
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.NodeSort
import dev.xeroneon.drivex.domain.OfficeRules
import dev.xeroneon.drivex.domain.SortField
import dev.xeroneon.drivex.domain.SortOrder
import dev.xeroneon.drivex.upload.TaskStatus
import dev.xeroneon.drivex.upload.UploadTask
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.ClockGlyph
import dev.xeroneon.drivex.ui.components.ConfirmDialog
import dev.xeroneon.drivex.ui.components.FileBadge
import dev.xeroneon.drivex.ui.components.GridGlyph
import dev.xeroneon.drivex.ui.components.ListGlyph
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.SheetAction
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.components.TextInputDialog
import dev.xeroneon.drivex.ui.components.UploadGlyph
import dev.xeroneon.drivex.ui.theme.DxCut
import dev.xeroneon.drivex.ui.theme.DxCutSmall
import dev.xeroneon.drivex.ui.theme.DxDisplay
import dev.xeroneon.drivex.ui.theme.DxMono
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

private fun sortLabel(field: SortField): String = when (field) {
    SortField.NAME -> "Name"
    SortField.MODIFIED -> "Modified"
    SortField.SIZE -> "Size"
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DriveScreen(controller: DriveXController, folderId: String) {
    val colors = LocalDx.current
    val session = controller.session ?: return
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    val children by remember(folderId) { controller.repoRef.observeChildren(folderId) }
        .collectAsStateWithLifecycle(initialValue = emptyList())
    val folder by remember(folderId) { controller.repoRef.observeFolder(folderId) }
        .collectAsStateWithLifecycle(initialValue = null)
    val breadcrumb = remember(folder) { controller.repoRef.breadcrumbOf(folder) }

    var gridMode by remember { mutableStateOf(true) }
    var sortField by remember { mutableStateOf(SortField.NAME) }
    var sortOrder by remember { mutableStateOf(SortOrder.ASC) }
    var sortMenu by remember { mutableStateOf(false) }
    var newFolderOpen by remember { mutableStateOf(false) }
    var renameTarget by remember { mutableStateOf<NodeSummary?>(null) }
    var deleteTarget by remember { mutableStateOf<NodeSummary?>(null) }
    var sheetNode by remember { mutableStateOf<NodeSummary?>(null) }
    var zipTarget by remember { mutableStateOf<NodeSummary?>(null) }
    val zipLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { uri ->
        val target = zipTarget
        zipTarget = null
        if (uri != null && target != null) {
            scope.launch {
                when (val res = controller.saveNodeExportToUri(target, uri)) {
                    is ApiResult.Ok -> controller.showNotice("Saved ${target.name}.zip (${Format.bytes(res.value)})")
                    is ApiResult.Err -> controller.showNotice(res.message)
                }
            }
        }
    }
    var uploadsSheet by remember { mutableStateOf(false) }
    var uploadMenu by remember { mutableStateOf(false) }

    val uploadTasks by controller.uploadsRef.tasks.collectAsStateWithLifecycle()
    val completedTick by controller.uploadsRef.completedTick.collectAsStateWithLifecycle()

    val uploadLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) {
            scope.launch {
                val count = controller.enqueueUris(uris, folderId)
                if (count > 0) controller.showNotice("Uploading $count ${if (count == 1) "file" else "files"}")
            }
        }
    }

    val folderUploadLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
        if (uri != null) {
            scope.launch {
                when (val res = controller.enqueueTreeUri(uri, folderId)) {
                    is ApiResult.Ok -> controller.showNotice(
                        when (val n = res.value) {
                            0 -> "Uploaded folder created"
                            1 -> "Uploading 1 file from folder"
                            else -> "Uploading $n files from folder"
                        },
                    )
                    is ApiResult.Err -> controller.showNotice(res.message)
                }
            }
        }
    }

    LaunchedEffect(folderId) {
        controller.refreshFolder(folderId, showError = true)
    }
    LaunchedEffect(completedTick) {
        if (completedTick > 0) {
            controller.refreshFolder(folderId, showError = false)
            controller.refreshStorage()
        }
    }
    LaunchedEffect(controller.nav?.stack?.size) {
        // Refresh storage whenever we arrive back on a folder screen.
        controller.refreshStorage()
    }

    val ordered = remember(children, sortField, sortOrder) {
        NodeSort.arrange(children, sortField, sortOrder)
    }
    val activeTasks = uploadTasks.filter {
        it.status == TaskStatus.QUEUED || it.status == TaskStatus.UPLOADING || it.status == TaskStatus.PROCESSING
    }
    val folderName = folder?.name ?: session.driveName
    val readOnly = folder?.readOnly == true || children.any { it.readOnly }
    val personalDrive = session.me.drives.firstOrNull { it.kind == "personal" }
    val inMyDrive = personalDrive != null &&
        (folderId == personalDrive.rootNodeId || children.firstOrNull()?.driveId == personalDrive.id)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        // ── Top bar: back, breadcrumbs, trash, settings ─────────────────────
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 4.dp, end = 4.dp, top = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (controller.nav?.canGoBack == true) {
                IconButton(onClick = { controller.back() }) {
                    Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = colors.text)
                }
            } else {
                IconButton(onClick = { controller.openDrawer() }) {
                    Icon(Icons.Default.Menu, contentDescription = "Open navigation", tint = colors.text)
                }
            }
            Row(
                modifier = Modifier
                    .weight(1f)
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                val crumbs = breadcrumb.ifEmpty {
                    listOf(dev.xeroneon.drivex.data.BreadcrumbItem(folderId, folderName))
                }
                crumbs.forEachIndexed { index, crumb ->
                    if (index > 0) {
                        Icon(
                            Icons.Default.KeyboardArrowRight,
                            contentDescription = null,
                            tint = colors.textSubtle,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                    val isLast = index == crumbs.lastIndex
                    Text(
                        text = crumb.name,
                        color = if (isLast) colors.text else colors.textMuted,
                        fontWeight = if (isLast) FontWeight.SemiBold else FontWeight.Medium,
                        fontSize = if (isLast) 16.5.sp else 13.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier
                            .clip(DxCutSmall)
                            .combinedClickableSimple(enabled = !isLast) { controller.openFolder(crumb.id) }
                            .padding(horizontal = 6.dp, vertical = 6.dp),
                    )
                }
            }
            IconButton(onClick = { controller.openSearch() }) {
                Icon(Icons.Default.Search, contentDescription = "Search", tint = colors.textMuted)
            }
        }

        if (inMyDrive) {
        }

        if (controller.offline || controller.pendingOfflineCount > 0) {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (controller.offline) {
                    StatusPill("Offline — showing cached folders", colors.warning)
                }
                if (controller.pendingOfflineCount > 0) {
                    StatusPill(
                        "${controller.pendingOfflineCount} ${if (controller.pendingOfflineCount == 1) "change" else "changes"} waiting to sync",
                        colors.accentStrong,
                    )
                }
            }
        }

        // ── Actions row ─────────────────────────────────────────────────────
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (readOnly) {
                StatusPill("Read-only mount", colors.textMuted)
            } else {
                PillButton(
                    label = "New folder",
                    onClick = { newFolderOpen = true },
                    modifier = Modifier.padding(end = 8.dp),
                )
                Box {
                    PillButton(
                        label = "Upload",
                        onClick = { uploadMenu = true },
                        primary = true,
                        leading = { UploadGlyph(modifier = Modifier.size(15.dp), tint = colors.onAccent) },
                    )
                    DropdownMenu(
                        expanded = uploadMenu,
                        onDismissRequest = { uploadMenu = false },
                        containerColor = colors.surfaceRaised,
                    ) {
                        DropdownMenuItem(
                            text = { Text("Files", color = colors.text) },
                            onClick = {
                                uploadMenu = false
                                uploadLauncher.launch(arrayOf("*/*"))
                            },
                        )
                        DropdownMenuItem(
                            text = { Text("Folder", color = colors.text) },
                            onClick = {
                                uploadMenu = false
                                folderUploadLauncher.launch(null)
                            },
                        )
                    }
                }
            }
            Spacer(Modifier.weight(1f))
            Box {
                TextButton(
                    onClick = { sortMenu = true },
                    modifier = Modifier
                        .clip(DxCutSmall)
                        .background(if (colors.dark) colors.surface else Color.Transparent),
                ) {
                    Text(
                        sortLabel(sortField),
                        color = colors.textMuted,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                    )
                    Icon(
                        if (sortOrder == SortOrder.ASC) Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,
                        contentDescription = if (sortOrder == SortOrder.ASC) "Ascending" else "Descending",
                        tint = colors.textSubtle,
                        modifier = Modifier.size(16.dp),
                    )
                }
                DropdownMenu(
                    expanded = sortMenu,
                    onDismissRequest = { sortMenu = false },
                    containerColor = colors.surfaceRaised,
                ) {
                    SortField.entries.forEach { field ->
                        DropdownMenuItem(
                            text = {
                                Text(
                                    sortLabel(field),
                                    color = if (field == sortField) colors.accentStrong else colors.text,
                                    fontWeight = if (field == sortField) FontWeight.SemiBold else FontWeight.Normal,
                                )
                            },
                            onClick = {
                                sortField = field
                                sortMenu = false
                            },
                        )
                    }
                    HorizontalDivider(color = colors.border)
                    DropdownMenuItem(
                        text = { Text(if (sortOrder == SortOrder.ASC) "Descending" else "Ascending", color = colors.text) },
                        onClick = {
                            sortOrder = if (sortOrder == SortOrder.ASC) SortOrder.DESC else SortOrder.ASC
                            sortMenu = false
                        },
                    )
                }
            }
            IconButton(
                onClick = { gridMode = !gridMode },
                modifier = Modifier
                    .clip(DxCutSmall)
                    .background(if (colors.dark) colors.surface else Color.Transparent)
                    .semantics {
                        contentDescription = if (gridMode) "Switch to list view" else "Switch to grid view"
                    },
            ) {
                if (gridMode) GridGlyph(tint = if (colors.dark) colors.text else colors.textMuted) else ListGlyph(tint = if (colors.dark) colors.text else colors.textMuted)
            }
            IconButton(
                onClick = { scope.launch { controller.refreshFolder(folderId) } },
                modifier = Modifier
                    .clip(DxCutSmall)
                    .background(if (colors.dark) colors.surface else Color.Transparent),
            ) {
                Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = if (colors.dark) colors.text else colors.textMuted)
            }
        }

        val error = controller.folderError
        if (error != null && children.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Default.Warning, contentDescription = null, tint = colors.danger, modifier = Modifier.size(16.dp))
                Text(
                    error,
                    color = colors.danger,
                    fontSize = 12.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
                )
                TextButton(onClick = { scope.launch { controller.refreshFolder(folderId) } }) {
                    Text("Retry", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        // ── Content ─────────────────────────────────────────────────────────
        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
        ) {
            when {
                children.isEmpty() && folder == null && controller.folderSyncing -> {
                    LoadingBox("Loading folder…", Modifier.align(Alignment.Center))
                }
                children.isEmpty() && folder == null && error != null -> {
                    MessageState(
                        title = "This folder couldn't be loaded",
                        body = error,
                        modifier = Modifier.align(Alignment.Center),
                        action = {
                            PillButton(
                                label = "Try again",
                                onClick = { scope.launch { controller.refreshFolder(folderId) } },
                            )
                        },
                    )
                }
                children.isEmpty() -> {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        FileBadge(
                            visual = FileVisuals.of("folder", null, "Folder"),
                            size = 68.dp,
                        )
                        Spacer(Modifier.height(14.dp))
                        Text("This folder is empty", style = MaterialTheme.typography.titleLarge, color = colors.text)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            if (readOnly) "This mount is read-only. Copy files out to My Drive to edit them."
                            else "Upload files or a folder, or create a folder to get started.",
                            color = colors.textMuted,
                            fontSize = 13.sp,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                            modifier = Modifier.padding(horizontal = 36.dp),
                        )
                        if (!readOnly) {
                            Spacer(Modifier.height(18.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                PillButton(label = "New folder", onClick = { newFolderOpen = true })
                                PillButton(
                                    label = "Upload files",
                                    onClick = { uploadLauncher.launch(arrayOf("*/*")) },
                                    primary = true,
                                )
                            }
                            TextButton(onClick = { folderUploadLauncher.launch(null) }) {
                                Text("Upload a folder instead", color = colors.accentStrong, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
                gridMode -> {
                    LazyVerticalGrid(
                        columns = GridCells.Adaptive(minSize = 108.dp),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 96.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        items(ordered, key = { it.id }) { node ->
                            NodeCard(
                                node = node,
                                imageUrl = controller.apiRef.contentUrl(session.origin, node.id),
                                onClick = {
                                    if (node.kind == "folder") controller.openFolder(node.id) else controller.openPreview(node)
                                },
                                onLongPress = { sheetNode = node },
                            )
                        }
                    }
                }
                else -> {
                    LazyColumn(
                        contentPadding = PaddingValues(start = 10.dp, end = 10.dp, top = 4.dp, bottom = 96.dp),
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        items(ordered, key = { it.id }) { node ->
                            NodeRow(
                                node = node,
                                imageUrl = controller.apiRef.contentUrl(session.origin, node.id),
                                onClick = {
                                    if (node.kind == "folder") controller.openFolder(node.id) else controller.openPreview(node)
                                },
                                onMore = { sheetNode = node },
                            )
                        }
                    }
                }
            }
        }

        // ── Upload status bar ───────────────────────────────────────────────
        if (uploadTasks.isNotEmpty()) {
            val shape = RoundedCornerShape(0.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 8.dp)
                    .clip(shape)
                    .background(colors.surfaceRaised)
                    .border(1.dp, colors.borderStrong, shape)
                    .combinedClickableSimple { uploadsSheet = true }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (activeTasks.isNotEmpty()) {
                    val total = activeTasks.sumOf { it.sizeBytes }
                    val uploaded = activeTasks.sumOf { it.uploadedBytes }
                    val pct = if (total > 0) ((uploaded * 100) / total).toInt().coerceIn(0, 100) else 0
                    CircularProgressIndicator(
                        progress = { pct / 100f },
                        modifier = Modifier.size(22.dp),
                        strokeWidth = 2.5.dp,
                        color = colors.accentStrong,
                        trackColor = colors.surfaceHover,
                    )
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(
                            if (activeTasks.size == 1) "Uploading ${activeTasks.first().name}" else "Uploading ${activeTasks.size} files",
                            color = colors.text,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            if (total > 0) "${Format.bytes(uploaded)} of ${Format.bytes(total)} · $pct%" else "Preparing…",
                            color = colors.textSubtle,
                            fontSize = 11.5.sp,
                        )
                    }
                } else {
                    Text(
                        "Uploads · ${uploadTasks.count { it.status == TaskStatus.DONE }} done",
                        color = colors.text,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                }
                Icon(Icons.Default.KeyboardArrowUp, contentDescription = "Show uploads", tint = colors.textSubtle)
            }
        }
    }

    // ── Dialogs ─────────────────────────────────────────────────────────────
    if (newFolderOpen) {
        TextInputDialog(
            title = "New folder",
            initial = "",
            confirmLabel = "Create",
            onDismiss = { newFolderOpen = false },
            onConfirm = { name -> controller.createFolder(folderId, name) },
        )
    }

    renameTarget?.let { node ->
        TextInputDialog(
            title = "Rename",
            initial = node.name,
            confirmLabel = "Rename",
            onDismiss = { renameTarget = null },
            onConfirm = { name -> controller.renameNode(node, name) },
        )
    }

    deleteTarget?.let { node ->
        ConfirmDialog(
            title = "Move to trash?",
            body = "“${node.name}” will be moved to the trash. You can restore it from Trash later.",
            confirmLabel = "Move to trash",
            onDismiss = { deleteTarget = null },
            onConfirm = {
                val res = controller.trashNode(node)
                if (res is ApiResult.Ok) controller.showNotice("“${node.name}” moved to trash")
                res
            },
        )
    }

    // ── Item action sheet ───────────────────────────────────────────────────
    sheetNode?.let { node ->
        val visual = remember(node) { FileVisuals.of(node.kind, node.mime, node.name) }
        ModalBottomSheet(
            onDismissRequest = { sheetNode = null },
            containerColor = colors.surfaceRaised,
            dragHandle = { BottomSheetDefaults.DragHandle(color = colors.borderStrong) },
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 22.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    FileBadge(visual = visual, size = 46.dp)
                    Column(Modifier.padding(start = 12.dp)) {
                        Text(
                            node.name,
                            color = colors.text,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 15.sp,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            if (node.kind == "folder") "${visual.label} · ${Format.date(node.modifiedAt)}"
                            else "${visual.label} · ${Format.bytes(node.sizeBytes ?: 0)} · ${Format.date(node.modifiedAt)}",
                            color = colors.textSubtle,
                            fontSize = 12.sp,
                        )
                    }
                }
                Spacer(Modifier.height(10.dp))
                SheetAction(
                    label = if (node.kind == "folder") "Open folder" else "Preview",
                    icon = Icons.Default.PlayArrow,
                ) {
                    sheetNode = null
                    if (node.kind == "folder") controller.openFolder(node.id) else controller.openPreview(node)
                }
                if (node.kind == "folder") {
                    SheetAction(label = "Download as ZIP", icon = Icons.Default.KeyboardArrowDown) {
                        sheetNode = null
                        zipTarget = node
                        runCatching { zipLauncher.launch("${node.name}.zip") }.onFailure {
                            zipTarget = null
                            controller.showNotice("No file manager available to save the ZIP.")
                        }
                    }
                }
                if (!readOnly && node.kind == "file" && OfficeRules.isOfficeEditable(node.name)) {
                    SheetAction(label = "Edit in browser", icon = Icons.Default.Edit) {
                        sheetNode = null
                        controller.openOnlyOffice(context, node)
                    }
                }
                SheetAction(label = "Comments", icon = Icons.Default.Email) {
                    sheetNode = null
                    controller.openComments(node.id, node.name)
                }
                if (!readOnly) {
                    SheetAction(label = "Rename", icon = Icons.Default.Edit) {
                        sheetNode = null
                        renameTarget = node
                    }
                }
                SheetAction(label = "Share", icon = Icons.Default.Share) {
                    sheetNode = null
                    controller.openShare(node)
                }
                if (!readOnly) {
                    SheetAction(label = "Move to…", icon = Icons.Default.KeyboardArrowRight) {
                        sheetNode = null
                        controller.openMove(node)
                    }
                }
                SheetAction(
                    label = if (node.starred) "Remove star" else "Add to starred",
                    icon = Icons.Default.Star,
                ) {
                    sheetNode = null
                    scope.launch {
                        when (val res = controller.toggleStar(node)) {
                            is ApiResult.Ok -> {
                                controller.showNotice(if (node.starred) "Removed star" else "Added to starred")
                                controller.refreshFolder(folderId, showError = false)
                            }
                            is ApiResult.Err -> controller.showNotice(res.message)
                        }
                    }
                }
                SheetAction(label = "Make a copy", icon = Icons.Default.Add) {
                    sheetNode = null
                    scope.launch {
                        when (val res = controller.copyNode(node)) {
                            is ApiResult.Ok -> {
                                controller.showNotice("Copied to “${res.value.name}”")
                                controller.refreshFolder(folderId, showError = false)
                            }
                            is ApiResult.Err -> controller.showNotice(res.message)
                        }
                    }
                }
                SheetAction(label = "Details", icon = Icons.Default.MoreVert) {
                    sheetNode = null
                    controller.openDetails(node)
                }
                if (!readOnly) {
                    SheetAction(
                        label = "Move to trash",
                        icon = Icons.Default.Delete,
                        tint = colors.danger,
                    ) {
                        sheetNode = null
                        deleteTarget = node
                    }
                }
            }
        }
    }

    // ── Uploads sheet ───────────────────────────────────────────────────────
    if (uploadsSheet) {
        ModalBottomSheet(
            onDismissRequest = { uploadsSheet = false },
            containerColor = colors.surfaceRaised,
            dragHandle = { BottomSheetDefaults.DragHandle(color = colors.borderStrong) },
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 22.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Uploads", style = MaterialTheme.typography.titleLarge, color = colors.text, modifier = Modifier.weight(1f))
                    if (uploadTasks.any { it.status != TaskStatus.QUEUED && it.status != TaskStatus.UPLOADING && it.status != TaskStatus.PROCESSING }) {
                        TextButton(onClick = { controller.uploadsRef.clearFinished() }) {
                            Text("Clear finished", color = colors.accentStrong, fontWeight = FontWeight.SemiBold, fontSize = 12.5.sp)
                        }
                    }
                }
                Spacer(Modifier.height(4.dp))
                uploadTasks.forEach { task ->
                    UploadTaskRow(
                        task = task,
                        onCancel = { controller.uploadsRef.cancel(task.id) },
                        onRetry = { controller.uploadsRef.retry(task.id) },
                        onDismiss = { controller.uploadsRef.dismiss(task.id) },
                    )
                }
                Spacer(Modifier.height(6.dp))
                Text(
                    "Uploads resume automatically if the connection drops or the app restarts.",
                    color = colors.textSubtle,
                    fontSize = 11.5.sp,
                )
            }
        }
    }
}

@Composable
private fun UploadTaskRow(
    task: UploadTask,
    onCancel: () -> Unit,
    onRetry: () -> Unit,
    onDismiss: () -> Unit,
) {
    val colors = LocalDx.current
    val active = task.status == TaskStatus.QUEUED || task.status == TaskStatus.UPLOADING || task.status == TaskStatus.PROCESSING
    val pct = if (task.sizeBytes > 0) ((task.uploadedBytes * 100) / task.sizeBytes).toInt().coerceIn(0, 100) else 0
    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                task.name,
                color = colors.text,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            when (task.status) {
                TaskStatus.QUEUED, TaskStatus.UPLOADING -> TextButton(onClick = onCancel) {
                    Text("Cancel", color = colors.danger, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                }
                TaskStatus.FAILED -> {
                    TextButton(onClick = onRetry) {
                        Text("Retry", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    TextButton(onClick = onDismiss) {
                        Text("Remove", color = colors.textMuted, fontSize = 12.5.sp)
                    }
                }
                TaskStatus.DONE, TaskStatus.CANCELED, TaskStatus.PROCESSING -> TextButton(onClick = onDismiss) {
                    Text("Dismiss", color = colors.textMuted, fontSize = 12.5.sp)
                }
            }
        }
        val statusText = when (task.status) {
            TaskStatus.QUEUED -> "Waiting…"
            TaskStatus.UPLOADING -> "${Format.bytes(task.uploadedBytes)} of ${Format.bytes(task.sizeBytes)} · $pct%"
            TaskStatus.PROCESSING -> "Finishing…"
            TaskStatus.DONE -> "Uploaded"
            TaskStatus.FAILED -> task.error ?: "Upload failed"
            TaskStatus.CANCELED -> "Canceled"
        }
        Text(
            statusText,
            color = when (task.status) {
                TaskStatus.FAILED -> colors.danger
                TaskStatus.DONE -> colors.success
                else -> colors.textSubtle
            },
            fontSize = 11.5.sp,
        )
        if (task.status != TaskStatus.FAILED && task.status != TaskStatus.CANCELED) {
            LinearProgressIndicator(
                progress = { if (task.status == TaskStatus.DONE) 1f else pct / 100f },
                modifier = Modifier.fillMaxWidth().padding(top = 6.dp).height(4.dp).clip(RoundedCornerShape(999.dp)),
                color = if (task.status == TaskStatus.DONE) colors.success else colors.accentFill,
                trackColor = colors.surfaceHover,
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun NodeCard(
    node: NodeSummary,
    imageUrl: String,
    onClick: () -> Unit,
    onLongPress: () -> Unit,
) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val visual = remember(node.kind, node.mime, node.name) { FileVisuals.of(node.kind, node.mime, node.name) }
    val shape = DxCut
    Column(
        modifier = Modifier
            .clip(shape)
            .background(colors.surface)
            .border(1.dp, colors.text, shape)
            .combinedClickable(onClick = onClick, onLongClick = onLongPress)
            .padding(8.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(1.3f)
                .clip(RoundedCornerShape(0.dp))
                .background(if (visual.category == FileCategory.FOLDER && !colors.dark) colors.accentSoft else colors.surface),
            contentAlignment = Alignment.Center,
        ) {
            if (visual.thumbnail) {
                AsyncImage(
                    model = ImageRequest.Builder(context).data(imageUrl).crossfade(true).build(),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                FileBadge(visual = visual, size = if (visual.category == FileCategory.FOLDER) 54.dp else 46.dp)
            }
        }
        Spacer(Modifier.height(8.dp))
        Text(
            node.name,
            color = colors.text,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            (if (node.starred) "★ " else "") + (if (node.kind == "folder") " " else Format.bytes(node.sizeBytes ?: 0)),
            color = colors.textSubtle,
            fontFamily = DxMono,
            fontSize = 10.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 2.dp),
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun NodeRow(
    node: NodeSummary,
    imageUrl: String,
    onClick: () -> Unit,
    onMore: () -> Unit,
) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val visual = remember(node.kind, node.mime, node.name) { FileVisuals.of(node.kind, node.mime, node.name) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(0.dp))
            .combinedClickable(onClick = onClick, onLongClick = onMore)
            .padding(horizontal = 8.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier.size(42.dp).clip(RoundedCornerShape(0.dp)),
            contentAlignment = Alignment.Center,
        ) {
            if (visual.thumbnail) {
                AsyncImage(
                    model = ImageRequest.Builder(context).data(imageUrl).crossfade(true).build(),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(0.dp)),
                )
            } else {
                FileBadge(visual = visual, size = 40.dp)
            }
        }
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(
                node.name,
                color = colors.text,
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                (if (node.starred) "★ " else "") + (if (node.kind == "folder") Format.date(node.modifiedAt)
                else "${Format.bytes(node.sizeBytes ?: 0)} · ${Format.date(node.modifiedAt)}"),
                color = colors.textSubtle,
                fontFamily = DxMono,
                fontSize = 10.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        IconButton(onClick = onMore) {
            Icon(Icons.Default.MoreVert, contentDescription = "Actions for ${node.name}", tint = colors.textSubtle)
        }
    }
}

/** Simple clickable with a soft clip; used for crumbs and the upload bar. */
fun Modifier.combinedClickableSimple(enabled: Boolean = true, onClick: () -> Unit): Modifier =
    this.then(if (enabled) Modifier.clip(RoundedCornerShape(0.dp)).clickable(onClick = onClick) else Modifier)
