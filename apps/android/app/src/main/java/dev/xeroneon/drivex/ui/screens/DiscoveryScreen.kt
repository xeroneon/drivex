package dev.xeroneon.drivex.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import dev.xeroneon.drivex.data.NodeSummary
import dev.xeroneon.drivex.domain.FileCategory
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DriveFilter
import dev.xeroneon.drivex.ui.components.DriveFilterRow
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.FileBadge
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.SheetAction
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.theme.LocalDx
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

enum class DiscoveryMode { STARRED, RECENT, SEARCH }

/**
 * Starred / Recent / Search views (M3). Rows open folders or preview files and
 * expose the same core actions as the folder browser.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DiscoveryScreen(controller: DriveXController, mode: DiscoveryMode) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val session = controller.session ?: return

    var items by remember(mode) { mutableStateOf<List<NodeSummary>>(emptyList()) }
    var loaded by remember(mode) { mutableStateOf(mode == DiscoveryMode.SEARCH) }
    var fromCache by remember(mode) { mutableStateOf(false) }
    var loading by remember(mode) { mutableStateOf(false) }
    var error by remember(mode) { mutableStateOf<String?>(null) }
    var searchErrors by remember(mode) { mutableStateOf<List<String>>(emptyList()) }
    var query by remember(mode) { mutableStateOf("") }
    var reloadTick by remember(mode) { mutableIntStateOf(0) }
    var searchTick by remember(mode) { mutableIntStateOf(0) }
    var sheetNode by remember { mutableStateOf<NodeSummary?>(null) }

    fun reloadView() {
        if (mode == DiscoveryMode.SEARCH) searchTick += 1 else reloadTick += 1
    }

    // Starred / Recent: load when opened or refreshed.
    LaunchedEffect(mode, reloadTick) {
        if (mode == DiscoveryMode.SEARCH) return@LaunchedEffect
        loading = true
        error = null
        when (mode) {
            DiscoveryMode.STARRED -> when (val r = controller.loadStarred()) {
                is ApiResult.Ok -> { items = r.value.items; fromCache = r.value.fromCache; loaded = true }
                is ApiResult.Err -> error = r.message
            }
            DiscoveryMode.RECENT -> when (val r = controller.loadRecent()) {
                is ApiResult.Ok -> { items = r.value.items; fromCache = r.value.fromCache; loaded = true }
                is ApiResult.Err -> error = r.message
            }
            else -> Unit
        }
        loading = false
    }

    // Search: debounced search-as-you-type (350 ms after the last keystroke).
    LaunchedEffect(mode, query, searchTick) {
        if (mode != DiscoveryMode.SEARCH) return@LaunchedEffect
        val term = query.trim()
        if (term.isEmpty()) {
            items = emptyList()
            searchErrors = emptyList()
            error = null
            loading = false
            loaded = true
            return@LaunchedEffect
        }
        // Snapshot the current query for stale-result protection.
        val snapshot = query
        loading = true
        error = null
        delay(SEARCH_DEBOUNCE_MS)
        val res = controller.search(term)
        if (query != snapshot) return@LaunchedEffect
        when (res) {
            is ApiResult.Ok -> {
                items = res.value.items
                searchErrors = res.value.errors
                loaded = true
            }
            is ApiResult.Err -> error = res.message
        }
        loading = false
    }

    val title = when (mode) {
        DiscoveryMode.STARRED -> "Starred"
        DiscoveryMode.RECENT -> "Recent"
        DiscoveryMode.SEARCH -> "Search"
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding(),
    ) {
        DxTopBar(
            title = title,
            onMenu = if (mode == DiscoveryMode.SEARCH) null else ({ controller.openDrawer() }),
            onBack = if (mode == DiscoveryMode.SEARCH) ({ controller.back() }) else null,
            actions = {
                if (mode != DiscoveryMode.SEARCH) {
                    IconButton(onClick = { reloadTick += 1 }) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = colors.textMuted)
                    }
                }
            },
        )

        if (mode != DiscoveryMode.SEARCH) {
            DriveFilterRow(
                controller,
                if (mode == DiscoveryMode.STARRED) DriveFilter.STARRED else DriveFilter.RECENT,
            )
        }
        if (mode != DiscoveryMode.SEARCH && fromCache) {
            Row(modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp)) {
                StatusPill("Offline — showing saved ${title.lowercase()}", colors.warning)
            }
        }

        if (mode == DiscoveryMode.SEARCH) {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) {
                DxTextField(
                    value = query,
                    onValueChange = { query = it },
                    label = "Search by name or filter",
                    onDone = { searchTick += 1 },
                )
                Spacer(Modifier.height(8.dp))
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    listOf("type:image", "type:document", "is:starred", "owner:me", "modified:>2026-01-01").forEach { chip ->
                        Text(
                            text = chip,
                            color = colors.accentStrong,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(colors.accentSoft)
                                .clickable {
                                    query = if (query.isBlank()) chip else "${query.trim()} $chip"
                                    searchTick += 1
                                }
                                .padding(horizontal = 10.dp, vertical = 5.dp),
                        )
                    }
                }
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    PillButton(
                        label = if (loading) "Searching…" else "Search",
                        onClick = { searchTick += 1 },
                        primary = true,
                        leading = { Icon(Icons.Default.Search, contentDescription = null, tint = colors.onAccent, modifier = Modifier.size(15.dp)) },
                    )
                    if (searchErrors.isNotEmpty()) {
                        Text(
                            searchErrors.joinToString(" · "),
                            color = colors.warning,
                            fontSize = 11.5.sp,
                            modifier = Modifier.padding(start = 10.dp).weight(1f),
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }

        Box(Modifier.weight(1f).fillMaxWidth()) {
            when {
                loading && items.isEmpty() -> LoadingBox("Loading…", Modifier.align(Alignment.Center))
                error != null && items.isEmpty() -> MessageState(
                    title = "Couldn't load $title",
                    body = error!!,
                    modifier = Modifier.align(Alignment.Center),
                    action = { PillButton(label = "Try again", onClick = { reloadView() }) },
                )
                !loaded -> LoadingBox("Loading…", Modifier.align(Alignment.Center))
                items.isEmpty() && fromCache && mode != DiscoveryMode.SEARCH -> MessageState(
                    title = "No saved ${title.lowercase()} yet",
                    body = "You're offline and this view hasn't been cached on this device yet. Open it once while online and it will be available offline.",
                    modifier = Modifier.align(Alignment.Center),
                    action = { PillButton(label = "Try again", onClick = { reloadView() }) },
                )
                items.isEmpty() -> MessageState(
                    title = when (mode) {
                        DiscoveryMode.STARRED -> "No starred items yet"
                        DiscoveryMode.RECENT -> "Nothing recent yet"
                        DiscoveryMode.SEARCH -> if (query.isBlank()) "Search your drive" else "No matching files"
                    },
                    body = when (mode) {
                        DiscoveryMode.STARRED -> "Star files and folders to keep them handy here."
                        DiscoveryMode.RECENT -> "Files you open show up here, most recent first."
                        DiscoveryMode.SEARCH -> if (query.isBlank()) {
                            "Start typing to search names and file contents (text, PDF, Office), or pick a filter like type:image or is:starred."
                        } else {
                            "Try fewer words or a different filter."
                        }
                    },
                    modifier = Modifier.align(Alignment.Center),
                )
                else -> LazyColumn(
                    contentPadding = PaddingValues(start = 14.dp, end = 14.dp, top = 6.dp, bottom = 96.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxSize().navigationBarsPadding(),
                ) {
                    if (error != null) {
                        item {
                            Text(error!!, color = colors.danger, fontSize = 12.5.sp)
                        }
                    }
                    items(items, key = { it.id }) { node ->
                        DiscoveryRow(
                            node = node,
                            imageUrl = controller.apiRef.contentUrl(session.origin, node.id),
                            onOpen = {
                                if (node.kind == "folder") controller.openFolder(node.id)
                                else controller.openPreview(node)
                            },
                            onMore = { sheetNode = node },
                        )
                    }
                }
            }
        }
    }

    sheetNode?.let { node ->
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
                Text(
                    node.name,
                    color = colors.text,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 15.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(8.dp))
                SheetAction(
                    label = if (node.kind == "folder") "Open folder" else "Preview",
                    icon = Icons.Default.Search,
                ) {
                    sheetNode = null
                    if (node.kind == "folder") controller.openFolder(node.id) else controller.openPreview(node)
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
                                reloadView()
                            }
                            is ApiResult.Err -> controller.showNotice(res.message)
                        }
                    }
                }
                SheetAction(label = "Make a copy", icon = Icons.Default.Star) {
                    sheetNode = null
                    scope.launch {
                        when (val res = controller.copyNode(node)) {
                            is ApiResult.Ok -> {
                                controller.showNotice("Copied to “${res.value.name}”")
                                reloadView()
                            }
                            is ApiResult.Err -> controller.showNotice(res.message)
                        }
                    }
                }
                SheetAction(label = "Details", icon = Icons.Default.MoreVert) {
                    sheetNode = null
                    controller.openDetails(node)
                }
                SheetAction(
                    label = "Move to trash",
                    icon = Icons.Default.MoreVert,
                    tint = colors.danger,
                ) {
                    sheetNode = null
                    scope.launch {
                        when (val res = controller.trashNode(node)) {
                            is ApiResult.Ok -> {
                                controller.showNotice("Moved “${node.name}” to trash")
                                reloadView()
                            }
                            is ApiResult.Err -> controller.showNotice(res.message)
                        }
                    }
                }
            }
        }
    }
}

private const val SEARCH_DEBOUNCE_MS = 350L

@Composable
private fun DiscoveryRow(
    node: NodeSummary,
    imageUrl: String,
    onOpen: () -> Unit,
    onMore: () -> Unit,
) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val visual = remember(node.kind, node.mime, node.name) { FileVisuals.of(node.kind, node.mime, node.name) }
    val shape = RoundedCornerShape(14.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.card)
            .border(1.dp, colors.border, shape)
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
                text = if (node.starred) "★ ${node.name}" else node.name,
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
                    append(" · ${Format.date(node.modifiedAt)}")
                    if (node.inTrash) append(" · In trash")
                    if (node.shared) append(" · Shared")
                },
                color = colors.textSubtle,
                fontSize = 11.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        IconButton(onClick = onMore) {
            Icon(Icons.Default.MoreVert, contentDescription = "Actions for ${node.name}", tint = colors.textSubtle)
        }
    }
}
