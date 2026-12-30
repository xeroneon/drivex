package dev.xeroneon.drivex.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.BuildConfig
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.SessionListItem
import dev.xeroneon.drivex.data.StorageOverviewData
import dev.xeroneon.drivex.data.TwoFactorSetup
import dev.xeroneon.drivex.data.TwoFactorStatus
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.upload.CameraUploader
import dev.xeroneon.drivex.ui.components.DangerButton
import dev.xeroneon.drivex.ui.components.DxDialog
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.MonogramAvatar
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.SettingsCard
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.components.StorageMeter
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.ThemeMode
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val session = controller.session ?: return
    val scope = rememberCoroutineScope()
    var sessions by remember { mutableStateOf<List<SessionListItem>?>(null) }
    var sessionsError by remember { mutableStateOf<String?>(null) }
    var busyId by remember { mutableStateOf<String?>(null) }
    var overview by remember { mutableStateOf<StorageOverviewData?>(null) }
    var overviewError by remember { mutableStateOf<String?>(null) }
    var twoFactor by remember { mutableStateOf<TwoFactorStatus?>(null) }
    var twoFactorError by remember { mutableStateOf<String?>(null) }
    var setupData by remember { mutableStateOf<TwoFactorSetup?>(null) }
    var enableCode by remember { mutableStateOf("") }
    var disablePassword by remember { mutableStateOf("") }
    var disableCode by remember { mutableStateOf("") }
    var twoFactorBusy by remember { mutableStateOf(false) }
    val context = LocalContext.current
    var cameraBusy by remember { mutableStateOf(false) }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var offlineSyncing by remember { mutableStateOf(false) }
    var showPasswordDialog by remember { mutableStateOf(false) }

    fun enableCameraNow() {
        if (cameraBusy) return
        cameraBusy = true
        cameraError = null
        scope.launch {
            when (val res = controller.enableCameraUpload()) {
                is ApiResult.Ok -> {
                    controller.showNotice(
                        if (res.value > 0) "Camera auto-upload on · uploading ${res.value}"
                        else "Camera auto-upload on",
                    )
                }
                is ApiResult.Err -> cameraError = res.message
            }
            cameraBusy = false
        }
    }

    val cameraPermLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
        if (grants.isNotEmpty() && grants.values.all { it }) {
            enableCameraNow()
        } else {
            cameraError = "Photo and video access is needed for camera auto-upload."
        }
    }

    fun startCameraEnable() {
        val missing = CameraUploader.neededPermissions().filter {
            context.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isEmpty()) enableCameraNow() else cameraPermLauncher.launch(missing.toTypedArray())
    }

    fun loadTwoFactor() {
        twoFactorError = null
        scope.launch {
            when (val res = controller.loadTwoFactorStatus()) {
                is ApiResult.Ok -> twoFactor = res.value
                is ApiResult.Err -> twoFactorError = res.message
            }
        }
    }

    fun loadOverview() {
        overviewError = null
        scope.launch {
            when (val res = controller.loadStorageOverview()) {
                is ApiResult.Ok -> overview = res.value
                is ApiResult.Err -> overviewError = res.message
            }
        }
    }

    fun loadSessions() {
        sessionsError = null
        scope.launch {
            when (val res = controller.loadSessions()) {
                is ApiResult.Ok -> sessions = res.value
                is ApiResult.Err -> sessionsError = res.message
            }
        }
    }

    LaunchedEffect(Unit) {
        loadSessions()
        loadOverview()
        loadTwoFactor()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        DxTopBar(title = "Settings", onMenu = { controller.openDrawer() })
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    MonogramAvatar(session.me.user.displayName.ifBlank { session.me.user.email }, 44.dp)
                    Column(Modifier.weight(1f).padding(start = 12.dp)) {
                        Text(
                            session.me.user.displayName,
                            color = colors.text,
                            style = MaterialTheme.typography.titleMedium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            session.me.user.email,
                            color = colors.textMuted,
                            fontSize = 12.5.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    StatusPill(session.me.user.role.replaceFirstChar { it.uppercase() }, colors.accentStrong)
                }
                Spacer(Modifier.height(10.dp))
                Text(
                    session.origin,
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Password",
                        color = colors.textMuted,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    "Change the password you use to sign in (at least 8 characters). Other signed-in devices are signed out.",
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
                Spacer(Modifier.height(10.dp))
                PillButton(label = "Change password", onClick = { showPasswordDialog = true }, primary = true)
            }

            SettingsCard {
                Text("Storage", color = colors.textMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(8.dp))
                StorageMeter(used = session.storage.usedBytes, quota = session.storage.quotaBytes)
                Spacer(Modifier.height(10.dp))
                Row(Modifier.fillMaxWidth()) {
                    Text(
                        "${Format.bytes(session.storage.usedBytes)} used of ${Format.bytes(session.storage.quotaBytes)}",
                        color = colors.textSubtle,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        "${Format.bytes((session.storage.quotaBytes - session.storage.usedBytes).coerceAtLeast(0))} free",
                        color = colors.textSubtle,
                        fontSize = 12.sp,
                    )
                }
                Spacer(Modifier.height(10.dp))
                when {
                    overview == null && overviewError == null -> Text(
                        "Loading storage overview…",
                        color = colors.textSubtle,
                        fontSize = 12.sp,
                    )
                    overviewError != null -> Text(
                        overviewError!!,
                        color = colors.danger,
                        fontSize = 12.sp,
                    )
                    else -> overview?.let { data ->
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                "${data.fileCount} files · ${data.folderCount} folders · ${data.trashedCount} in trash",
                                color = colors.textSubtle,
                                fontSize = 12.sp,
                            )
                            Text(
                                "Trash ${Format.bytes(data.trashedBytes)} · older versions ${Format.bytes(data.versionsBytes)}",
                                color = colors.textSubtle,
                                fontSize = 12.sp,
                            )
                            if (data.disk.totalBytes > 0) {
                                Text(
                                    "Server disk ${Format.bytes(data.disk.freeBytes)} free of ${Format.bytes(data.disk.totalBytes)}",
                                    color = colors.textSubtle,
                                    fontSize = 12.sp,
                                )
                            }
                        }
                    }
                }
            }

            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Offline changes",
                        color = colors.textMuted,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    StatusPill(
                        if (controller.pendingOfflineCount > 0) "${controller.pendingOfflineCount} waiting" else "None",
                        if (controller.pendingOfflineCount > 0) colors.warning else colors.textSubtle,
                    )
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    if (controller.pendingOfflineCount > 0) {
                        "Changes made while offline (new folders, renames, moves, trash and stars) are queued and replayed in order when the server is reachable."
                    } else {
                        "When you are offline, folder creation, renames, moves, trash and stars are saved here and synced automatically once the connection returns."
                    },
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
                if (controller.pendingOfflineCount > 0) {
                    Spacer(Modifier.height(8.dp))
                    PillButton(
                        label = if (offlineSyncing) "Syncing…" else "Sync now",
                        enabled = !offlineSyncing,
                        primary = true,
                        onClick = {
                            if (offlineSyncing) return@PillButton
                            offlineSyncing = true
                            scope.launch {
                                controller.syncOfflineMutations()
                                offlineSyncing = false
                            }
                        },
                    )
                }
            }

            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Camera auto-upload",
                        color = colors.textMuted,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    StatusPill(
                        if (controller.cameraUploadEnabled) "On" else "Off",
                        if (controller.cameraUploadEnabled) colors.success else colors.textSubtle,
                    )
                }
                Spacer(Modifier.height(8.dp))
                if (cameraError != null) {
                    Text(cameraError!!, color = colors.danger, fontSize = 12.sp)
                    Spacer(Modifier.height(6.dp))
                }
                if (controller.cameraUploadEnabled) {
                    Text(
                        "New photos and videos added to this device are uploaded to My Drive / Camera Uploads. Background checks run about every 15 minutes; the app also checks while open.",
                        color = colors.textSubtle,
                        fontSize = 12.sp,
                        lineHeight = 17.sp,
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PillButton(
                            label = if (cameraBusy) "Checking…" else "Check now",
                            enabled = !cameraBusy,
                            primary = true,
                            onClick = {
                                if (cameraBusy) return@PillButton
                                cameraBusy = true
                                cameraError = null
                                scope.launch {
                                    when (val res = controller.scanCameraUploads()) {
                                        is ApiResult.Ok -> controller.showNotice(
                                            if (res.value > 0) "Uploading ${res.value} from camera" else "No new photos or videos",
                                        )
                                        is ApiResult.Err -> cameraError = res.message
                                    }
                                    cameraBusy = false
                                }
                            },
                        )
                        PillButton(
                            label = "Turn off",
                            enabled = !cameraBusy,
                            onClick = {
                                controller.disableCameraUpload()
                                cameraError = null
                                cameraBusy = false
                            },
                        )
                    }
                } else {
                    Text(
                        "Automatically upload new photos and videos from this device to a Camera Uploads folder in My Drive. Only media added after you turn it on is uploaded; Android allows background checks roughly every 15 minutes.",
                        color = colors.textSubtle,
                        fontSize = 12.sp,
                        lineHeight = 17.sp,
                    )
                    Spacer(Modifier.height(8.dp))
                    PillButton(
                        label = if (cameraBusy) "Turning on…" else "Turn on camera upload",
                        enabled = !cameraBusy,
                        primary = true,
                        onClick = { startCameraEnable() },
                    )
                }
            }

            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Two-factor authentication",
                        color = colors.textMuted,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    StatusPill(
                        when {
                            twoFactor?.enabled == true -> "On"
                            twoFactor?.pending == true -> "Pending"
                            else -> "Off"
                        },
                        if (twoFactor?.enabled == true) colors.success else colors.textSubtle,
                    )
                }
                Spacer(Modifier.height(8.dp))
                if (twoFactorError != null) {
                    Text(twoFactorError!!, color = colors.danger, fontSize = 12.sp)
                    Spacer(Modifier.height(6.dp))
                }
                when {
                    twoFactor == null -> Text("Checking two-factor status…", color = colors.textSubtle, fontSize = 12.sp)
                    twoFactor?.enabled == true -> {
                        Text(
                            "Two-factor authentication is on. To turn it off, confirm your password and a current authenticator or recovery code.",
                            color = colors.textSubtle,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                        )
                        Spacer(Modifier.height(8.dp))
                        DxTextField(
                            value = disablePassword,
                            onValueChange = { disablePassword = it },
                            label = "Password",
                            enabled = !twoFactorBusy,
                            keyboardType = KeyboardType.Password,
                            visualTransformation = PasswordVisualTransformation(),
                        )
                        Spacer(Modifier.height(6.dp))
                        DxTextField(
                            value = disableCode,
                            onValueChange = { disableCode = it },
                            label = "Authenticator or recovery code",
                            enabled = !twoFactorBusy,
                        )
                        Spacer(Modifier.height(8.dp))
                        PillButton(
                            label = if (twoFactorBusy) "Disabling…" else "Disable 2FA",
                            enabled = !twoFactorBusy && disablePassword.isNotBlank() && disableCode.isNotBlank(),
                            onClick = {
                                if (twoFactorBusy) return@PillButton
                                twoFactorBusy = true
                                twoFactorError = null
                                scope.launch {
                                    when (val res = controller.disableTwoFactor(disablePassword, disableCode.trim())) {
                                        is ApiResult.Ok -> {
                                            twoFactor = TwoFactorStatus(enabled = false, pending = false)
                                            setupData = null
                                            disablePassword = ""
                                            disableCode = ""
                                            enableCode = ""
                                            controller.showNotice("Two-factor authentication disabled")
                                        }
                                        is ApiResult.Err -> twoFactorError = res.message
                                    }
                                    twoFactorBusy = false
                                }
                            },
                        )
                    }
                    setupData != null -> {
                        val setup = setupData!!
                        Text(
                            "1. Add this key to your authenticator app (or open the setup link on your phone):",
                            color = colors.textSubtle,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                        )
                        Spacer(Modifier.height(4.dp))
                        SelectionContainer {
                            Column {
                                Text(setup.secret, color = colors.text, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                                if (setup.otpauthUrl.isNotBlank()) {
                                    Text(setup.otpauthUrl, color = colors.accentStrong, fontSize = 10.5.sp, lineHeight = 14.sp)
                                }
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "2. Save these one-time recovery codes somewhere safe (shown once):",
                            color = colors.textSubtle,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                        )
                        Spacer(Modifier.height(4.dp))
                        SelectionContainer {
                            Text(
                                setup.recoveryCodes.joinToString("   "),
                                color = colors.text,
                                fontSize = 12.5.sp,
                                lineHeight = 18.sp,
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        DxTextField(
                            value = enableCode,
                            onValueChange = { enableCode = it.filter(Char::isDigit).take(6) },
                            label = "3. Enter a 6-digit code from the app",
                            enabled = !twoFactorBusy,
                            keyboardType = KeyboardType.Number,
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PillButton(
                                label = if (twoFactorBusy) "Enabling…" else "Enable 2FA",
                                enabled = !twoFactorBusy && enableCode.length == 6,
                                primary = true,
                                onClick = {
                                    if (twoFactorBusy) return@PillButton
                                    twoFactorBusy = true
                                    twoFactorError = null
                                    scope.launch {
                                        when (val res = controller.enableTwoFactor(enableCode)) {
                                            is ApiResult.Ok -> {
                                                twoFactor = TwoFactorStatus(enabled = true, pending = false)
                                                setupData = null
                                                enableCode = ""
                                                controller.showNotice("Two-factor authentication enabled")
                                            }
                                            is ApiResult.Err -> twoFactorError = res.message
                                        }
                                        twoFactorBusy = false
                                    }
                                },
                            )
                            PillButton(
                                label = "Cancel",
                                enabled = !twoFactorBusy,
                                onClick = {
                                    setupData = null
                                    enableCode = ""
                                    twoFactorError = null
                                },
                            )
                        }
                    }
                    else -> {
                        Text(
                            if (twoFactor?.pending == true) {
                                "A setup is in progress. Restart setup to get a fresh key and recovery codes."
                            } else {
                                "Require a 6-digit code from an authenticator app whenever you sign in with your password."
                            },
                            color = colors.textSubtle,
                            fontSize = 12.sp,
                            lineHeight = 17.sp,
                        )
                        Spacer(Modifier.height(8.dp))
                        PillButton(
                            label = when {
                                twoFactorBusy -> "Preparing…"
                                twoFactor?.pending == true -> "Restart setup"
                                else -> "Set up two-factor"
                            },
                            enabled = !twoFactorBusy,
                            onClick = {
                                if (twoFactorBusy) return@PillButton
                                twoFactorBusy = true
                                twoFactorError = null
                                scope.launch {
                                    when (val res = controller.setupTwoFactor()) {
                                        is ApiResult.Ok -> {
                                            setupData = res.value
                                            twoFactor = TwoFactorStatus(enabled = false, pending = true)
                                            enableCode = ""
                                        }
                                        is ApiResult.Err -> twoFactorError = res.message
                                    }
                                    twoFactorBusy = false
                                }
                            },
                        )
                    }
                }
            }

            SettingsCard {
                Text("Appearance", color = colors.textMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(4.dp))
                Text(
                    "System follows your device. Paper is the warm light theme; Carbon is the dark carbon-paper theme with the same acid-lime signal.",
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        ThemeMode.SYSTEM to "System",
                        ThemeMode.LIGHT to "Paper",
                        ThemeMode.DARK to "Carbon",
                    ).forEach { (mode, label) ->
                        PillButton(
                            label = label,
                            onClick = { controller.updateThemeMode(mode) },
                            primary = controller.themeMode == mode,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    Spacer(Modifier.height(10.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Material You accent", color = colors.text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                "Use your wallpaper colour for the lime accent; paper and ink stay Paper Signal.",
                                color = colors.textSubtle, fontSize = 12.sp, lineHeight = 17.sp,
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        PillButton(
                            label = if (controller.dynamicAccent) "On" else "Off",
                            onClick = { controller.updateDynamicAccent(!controller.dynamicAccent) },
                            primary = controller.dynamicAccent,
                        )
                    }
                }
            }

            SettingsCard {
                Text("App passwords & WebDAV", color = colors.textMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(8.dp))
                Text(
                    "Create app passwords for WebDAV mounts (Finder, Explorer, rclone at ${session.origin}/dav/) and REST API scripts.",
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
                Spacer(Modifier.height(10.dp))
                PillButton(label = "App passwords", onClick = { controller.openAppPasswords() }, primary = true)
            }

            if (session.me.user.role == "admin") {
                SettingsCard {
                    Text("Administration", color = colors.textMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Create users, disable accounts and set quotas for this server.",
                        color = colors.textSubtle,
                        fontSize = 12.sp,
                    )
                    Spacer(Modifier.height(10.dp))
                    PillButton(label = "Users & quotas", onClick = { controller.openAdmin() }, primary = true)
                }
            }

            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Signed-in devices",
                        color = colors.textMuted,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { loadSessions() }) {
                        Text("Refresh", color = colors.accentStrong, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                when {
                    sessions == null && sessionsError == null -> Text(
                        "Loading sessions…",
                        color = colors.textSubtle,
                        fontSize = 12.5.sp,
                        modifier = Modifier.padding(vertical = 6.dp),
                    )
                    sessionsError != null -> Text(
                        sessionsError!!,
                        color = colors.danger,
                        fontSize = 12.5.sp,
                        modifier = Modifier.padding(vertical = 6.dp),
                    )
                    else -> sessions.orEmpty().forEach { item ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    item.deviceName?.takeIf { it.isNotBlank() }
                                        ?: if (item.kind == "browser") "Browser session" else "Android device",
                                    color = colors.text,
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    "${item.kind} · last used ${Format.dateTime(item.lastUsedAt)}" +
                                        if (item.current) " · this device" else "",
                                    color = colors.textSubtle,
                                    fontSize = 11.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            if (item.current) {
                                StatusPill("Current", colors.success)
                            } else {
                                TextButton(
                                    onClick = {
                                        if (busyId != null) return@TextButton
                                        busyId = item.id
                                        scope.launch {
                                            when (val res = controller.revokeSession(item.id)) {
                                                is ApiResult.Ok -> {
                                                    controller.showNotice("Session revoked")
                                                    loadSessions()
                                                }
                                                is ApiResult.Err -> sessionsError = res.message
                                            }
                                            busyId = null
                                        }
                                    },
                                    enabled = busyId != item.id,
                                ) {
                                    Text(
                                        if (busyId == item.id) "Revoking…" else "Revoke",
                                        color = colors.danger,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            SettingsCard {
                Text(
                    "DriveX for Android ${BuildConfig.VERSION_NAME}",
                    color = colors.textMuted,
                    fontSize = 12.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    "Native Kotlin/Compose client · talks to your DriveX server's /api/v1 with a revocable device token.",
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
            }

            DangerButton(
                label = "Sign out",
                onClick = { controller.signOut() },
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(20.dp))
        }
        if (showPasswordDialog) {
            ChangePasswordDialog(controller) { showPasswordDialog = false }
        }
    }
}

@Composable
private fun ChangePasswordDialog(controller: DriveXController, onDismiss: () -> Unit) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (busy) return
        error = null
        if (next.length < 8) {
            error = "Password must be at least 8 characters."
            return
        }
        if (next != confirm) {
            error = "The two new passwords do not match."
            return
        }
        scope.launch {
            busy = true
            when (val res = controller.changePassword(current, next)) {
                is ApiResult.Ok -> {
                    busy = false
                    controller.showNotice("Password updated. Other devices were signed out.")
                    onDismiss()
                }
                is ApiResult.Err -> {
                    busy = false
                    error = res.message
                }
            }
        }
    }

    DxDialog(
        title = "Change password",
        onDismiss = { if (!busy) onDismiss() },
        confirmLabel = if (busy) "Updating…" else "Update password",
        onConfirm = { submit() },
        confirmEnabled = current.isNotBlank() && next.length >= 8 && confirm.isNotBlank() && !busy,
    ) {
        DxTextField(
            value = current,
            onValueChange = { current = it },
            label = "Current password",
            enabled = !busy,
            keyboardType = KeyboardType.Password,
            visualTransformation = PasswordVisualTransformation(),
        )
        DxTextField(
            value = next,
            onValueChange = { next = it },
            label = "New password",
            enabled = !busy,
            keyboardType = KeyboardType.Password,
            visualTransformation = PasswordVisualTransformation(),
        )
        DxTextField(
            value = confirm,
            onValueChange = { confirm = it },
            label = "Confirm new password",
            enabled = !busy,
            keyboardType = KeyboardType.Password,
            visualTransformation = PasswordVisualTransformation(),
        )
        if (error != null) {
            Text(error!!, color = colors.danger, fontSize = 12.5.sp)
        }
    }
}
