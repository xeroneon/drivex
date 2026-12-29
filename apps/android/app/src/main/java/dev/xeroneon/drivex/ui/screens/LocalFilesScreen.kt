package dev.xeroneon.drivex.ui.screens

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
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
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import coil.compose.AsyncImage
import coil.request.ImageRequest
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.domain.FileCategory
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.LocalBrowse
import dev.xeroneon.drivex.domain.LocalEntry
import dev.xeroneon.drivex.domain.SortField
import dev.xeroneon.drivex.domain.SortOrder
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.LocalAccess
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.FileBadge
import dev.xeroneon.drivex.ui.components.GridGlyph
import dev.xeroneon.drivex.ui.components.ListGlyph
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.SheetAction
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

private fun localSortLabel(field: SortField): String = when (field) {
    SortField.NAME -> "Name"
    SortField.MODIFIED -> "Modified"
    SortField.SIZE -> "Size"
}

/** "Local files" — browse the phone's own storage with the same grid/list feel as My Drive. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LocalFilesScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val lifecycleOwner = LocalLifecycleOwner.current

    var hasAccess by remember { mutableStateOf(LocalAccess.hasAccess(context)) }
    var previewPath by rememberSaveable { mutableStateOf<String?>(null) }

    // The user returns from the "All files access" Settings screen via onResume.
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) hasAccess = LocalAccess.hasAccess(context)
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { hasAccess = LocalAccess.hasAccess(context) }

    val roots = remember(hasAccess) { LocalAccess.storageRoots(context) }
    val initialRootPath = roots.firstOrNull()?.path.orEmpty()
    var rootPath by rememberSaveable { mutableStateOf(initialRootPath) }
    var currentPath by rememberSaveable { mutableStateOf(initialRootPath) }
    var gridMode by rememberSaveable { mutableStateOf(true) }
    var sortFieldName by rememberSaveable { mutableStateOf(SortField.NAME.name) }
    var sortOrderName by rememberSaveable { mutableStateOf(SortOrder.ASC.name) }
    var sortMenu by remember { mutableStateOf(false) }
    var rootMenu by remember { mutableStateOf(false) }
    var refreshTick by remember { mutableStateOf(0) }
    var entries by remember { mutableStateOf<List<LocalEntry>?>(null) }
    var listError by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var sheetEntry by remember { mutableStateOf<LocalEntry?>(null) }

    val sortField = runCatching { SortField.valueOf(sortFieldName) }.getOrDefault(SortField.NAME)
    val sortOrder = runCatching { SortOrder.valueOf(sortOrderName) }.getOrDefault(SortOrder.ASC)
    val root = roots.firstOrNull { it.path == rootPath } ?: roots.firstOrNull()
    val canGoUp = LocalBrowse.canGoUp(rootPath, currentPath)
    val rootName = root?.name ?: "Storage"
    val crumbs = remember(rootName, rootPath, currentPath) {
        LocalBrowse.crumbs(rootName, rootPath, currentPath)
    }
    val ordered = remember(entries, sortFieldName, sortOrderName) {
        entries?.let { LocalBrowse.sort(it, sortField, sortOrder) }.orEmpty()
    }
    val stats = remember(rootPath, refreshTick) { LocalAccess.storageStats(rootPath) }

    fun navigateTo(path: String) {
        entries = null
        listError = null
        loading = true
        currentPath = path
    }

    fun goUp() {
        navigateTo(LocalBrowse.parentWithin(rootPath, currentPath))
    }

    fun uploadFile(file: File) {
        scope.launch {
            when (val res = controller.uploadLocalFile(file)) {
                is ApiResult.Ok -> Unit // controller shows the "Uploading …" notice
                is ApiResult.Err -> controller.showNotice(res.message)
            }
        }
    }

    BackHandler(enabled = !controller.drawerOpen && (previewPath != null || (hasAccess && canGoUp))) {
        if (previewPath != null) previewPath = null else goUp()
    }

    LaunchedEffect(hasAccess, currentPath, refreshTick) {
        if (!hasAccess) {
            entries = null
            loading = false
            return@LaunchedEffect
        }
        loading = true
        listError = null
        val dir = File(currentPath)
        val result = withContext(Dispatchers.IO) {
            when {
                !dir.exists() -> null to "This folder is no longer available."
                !dir.isDirectory -> null to "This isn't a folder."
                else -> {
                    val listed = LocalBrowse.list(dir)
                    if (listed != null) listed to null
                    else null to "Android blocks this folder (for example Android/data). Go back and pick another folder."
                }
            }
        }
        entries = result.first
        listError = result.second
        loading = false
    }

    val shownPreview = previewPath
    if (shownPreview != null) {
        LocalPreviewScreen(
            controller = controller,
            path = shownPreview,
            onBack = { previewPath = null },
        )
    } else if (!hasAccess) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .dxField(colors)
                .statusBarsPadding(),
        ) {
            DxTopBar(title = "Local files", onMenu = { controller.openDrawer() })
            Box(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentAlignment = Alignment.Center,
            ) {
                MessageState(
                    title = "Browse files on this device",
                    body = "Allow DriveX to read files on this phone so you can explore local folders here and copy files you choose into My Drive. Nothing is uploaded unless you tap Upload.",
                    action = {
                        PillButton(
                            label = "Allow file access",
                            primary = true,
                            onClick = {
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                                    LocalAccess.openAccessSettings(context)
                                } else {
                                    permissionLauncher.launch(Manifest.permission.READ_EXTERNAL_STORAGE)
                                }
                            },
                        )
                    },
                )
            }
        }
    } else if (roots.isEmpty()) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .dxField(colors)
                .statusBarsPadding(),
        ) {
            DxTopBar(title = "Local files", onMenu = { controller.openDrawer() })
            Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                MessageState(
                    title = "No device storage found",
                    body = "DriveX couldn't find shared storage on this device.",
                )
            }
        }
    } else {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .dxField(colors)
                .statusBarsPadding(),
        ) {
            // ── Top bar: up/menu + breadcrumbs ──────────────────────────────
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 4.dp, end = 4.dp, top = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (canGoUp) {
                    IconButton(onClick = { goUp() }) {
                        Icon(Icons.Default.ArrowBack, contentDescription = "Up one folder", tint = colors.text)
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
                                .clip(RoundedCornerShape(0.dp))
                                .combinedClickableSimple(enabled = !isLast) { navigateTo(crumb.path) }
                                .padding(horizontal = 6.dp, vertical = 6.dp),
                        )
                    }
                }
            }

            // ── Storage pill ───────────────────────────────────────────────
            if (stats != null) {
                Row(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    StatusPill(
                        "${Format.bytes(stats.first)} free of ${Format.bytes(stats.second)}",
                        colors.textMuted,
                    )
                }
            }

            // ── Actions row ────────────────────────────────────────────────
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (roots.size > 1) {
                    Box {
                        TextButton(onClick = { rootMenu = true }) {
                            Text(
                                rootName,
                                color = colors.textMuted,
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                            )
                            Icon(
                                Icons.Default.KeyboardArrowDown,
                                contentDescription = "Switch storage",
                                tint = colors.textSubtle,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                        DropdownMenu(
                            expanded = rootMenu,
                            onDismissRequest = { rootMenu = false },
                            containerColor = colors.surfaceRaised,
                        ) {
                            roots.forEach { candidate ->
                                DropdownMenuItem(
                                    text = {
                                        Text(
                                            candidate.name,
                                            color = if (candidate.path == rootPath) colors.accentStrong else colors.text,
                                            fontWeight = if (candidate.path == rootPath) FontWeight.SemiBold else FontWeight.Normal,
                                        )
                                    },
                                    onClick = {
                                        rootMenu = false
                                        rootPath = candidate.path
                                        navigateTo(candidate.path)
                                    },
                                )
                            }
                        }
                    }
                }
                Spacer(Modifier.weight(1f))
                Box {
                    TextButton(onClick = { sortMenu = true }) {
                        Text(
                            localSortLabel(sortField),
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
                                        localSortLabel(field),
                                        color = if (field == sortField) colors.accentStrong else colors.text,
                                        fontWeight = if (field == sortField) FontWeight.SemiBold else FontWeight.Normal,
                                    )
                                },
                                onClick = {
                                    sortFieldName = field.name
                                    sortMenu = false
                                },
                            )
                        }
                        HorizontalDivider(color = colors.border)
                        DropdownMenuItem(
                            text = {
                                Text(
                                    if (sortOrder == SortOrder.ASC) "Descending" else "Ascending",
                                    color = colors.text,
                                )
                            },
                            onClick = {
                                sortOrderName = if (sortOrder == SortOrder.ASC) SortOrder.DESC.name else SortOrder.ASC.name
                                sortMenu = false
                            },
                        )
                    }
                }
                IconButton(
                    onClick = { gridMode = !gridMode },
                    modifier = Modifier.semantics {
                        contentDescription = if (gridMode) "Switch to list view" else "Switch to grid view"
                    },
                ) {
                    if (gridMode) GridGlyph(tint = colors.textMuted) else ListGlyph(tint = colors.textMuted)
                }
                IconButton(onClick = { refreshTick += 1 }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = colors.textMuted)
                }
            }

            // ── Content ────────────────────────────────────────────────────
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                when {
                    loading && entries == null -> LoadingBox("Reading folder…", Modifier.align(Alignment.Center))
                    listError != null -> MessageState(
                        title = "Can't open this folder",
                        body = listError!!,
                        modifier = Modifier.align(Alignment.Center),
                        action = if (canGoUp) {
                            { PillButton(label = "Go up", onClick = { goUp() }) }
                        } else {
                            null
                        },
                    )
                    ordered.isEmpty() -> MessageState(
                        title = "This folder is empty",
                        body = "There are no files or folders here.",
                        modifier = Modifier.align(Alignment.Center),
                    )
                    gridMode -> LazyVerticalGrid(
                        columns = GridCells.Adaptive(minSize = 108.dp),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 96.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        items(ordered, key = { it.path }) { entry ->
                            LocalCard(
                                entry = entry,
                                onClick = {
                                    if (entry.isDirectory) navigateTo(entry.path) else previewPath = entry.path
                                },
                                onMore = { sheetEntry = entry },
                            )
                        }
                    }
                    else -> LazyColumn(
                        contentPadding = PaddingValues(start = 10.dp, end = 10.dp, top = 4.dp, bottom = 96.dp),
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        items(ordered, key = { it.path }) { entry ->
                            LocalRow(
                                entry = entry,
                                onClick = {
                                    if (entry.isDirectory) navigateTo(entry.path) else previewPath = entry.path
                                },
                                onMore = { sheetEntry = entry },
                            )
                        }
                    }
                }
            }
        }

        // ── Item actions sheet ─────────────────────────────────────────────
        val sheet = sheetEntry
        if (sheet != null) {
            val sheetMime = LocalAccess.mimeType(sheet.name)
            val sheetVisual = FileVisuals.of(if (sheet.isDirectory) "folder" else "file", sheetMime, sheet.name)
            val file = File(sheet.path)
            ModalBottomSheet(
                onDismissRequest = { sheetEntry = null },
                containerColor = colors.surfaceRaised,
                sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .padding(start = 20.dp, end = 20.dp, bottom = 24.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        FileBadge(visual = sheetVisual, size = 42.dp)
                        Column(Modifier.padding(start = 12.dp)) {
                            Text(
                                sheet.name,
                                color = colors.text,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 15.5.sp,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                if (sheet.isDirectory) "Folder · ${Format.dateMillis(sheet.modifiedAt)}"
                                else "${Format.bytes(sheet.sizeBytes)} · ${Format.dateMillis(sheet.modifiedAt)}",
                                color = colors.textSubtle,
                                fontSize = 12.sp,
                            )
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    if (sheet.isDirectory) {
                        SheetAction(label = "Open folder", onClick = {
                            sheetEntry = null
                            navigateTo(sheet.path)
                        })
                    } else {
                        SheetAction(label = "Open preview", onClick = {
                            sheetEntry = null
                            previewPath = sheet.path
                        })
                        SheetAction(label = "Upload to My Drive", onClick = {
                            sheetEntry = null
                            uploadFile(file)
                        })
                        SheetAction(label = "Open with another app", onClick = {
                            sheetEntry = null
                            if (!controller.openWith(context, file, sheetMime)) {
                                controller.showNotice("No app can open this file type.")
                            }
                        })
                        SheetAction(label = "Share", onClick = {
                            sheetEntry = null
                            if (!controller.shareFile(context, file, sheetMime)) {
                                controller.showNotice("No app available to share this file.")
                            }
                        })
                    }
                    SheetAction(label = "Copy path", onClick = {
                        sheetEntry = null
                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        clipboard.setPrimaryClip(ClipData.newPlainText("path", sheet.path))
                        controller.showNotice("Path copied")
                    })
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun LocalCard(
    entry: LocalEntry,
    onClick: () -> Unit,
    onMore: () -> Unit,
) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val mime = remember(entry.name) { LocalAccess.mimeType(entry.name) }
    val visual = remember(entry.isDirectory, entry.name, mime) {
        FileVisuals.of(if (entry.isDirectory) "folder" else "file", mime, entry.name)
    }
    val shape = RoundedCornerShape(0.dp)
    Column(
        modifier = Modifier
            .clip(shape)
            .background(colors.card)
            .border(1.dp, colors.border, shape)
            .combinedClickable(onClick = onClick, onLongClick = onMore)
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
                    model = ImageRequest.Builder(context).data(File(entry.path)).crossfade(true).build(),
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
            entry.name,
            color = colors.text,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            if (entry.isDirectory) Format.dateMillis(entry.modifiedAt)
            else "${Format.bytes(entry.sizeBytes)} · ${Format.dateMillis(entry.modifiedAt)}",
            color = colors.textSubtle,
            fontSize = 10.5.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 2.dp),
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun LocalRow(
    entry: LocalEntry,
    onClick: () -> Unit,
    onMore: () -> Unit,
) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val mime = remember(entry.name) { LocalAccess.mimeType(entry.name) }
    val visual = remember(entry.isDirectory, entry.name, mime) {
        FileVisuals.of(if (entry.isDirectory) "folder" else "file", mime, entry.name)
    }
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
                    model = ImageRequest.Builder(context).data(File(entry.path)).crossfade(true).build(),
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
                entry.name,
                color = colors.text,
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                if (entry.isDirectory) Format.dateMillis(entry.modifiedAt)
                else "${Format.bytes(entry.sizeBytes)} · ${Format.dateMillis(entry.modifiedAt)}",
                color = colors.textSubtle,
                fontSize = 11.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        IconButton(onClick = onMore) {
            Icon(Icons.Default.MoreVert, contentDescription = "Actions for ${entry.name}", tint = colors.textSubtle)
        }
    }
}
