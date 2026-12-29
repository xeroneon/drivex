package dev.xeroneon.drivex.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.ApiTokenSummary
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.DxDialog
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.LoadingBox
import dev.xeroneon.drivex.ui.components.MessageState
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.components.SettingsCard
import dev.xeroneon.drivex.ui.components.StatusPill
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

/** App passwords for WebDAV mounts and REST API scripts (M6). */
@Composable
fun AppPasswordsScreen(controller: DriveXController) {
    val colors = LocalDx.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val session = controller.session ?: return

    var tokens by remember { mutableStateOf<List<ApiTokenSummary>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(false) }
    var busyId by remember { mutableStateOf<String?>(null) }
    var createOpen by remember { mutableStateOf(false) }
    var createName by remember { mutableStateOf("") }
    var webdavScope by remember { mutableStateOf(true) }
    var apiScope by remember { mutableStateOf(true) }
    var createError by remember { mutableStateOf<String?>(null) }
    var creating by remember { mutableStateOf(false) }
    var createdSecret by remember { mutableStateOf<String?>(null) }

    fun copy(text: String, label: String) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
        controller.showNotice("Copied to clipboard")
    }

    fun load() {
        if (loading) return
        loading = true
        error = null
        scope.launch {
            when (val res = controller.loadApiTokens()) {
                is ApiResult.Ok -> tokens = res.value
                is ApiResult.Err -> error = res.message
            }
            loading = false
        }
    }

    LaunchedEffect(Unit) { load() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        DxTopBar(
            title = "App passwords",
            onBack = { controller.back() },
            actions = {
                IconButton(onClick = { load() }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = colors.textMuted)
                }
            },
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SettingsCard {
                Text("WebDAV mount", color = colors.textMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(8.dp))
                Text(
                    session.origin.trimEnd('/') + "/dav/",
                    color = colors.text,
                    fontFamily = FontFamily.Monospace,
                    fontSize = 12.5.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(colors.inputBg, RoundedCornerShape(0.dp))
                        .padding(10.dp),
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "Username: ${session.me.user.email}\nPassword: an app password with the WebDAV scope.\nUse it in Finder, Explorer or rclone.",
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PillButton(
                        label = "Copy URL",
                        onClick = { copy(session.origin.trimEnd('/') + "/dav/", "DriveX WebDAV URL") },
                    )
                }
            }

            SettingsCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Your app passwords", color = colors.textMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                        Text(
                            "Each token is shown once at creation; revoking stops access immediately.",
                            color = colors.textSubtle,
                            fontSize = 11.5.sp,
                            lineHeight = 16.sp,
                        )
                    }
                    TextButton(onClick = {
                        createName = ""
                        webdavScope = true
                        apiScope = true
                        createError = null
                        createOpen = true
                    }) {
                        Text("New", color = colors.accentStrong, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Spacer(Modifier.height(8.dp))
                when {
                    tokens == null && error == null -> LoadingBox("Loading app passwords…")
                    error != null && tokens == null -> MessageState(
                        title = "Couldn't load app passwords",
                        body = error!!,
                        action = { PillButton(label = "Try again", onClick = { load() }) },
                    )
                    tokens.orEmpty().isEmpty() -> Text(
                        "No app passwords yet. Create one for WebDAV or scripts.",
                        color = colors.textSubtle,
                        fontSize = 12.5.sp,
                        modifier = Modifier.padding(vertical = 6.dp),
                    )
                    else -> tokens.orEmpty().forEach { token ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    token.name,
                                    color = colors.text,
                                    fontSize = 13.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    token.scopes.joinToString(" · ") { scopeLabel(it) } +
                                        (token.lastUsedAt?.let { " · used ${Format.dateTime(it)}" } ?: " · never used"),
                                    color = colors.textSubtle,
                                    fontSize = 11.5.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            TextButton(
                                enabled = busyId != token.id,
                                onClick = {
                                    if (busyId != null) return@TextButton
                                    busyId = token.id
                                    scope.launch {
                                        when (val res = controller.revokeApiToken(token.id)) {
                                            is ApiResult.Ok -> {
                                                controller.showNotice("App password revoked")
                                                load()
                                            }
                                            is ApiResult.Err -> error = res.message
                                        }
                                        busyId = null
                                    }
                                },
                            ) {
                                Text(
                                    if (busyId == token.id) "Revoking…" else "Revoke",
                                    color = colors.danger,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }
            }

            SettingsCard {
                Text("REST API", color = colors.textMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(6.dp))
                Text(
                    "Use an app password with the REST API scope as a Bearer token: " +
                        "curl -H 'Authorization: Bearer dx_…' ${session.origin.trimEnd('/')}/api/v1/auth/me\n\n" +
                        "Interactive API reference: ${session.origin.trimEnd('/')}/api/v1/docs",
                    color = colors.textSubtle,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                )
            }
            Spacer(Modifier.height(20.dp))
        }
    }

    if (createOpen) {
        DxDialog(
            title = "New app password",
            onDismiss = { if (!creating) createOpen = false },
            confirmLabel = if (creating) "Creating…" else "Create",
            confirmEnabled = createName.isNotBlank() && (webdavScope || apiScope) && !creating,
            onConfirm = {
                if (creating) return@DxDialog
                val selected = buildList {
                    if (webdavScope) add("webdav")
                    if (apiScope) add("api")
                }
                if (selected.isEmpty()) {
                    createError = "Choose at least one scope."
                    return@DxDialog
                }
                creating = true
                createError = null
                scope.launch {
                    when (val res = controller.createApiToken(createName.trim(), selected)) {
                        is ApiResult.Ok -> {
                            creating = false
                            createOpen = false
                            createdSecret = res.value.token
                            load()
                        }
                        is ApiResult.Err -> {
                            creating = false
                            createError = res.message
                        }
                    }
                }
            },
        ) {
            DxTextField(
                value = createName,
                onValueChange = { createName = it },
                label = "Name (e.g. rclone on laptop)",
                enabled = !creating,
            )
            Text("Scopes", color = colors.textMuted, fontSize = 12.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PillButton(
                    label = "WebDAV",
                    primary = webdavScope,
                    enabled = !creating,
                    onClick = { webdavScope = !webdavScope },
                    modifier = Modifier.weight(1f),
                )
                PillButton(
                    label = "REST API",
                    primary = apiScope,
                    enabled = !creating,
                    onClick = { apiScope = !apiScope },
                    modifier = Modifier.weight(1f),
                )
            }
            if (createError != null) {
                Text(createError!!, color = colors.danger, fontSize = 12.5.sp)
            }
        }
    }

    val secret = createdSecret
    if (secret != null) {
        DxDialog(
            title = "App password created",
            onDismiss = { createdSecret = null },
            confirmLabel = "Copy password",
            dismissLabel = "Done",
            onConfirm = {
                copy(secret, "DriveX app password")
                createdSecret = null
            },
        ) {
            Text(
                "Copy this password now. It will not be shown again.",
                color = colors.textMuted,
                fontSize = 12.5.sp,
            )
            Text(
                secret,
                color = colors.text,
                fontFamily = FontFamily.Monospace,
                fontSize = 12.5.sp,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(colors.inputBg, RoundedCornerShape(0.dp))
                    .border(1.dp, colors.border, RoundedCornerShape(0.dp))
                    .padding(10.dp),
            )
        }
    }
}

private fun scopeLabel(scope: String): String = when (scope) {
    "webdav" -> "WebDAV"
    "api" -> "REST API"
    else -> scope
}
