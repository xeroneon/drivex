package dev.xeroneon.drivex.ui.screens

import android.content.ClipboardManager
import android.content.Context
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.data.AdminCreateUserData
import dev.xeroneon.drivex.data.AdminUser
import dev.xeroneon.drivex.data.AuditEntry
import dev.xeroneon.drivex.data.ServerSettings
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.ShareRules
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxDialog
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.TextInputDialog
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

private fun quotaGb(bytes: Long): String = ShareRules.bytesToGbText(bytes)

private enum class SettingField { TRASH, MOUNT, QUOTA, MAX_UPLOAD }

private fun uploadMibText(bytes: Long): String {
    val mib = bytes.toDouble() / (1024.0 * 1024.0)
    return if (mib % 1.0 == 0.0) mib.toLong().toString() else String.format(java.util.Locale.US, "%.2f", mib)
}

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
    var resetTarget by remember { mutableStateOf<AdminUser?>(null) }
    var showCreateUser by remember { mutableStateOf(false) }
    var createdInvite by remember { mutableStateOf<Pair<String, AdminCreateUserData>?>(null) }
    var backupBusy by remember { mutableStateOf(false) }
    val context = LocalContext.current
    var settings by remember { mutableStateOf<ServerSettings?>(null) }
    var audit by remember { mutableStateOf<List<AuditEntry>?>(null) }
    var settingEdit by remember { mutableStateOf<SettingField?>(null) }
    var actionError by remember { mutableStateOf<String?>(null) }

    val backupLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/gzip")) { uri ->
        if (uri != null) {
            backupBusy = true
            actionError = null
            scope.launch {
                when (val res = controller.saveAdminBackupToUri(uri)) {
                    is ApiResult.Ok -> controller.showNotice("Backup saved (${Format.bytes(res.value)})")
                    is ApiResult.Err -> actionError = res.message
                }
                backupBusy = false
            }
        }
    }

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
            when (val res = controller.loadAdminSettings()) {
                is ApiResult.Ok -> settings = res.value
                is ApiResult.Err -> if (actionError == null) actionError = res.message
            }
            when (val res = controller.loadAdminAudit()) {
                is ApiResult.Ok -> audit = res.value.entries
                is ApiResult.Err -> if (actionError == null) actionError = res.message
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
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        DxTopBar(
            title = "Users & quotas",
            onMenu = { controller.openDrawer() },
            actions = {
                if (isAdmin) {
                    IconButton(onClick = { showCreateUser = true }, enabled = !busy) {
                        Icon(Icons.Default.Add, contentDescription = "New user", tint = colors.textMuted)
                    }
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
                    item(key = "settings") {
                        ServerSettingsCard(
                            settings = settings,
                            busy = busy,
                            onEdit = { settingEdit = it },
                            onToggleSignup = {
                                val next = !(settings?.allowSignup ?: true)
                                if (!busy) {
                                    busy = true
                                    actionError = null
                                    scope.launch {
                                        when (val res = controller.updateAdminSettings(allowSignup = next)) {
                                            is ApiResult.Ok -> {
                                                settings = res.value
                                                controller.showNotice(if (next) "Sign-ups enabled" else "Sign-ups disabled")
                                            }
                                            is ApiResult.Err -> actionError = res.message
                                        }
                                        busy = false
                                    }
                                }
                            },
                        )
                    }
                    item(key = "backup") {
                        AdminBackupCard(
                            busy = backupBusy,
                            onDownload = {
                                if (backupBusy) return@AdminBackupCard
                                val stamp = java.text.SimpleDateFormat("yyyyMMdd-HHmm", java.util.Locale.US)
                                    .format(java.util.Date())
                                backupLauncher.launch("drivex-backup-$stamp.tar.gz")
                            },
                        )
                    }
                    item(key = "audit-title") { AdminSectionTitle("Audit log") }
                    if (audit.isNullOrEmpty()) {
                        item(key = "audit-empty") {
                            Text(
                                "No audit events yet.",
                                color = colors.textSubtle,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(horizontal = 2.dp),
                            )
                        }
                    } else {
                        items(audit.orEmpty(), key = { "audit-${it.id}" }) { entry -> AuditRow(entry) }
                    }
                    item(key = "users-title") { AdminSectionTitle("Users & quotas") }
                    items(users.orEmpty(), key = { it.id }) { user ->
                        val isSelf = user.id == session.me.user.id
                        val shape = RoundedCornerShape(0.dp)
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
                                    enabled = !busy,
                                    onClick = { resetTarget = user },
                                ) {
                                    Text("Reset password", color = colors.accentStrong, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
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

    resetTarget?.let { user ->
        TextInputDialog(
            title = "Reset password for ${user.email}",
            initial = "",
            confirmLabel = "Reset password",
            fieldLabel = "New password",
            isPassword = true,
            onDismiss = { resetTarget = null },
            onConfirm = { value ->
                val password = value.trim()
                if (password.length < 8) {
                    ApiResult.Err("Password must be at least 8 characters.")
                } else {
                    when (val res = controller.adminResetPassword(user.id, password)) {
                        is ApiResult.Ok -> {
                            controller.showNotice("Password updated for ${user.email}")
                            ApiResult.Ok(Unit)
                        }
                        is ApiResult.Err -> res
                    }
                }
            },
        )
    }

    if (showCreateUser) {
        CreateUserDialog(
            controller = controller,
            onDismiss = { showCreateUser = false },
            onCreated = { email, data ->
                showCreateUser = false
                load()
                if (data.inviteUrl != null) {
                    createdInvite = email to data
                } else {
                    controller.showNotice("Created account for $email")
                }
            },
        )
    }

    createdInvite?.let { (email, data) ->
        val link = data.inviteUrl.orEmpty()
        DxDialog(
            title = "Invite created",
            onDismiss = { createdInvite = null },
            confirmLabel = "Copy link",
            onConfirm = {
                val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                clipboard.setPrimaryClip(android.content.ClipData.newPlainText("DriveX invite", link))
                controller.showNotice("Invite link copied")
            },
            dismissLabel = "Done",
        ) {
            Text(
                if (data.emailed == true) {
                    "Invited $email — an invite email was sent and the link below also works."
                } else {
                    "Share this invite link with $email. It expires in 30 minutes and works once."
                },
                color = colors.textMuted,
                fontSize = 12.5.sp,
            )
            SelectionContainer {
                Text(link, color = colors.accentStrong, fontSize = 12.sp)
            }
        }
    }

    settingEdit?.let { field ->
        val current = settings
        val title = when (field) {
            SettingField.TRASH -> "Trash retention (days)"
            SettingField.MOUNT -> "Missing mount purge (days)"
            SettingField.QUOTA -> "Default quota for new users (GB)"
            SettingField.MAX_UPLOAD -> "Max upload size (MiB)"
        }
        val initial = when (field) {
            SettingField.TRASH -> current?.trashRetentionDays?.toString() ?: "30"
            SettingField.MOUNT -> current?.mountPurgeDays?.toString() ?: "30"
            SettingField.QUOTA -> quotaGb(current?.defaultQuotaBytes ?: ShareRules.GB)
            SettingField.MAX_UPLOAD -> uploadMibText(current?.maxUploadBytes ?: 0L)
        }
        TextInputDialog(
            title = title,
            initial = initial,
            confirmLabel = "Save",
            onDismiss = { settingEdit = null },
            onConfirm = { value ->
                val res: ApiResult<ServerSettings> = when (field) {
                    SettingField.TRASH -> {
                        val days = value.trim().toIntOrNull()?.takeIf { it in 1..3650 }
                        if (days == null) ApiResult.Err("Enter whole days between 1 and 3650.")
                        else controller.updateAdminSettings(trashRetentionDays = days)
                    }
                    SettingField.MOUNT -> {
                        val days = value.trim().toIntOrNull()?.takeIf { it in 1..3650 }
                        if (days == null) ApiResult.Err("Enter whole days between 1 and 3650.")
                        else controller.updateAdminSettings(mountPurgeDays = days)
                    }
                    SettingField.QUOTA -> {
                        val bytes = ShareRules.gbToBytes(value)
                        if (bytes == null) ApiResult.Err("Enter a quota in GB (for example 15).")
                        else controller.updateAdminSettings(defaultQuotaBytes = bytes)
                    }
                    SettingField.MAX_UPLOAD -> {
                        val mib = value.trim().toDoubleOrNull()
                        val bytes = if (mib != null && !mib.isNaN() && mib > 0) Math.round(mib * 1024.0 * 1024.0) else null
                        if (bytes == null || bytes < 1024) ApiResult.Err("Enter a max upload size in MiB greater than zero.")
                        else controller.updateAdminSettings(maxUploadBytes = bytes)
                    }
                }
                when (res) {
                    is ApiResult.Ok -> {
                        settings = res.value
                        settingEdit = null
                        controller.showNotice("Server settings saved")
                        load()
                        ApiResult.Ok(Unit)
                    }
                    is ApiResult.Err -> res
                }
            },
        )
    }
}

@Composable
private fun AdminBackupCard(busy: Boolean, onDownload: () -> Unit) {
    val colors = LocalDx.current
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
        Text("Backup & restore", color = colors.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        Text(
            "Download a consistent archive of the SQLite database, blobs and thumbs (.tar.gz). Restore it with the server CLI while the API is stopped — see docs/SELF-HOSTING.md.",
            color = colors.textSubtle,
            fontSize = 12.sp,
            lineHeight = 17.sp,
        )
        PillButton(
            label = if (busy) "Preparing download…" else "Download backup",
            onClick = { if (!busy) onDownload() },
            primary = true,
            enabled = !busy,
        )
    }
}

@Composable
private fun CreateUserDialog(
    controller: DriveXController,
    onDismiss: () -> Unit,
    onCreated: (email: String, data: AdminCreateUserData) -> Unit,
) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var quotaGb by remember { mutableStateOf("15") }
    var admin by remember { mutableStateOf(false) }
    var invite by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (busy) return
        error = null
        val cleanEmail = email.trim()
        if (cleanEmail.isEmpty() || !cleanEmail.contains("@")) {
            error = "Enter a valid email address."
            return
        }
        val quota = quotaGb.trim().toDoubleOrNull()
        if (quota == null || quota < 0) {
            error = "Enter a quota in GB (for example 15)."
            return
        }
        if (!invite && password.length < 8) {
            error = "Password must be at least 8 characters."
            return
        }
        scope.launch {
            busy = true
            when (
                val res = controller.createAdminUser(
                    email = cleanEmail,
                    displayName = displayName,
                    password = password,
                    role = if (admin) "admin" else "user",
                    quotaBytes = Math.round(quota * 1024.0 * 1024.0 * 1024.0),
                    sendInvite = invite,
                )
            ) {
                is ApiResult.Ok -> {
                    busy = false
                    onCreated(cleanEmail, res.value)
                }
                is ApiResult.Err -> {
                    busy = false
                    error = res.message
                }
            }
        }
    }

    DxDialog(
        title = "New user",
        onDismiss = { if (!busy) onDismiss() },
        confirmLabel = when {
            busy -> "Creating…"
            invite -> "Create invite"
            else -> "Create user"
        },
        onConfirm = { submit() },
        confirmEnabled = !busy && email.isNotBlank(),
    ) {
        DxTextField(
            value = email,
            onValueChange = { email = it },
            label = "Email",
            enabled = !busy,
            keyboardType = KeyboardType.Email,
        )
        DxTextField(
            value = displayName,
            onValueChange = { displayName = it },
            label = "Display name (optional)",
            enabled = !busy,
        )
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            PillButton(
                label = "User",
                onClick = { admin = false },
                primary = !admin,
                enabled = !busy,
                modifier = Modifier.weight(1f),
            )
            PillButton(
                label = "Admin",
                onClick = { admin = true },
                primary = admin,
                enabled = !busy,
                modifier = Modifier.weight(1f),
            )
        }
        DxTextField(
            value = quotaGb,
            onValueChange = { quotaGb = it },
            label = "Quota (GB)",
            enabled = !busy,
            keyboardType = KeyboardType.Decimal,
        )
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                "Create invite link (user sets password)",
                color = colors.textMuted,
                fontSize = 12.5.sp,
                modifier = Modifier.weight(1f),
            )
            TextButton(enabled = !busy, onClick = { invite = !invite }) {
                Text(
                    if (invite) "On" else "Off",
                    color = if (invite) colors.accentStrong else colors.danger,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
        if (!invite) {
            DxTextField(
                value = password,
                onValueChange = { password = it },
                label = "Password",
                enabled = !busy,
                keyboardType = KeyboardType.Password,
                visualTransformation = PasswordVisualTransformation(),
            )
        }
        if (error != null) {
            Text(error!!, color = colors.danger, fontSize = 12.5.sp)
        }
    }
}

@Composable
private fun AdminSectionTitle(title: String) {
    Text(
        title,
        color = LocalDx.current.text,
        fontSize = 15.sp,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(top = 8.dp, bottom = 2.dp),
    )
}

@Composable
private fun ServerSettingsCard(
    settings: ServerSettings?,
    busy: Boolean,
    onEdit: (SettingField) -> Unit,
    onToggleSignup: () -> Unit,
) {
    val colors = LocalDx.current
    val shape = RoundedCornerShape(0.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.card)
            .border(1.dp, colors.border, shape)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text("Server settings", color = colors.text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
        if (settings == null) {
            Text("Loading settings…", color = colors.textSubtle, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp))
            return@Column
        }
        SettingLine("Trash retention", "${settings.trashRetentionDays} days", !busy) { onEdit(SettingField.TRASH) }
        SettingLine("Missing mount purge", "${settings.mountPurgeDays} days", !busy) { onEdit(SettingField.MOUNT) }
        SettingLine("Default quota for new users", Format.bytes(settings.defaultQuotaBytes), !busy) { onEdit(SettingField.QUOTA) }
        SettingLine("Max upload size", Format.bytes(settings.maxUploadBytes), !busy) { onEdit(SettingField.MAX_UPLOAD) }
        Row(
            modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("New sign-ups", color = colors.textMuted, fontSize = 12.5.sp, modifier = Modifier.weight(1f))
            TextButton(enabled = !busy, onClick = onToggleSignup) {
                Text(
                    if (settings.allowSignup) "Enabled · turn off" else "Disabled · turn on",
                    color = if (settings.allowSignup) colors.accentStrong else colors.danger,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}

@Composable
private fun SettingLine(label: String, value: String, enabled: Boolean, onEdit: () -> Unit) {
    val colors = LocalDx.current
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = colors.textMuted, fontSize = 12.5.sp, modifier = Modifier.weight(1f))
        Text(value, color = colors.text, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
        TextButton(enabled = enabled, onClick = onEdit) {
            Text("Edit", color = colors.accentStrong, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun AuditRow(entry: AuditEntry) {
    val colors = LocalDx.current
    val shape = RoundedCornerShape(0.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(colors.card)
            .border(1.dp, colors.border, shape)
            .padding(horizontal = 12.dp, vertical = 9.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                entry.action,
                color = colors.text,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.weight(1f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                Format.date(entry.createdAt),
                color = colors.textSubtle,
                fontSize = 11.sp,
            )
        }
        Text(
            entry.actorEmail,
            color = colors.textMuted,
            fontSize = 11.5.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 2.dp),
        )
        val target = listOfNotNull(entry.targetType, entry.targetId).joinToString(" · ")
        if (target.isNotEmpty()) {
            Text(
                target,
                color = colors.textSubtle,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 1.dp),
            )
        }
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
