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
import dev.xeroneon.drivex.data.AdminUser
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.ShareRules
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.TextInputDialog
import dev.xeroneon.drivex.ui.theme.LocalDx
import kotlinx.coroutines.launch

private fun quotaGb(bytes: Long): String = ShareRules.bytesToGbText(bytes)

/** Admin users & quotas (M4). Non-admins see a permissions message. */
@Composable
fun AdminScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    val session = controller.session ?: return
    val isAdmin = session.me.user.role == "admin"

    var users by remember { mutableStateOf<List<AdminUser>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var quotaTarget by remember { mutableStateOf<AdminUser?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }

    fun load() {
        if (!isAdmin) return
        if (loading) return
        loading = true
        error = null
        scope.launch {
            when (val res = controller.loadAdminUsers()) {
                is ApiResult.Ok -> users = res.value
                is ApiResult.Err -> error = res.message
            }
            loading = false
        }
    }

    LaunchedEffect(Unit) { load() }

    fun update(user: AdminUser, role: String? = null, status: String? = null, quotaBytes: Long? = null) {
        if (busy) return
        busy = true
        actionError = null
        scope.launch {
            when (val res = controller.updateAdminUser(user.id, role = role, status = status, quotaBytes = quotaBytes)) {
                is ApiResult.Ok -> {
                    controller.showNotice("Updated ${res.value.email}")
                    load()
                }
                is ApiResult.Err -> actionError = res.message
            }
            busy = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bg)
            .statusBarsPadding(),
    ) {
        DxTopBar(
            title = "Users & quotas",
            onMenu = { controller.openDrawer() },
            actions = {
                if (isAdmin) {
                    IconButton(onClick = { load() }) {
                        Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = colors.textMuted)
                    }
                }
            },
        )
        if (!isAdmin) {
            MessageState(
                title = "Administrator access required",
                body = "Only server administrators can manage users and quotas.",
            )
            return@Column
        }
        Column(Modifier.fillMaxSize().navigationBarsPadding()) {
            if (actionError != null) {
                Text(
                    actionError!!,
                    color = colors.danger,
                    fontSize = 12.5.sp,
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 6.dp),
                )
            }
            when {
                loading && users == null -> LoadingBox("Loading users…")
                error != null && users == null -> MessageState(
                    title = "Couldn't load users",
                    body = error!!,
                    action = { PillButton(label = "Try again", onClick = { load() }) },
                )
                users?.isEmpty() == true -> MessageState(title = "No users", body = "No accounts found.")
                else -> LazyColumn(
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    items(users.orEmpty(), key = { it.id }) { user ->
                        val isSelf = user.id == session.me.user.id
                        val shape = RoundedCornerShape(14.dp)
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(shape)
                                .background(colors.card)
                                .border(1.dp, colors.border, shape)
                                .padding(12.dp),
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        user.displayName,
                                        color = colors.text,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        user.email,
                                        color = colors.textSubtle,
                                        fontSize = 11.5.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Text(
                                    buildString {
                                        append(if (user.role == "admin") "Admin" else "User")
                                        if (user.status == "disabled") append(" · Disabled")
                                    },
                                    color = if (user.status == "disabled") colors.danger else colors.accentStrong,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Text(
                                "${Format.bytes(user.usedBytes)} used of ${Format.bytes(user.quotaBytes)} · ${user.fileCount} file${if (user.fileCount == 1) "" else "s"}",
                                color = colors.textSubtle,
                                fontSize = 11.5.sp,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                horizontalArrangement = Arrangement.End,
                            ) {
                                TextButton(
                                    enabled = !busy && !isSelf,
                                    onClick = { quotaTarget = user },
                                ) {
                                    Text("Quota", color = colors.accentStrong, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                                TextButton(
                                    enabled = !busy && !isSelf,
                                    onClick = { update(user, role = if (user.role == "admin") "user" else "admin") },
                                ) {
                                    Text(
                                        if (user.role == "admin") "Make user" else "Make admin",
                                        color = colors.accentStrong,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                                TextButton(
                                    enabled = !busy && !isSelf,
                                    onClick = { update(user, status = if (user.status == "disabled") "active" else "disabled") },
                                ) {
                                    Text(
                                        if (user.status == "disabled") "Enable" else "Disable",
                                        color = if (user.status == "disabled") colors.accentStrong else colors.danger,
                                        fontSize = 12.sp,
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

    quotaTarget?.let { user ->
        TextInputDialog(
            title = "Quota (GB) for ${user.email}",
            initial = quotaGb(user.quotaBytes),
            confirmLabel = "Save quota",
            onDismiss = { quotaTarget = null },
            onConfirm = { value ->
                val bytes = ShareRules.gbToBytes(value)
                if (bytes == null) {
                    ApiResult.Err("Enter a quota in GB (for example 15).")
                } else {
                    val res = updateAndWait(controller, user, quotaBytes = bytes)
                    if (res is ApiResult.Ok) {
                        quotaTarget = null
                        load()
                    }
                    res
                }
            },
        )
    }
}

private suspend fun updateAndWait(
    controller: DriveXController,
    user: AdminUser,
    quotaBytes: Long,
): ApiResult<Unit> {
    return when (val res = controller.updateAdminUser(user.id, quotaBytes = quotaBytes)) {
        is ApiResult.Ok -> {
            controller.showNotice("Updated quota for ${res.value.email}")
            ApiResult.Ok(Unit)
        }
        is ApiResult.Err -> res
    }
}
