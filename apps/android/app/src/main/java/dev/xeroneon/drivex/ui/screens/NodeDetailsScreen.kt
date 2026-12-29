package dev.xeroneon.drivex.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.xeroneon.drivex.data.ActivityItem
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.NodeSummary
import dev.xeroneon.drivex.data.VersionSummary
import dev.xeroneon.drivex.domain.FileVisuals
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.OfficeRules
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.FileBadge
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

private fun actionLabel(action: String): String = when (action) {
    "created" -> "Created"
    "uploaded" -> "Uploaded"
    "renamed" -> "Renamed"
    "moved" -> "Moved"
    "trashed" -> "Moved to trash"
    "restored" -> "Restored from trash"
    "copied" -> "Copied"
    "new_version" -> "New version"
    "version_restored" -> "Restored an older version"
    else -> action
}

@Composable
fun NodeDetailsScreen(controller: DriveXController, initial: NodeSummary) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var node by remember(initial.id) { mutableStateOf(initial) }
    var versions by remember { mutableStateOf<List<VersionSummary>?>(null) }
    var activity by remember { mutableStateOf<List<ActivityItem>?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    val completedTick by controller.uploadsRef.completedTick.collectAsStateWithLifecycle()

    fun reload() {
        scope.launch {
            loadError = null
            if (node.kind == "file") {
                when (val res = controller.loadVersions(node.id)) {
                    is ApiResult.Ok -> versions = res.value
                    is ApiResult.Err -> loadError = res.message
                }
            }
            when (val res = controller.loadActivity(node.id)) {
                is ApiResult.Ok -> activity = res.value
                is ApiResult.Err -> loadError = res.message
            }
        }
    }

    LaunchedEffect(node.id) { reload() }
    LaunchedEffect(completedTick) {
        if (completedTick > 0) {
            // A completed upload may be a new version of this file.
            controller.repoRef.childrenOnce(node.parentId ?: "").firstOrNull { it.id == node.id }?.let { fresh ->
                if (fresh !== node) node = fresh
            }
            reload()
        }
    }

    val uploadVersionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            scope.launch {
                when (val res = controller.uploadNewVersion(node, uri)) {
                    is ApiResult.Ok -> controller.showNotice("Uploading new version of “${node.name}”")
                    is ApiResult.Err -> controller.showNotice(res.message)
                }
            }
        }
    }

    val visual = remember(node.kind, node.mime, node.name) { FileVisuals.of(node.kind, node.mime, node.name) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        DxTopBar(title = "Details", onBack = { controller.back() })
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val shape = RoundedCornerShape(0.dp)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(shape)
                    .background(colors.card)
                    .border(1.dp, colors.border, shape)
                    .padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                FileBadge(visual = visual, size = 54.dp)
                Spacer(Modifier.height(10.dp))
                Text(
                    node.name,
                    color = colors.text,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 15.5.sp,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(visual.label, color = colors.textSubtle, fontSize = 12.sp)
                Spacer(Modifier.height(12.dp))
                Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (node.kind == "file") {
                        MetaRow("Size", Format.bytes(node.sizeBytes ?: 0))
                    }
                    MetaRow("Modified", Format.dateTime(node.modifiedAt))
                    MetaRow("Created", Format.dateTime(node.createdAt))
                    MetaRow("Version", node.version.toString())
                    MetaRow("Starred", if (node.starred) "Yes" else "No")
                }
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PillButton(
                        label = if (node.starred) "Remove star" else "Add to starred",
                        onClick = {
                            if (busy) return@PillButton
                            busy = true
                            scope.launch {
                                when (val res = controller.toggleStar(node)) {
                                    is ApiResult.Ok -> {
                                        node = node.copy(starred = !node.starred)
                                        controller.showNotice(if (node.starred) "Added to starred" else "Removed star")
                                    }
                                    is ApiResult.Err -> controller.showNotice(res.message)
                                }
                                busy = false
                            }
                        },
                    )
                    PillButton(
                        label = "Make a copy",
                        onClick = {
                            if (busy) return@PillButton
                            busy = true
                            scope.launch {
                                when (val res = controller.copyNode(node)) {
                                    is ApiResult.Ok -> controller.showNotice("Copied to “${res.value.name}”")
                                    is ApiResult.Err -> controller.showNotice(res.message)
                                }
                                busy = false
                            }
                        },
                    )
                    PillButton(
                        label = "Share",
                        onClick = { controller.openShare(node) },
                    )
                    PillButton(
                        label = "Comments",
                        onClick = { controller.openComments(node.id, node.name) },
                    )
                    if (node.kind == "file" && OfficeRules.isOfficeEditable(node.name)) {
                        PillButton(
                            label = "Edit in browser",
                            onClick = { controller.openOnlyOffice(context, node) },
                        )
                    }
                }
            }

            if (node.kind == "file") {
                SectionCard(title = "Version history") {
                    PillButton(
                        label = "Upload new version",
                        onClick = { uploadVersionLauncher.launch(arrayOf("*/*")) },
                        primary = true,
                    )
                    Spacer(Modifier.height(8.dp))
                    when {
                        versions == null -> Text("Loading versions…", color = colors.textSubtle, fontSize = 12.sp)
                        versions.orEmpty().isEmpty() -> Text("No versions yet.", color = colors.textSubtle, fontSize = 12.sp)
                        else -> versions.orEmpty().forEach { version ->
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        "v${version.version}" + if (version.current) " · current" else "",
                                        color = colors.text,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    Text(
                                        buildString {
                                            append(Format.bytes(version.sizeBytes))
                                            append(" · ${Format.dateTime(version.createdAt)}")
                                            version.createdByName?.let { append(" · $it") }
                                        },
                                        color = colors.textSubtle,
                                        fontSize = 11.sp,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    version.note?.let { note ->
                                        Text(note, color = colors.textSubtle, fontSize = 11.sp)
                                    }
                                }
                                TextButton(
                                    onClick = {
                                        if (busy) return@TextButton
                                        busy = true
                                        scope.launch {
                                            val failure = controller.openVersionInApp(context, node, version)
                                            if (failure != null) controller.showNotice(failure)
                                            busy = false
                                        }
                                    },
                                    enabled = !busy,
                                ) {
                                    Text("Open", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                                }
                                if (!version.current) {
                                    TextButton(
                                        onClick = {
                                            if (busy) return@TextButton
                                            busy = true
                                            scope.launch {
                                                when (val res = controller.restoreVersion(node, version.version)) {
                                                    is ApiResult.Ok -> {
                                                        node = res.value
                                                        controller.showNotice("Restored v${version.version} as v${res.value.version}")
                                                        reload()
                                                    }
                                                    is ApiResult.Err -> controller.showNotice(res.message)
                                                }
                                                busy = false
                                            }
                                        },
                                        enabled = !busy,
                                    ) {
                                        Text("Restore", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            SectionCard(title = "Activity") {
                if (loadError != null) {
                    Text(loadError!!, color = colors.danger, fontSize = 12.sp)
                    Spacer(Modifier.height(6.dp))
                }
                when {
                    activity == null -> Text("Loading activity…", color = colors.textSubtle, fontSize = 12.sp)
                    activity.orEmpty().isEmpty() -> Text("No activity yet.", color = colors.textSubtle, fontSize = 12.sp)
                    else -> activity.orEmpty().forEach { item ->
                        Column(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                            Text(actionLabel(item.action), color = colors.text, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                            Text(
                                buildString {
                                    item.actor?.let { append("${it.displayName} · ") }
                                    append(Format.dateTime(item.createdAt))
                                },
                                color = colors.textSubtle,
                                fontSize = 11.sp,
                            )
                        }
                    }
                }
            }
            Spacer(Modifier.height(20.dp))
        }
    }
}

@Composable
private fun MetaRow(label: String, value: String) {
    val colors = LocalDx.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(label, color = colors.textSubtle, fontSize = 12.5.sp, modifier = Modifier.weight(1f))
        Text(value, color = colors.text, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun SectionCard(title: String, content: @Composable () -> Unit) {
    val colors = LocalDx.current
    val shape = RoundedCornerShape(0.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.card)
            .border(1.dp, colors.border, shape)
            .padding(14.dp),
    ) {
        Text(title, color = colors.textMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(8.dp))
        content()
    }
}
