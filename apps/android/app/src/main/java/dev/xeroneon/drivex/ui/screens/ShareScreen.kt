package dev.xeroneon.drivex.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import dev.xeroneon.drivex.data.ApiResult
import dev.xeroneon.drivex.data.GrantSummary
import dev.xeroneon.drivex.data.GrantsData
import dev.xeroneon.drivex.data.LinkGrantSummary
import dev.xeroneon.drivex.data.NodeSummary
import dev.xeroneon.drivex.domain.ShareRules
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.components.ConfirmDialog
import dev.xeroneon.drivex.ui.components.DxTextField
import dev.xeroneon.drivex.ui.components.DxTopBar
import dev.xeroneon.drivex.ui.components.PillButton
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField
import kotlinx.coroutines.launch

private val SHARE_ROLES = listOf("viewer" to "Viewer", "commenter" to "Commenter", "editor" to "Editor")

private fun roleTitle(role: String): String = ShareRules.roleLabel(role)

@Composable
private fun RoleChips(selected: String, onSelect: (String) -> Unit) {
    val colors = LocalDx.current
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        SHARE_ROLES.forEach { (value, label) ->
            val active = valuesMatch(selected, value)
            Text(
                label,
                color = if (active) colors.accentStrong else colors.textMuted,
                fontSize = 12.sp,
                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(if (active) colors.accentSoft else colors.card)
                    .border(1.dp, if (active) colors.accentStrong else colors.border, RoundedCornerShape(999.dp))
                    .clickable { onSelect(value) }
                    .padding(horizontal = 10.dp, vertical = 6.dp),
            )
        }
    }
}

private fun valuesMatch(selected: String, value: String): Boolean = selected == value

private fun grantLabel(grant: GrantSummary): String =
    if (grant.granteeType == "group") grant.groupName ?: "Group" else grant.displayName ?: grant.email ?: "User"

@Composable
fun ShareScreen(controller: DriveXController, node: NodeSummary) {
    val colors = LocalDx.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var data by remember { mutableStateOf<GrantsData?>(null) }
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    var email by remember { mutableStateOf("") }
    var role by remember { mutableStateOf("viewer") }
    var grantError by remember { mutableStateOf<String?>(null) }

    var linkRole by remember { mutableStateOf("viewer") }
    var allowDownload by remember { mutableStateOf(true) }
    var allowComments by remember { mutableStateOf(false) }
    var expiresDays by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var removePassword by remember { mutableStateOf(false) }
    var linkError by remember { mutableStateOf<String?>(null) }
    var confirmRevoke by remember { mutableStateOf(false) }

    fun applyData(next: GrantsData) {
        data = next
        next.link?.let { link ->
            linkRole = link.role
            allowDownload = link.allowDownload
            allowComments = link.allowComments
            expiresDays = remainingDays(link)
        }
    }

    fun load() {
        if (loading) return
        loading = true
        error = null
        scope.launch {
            when (val res = controller.loadGrants(node.id)) {
                is ApiResult.Ok -> applyData(res.value)
                is ApiResult.Err -> error = res.message
            }
            loading = false
        }
    }

    LaunchedEffect(node.id) { load() }

    fun copyLink(url: String) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("DriveX link", url))
        controller.showNotice("Link copied")
    }

    fun openLink(url: String) {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        }.onFailure { controller.showNotice("No browser available to open the link") }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .dxField(colors)
            .statusBarsPadding(),
    ) {
        DxTopBar(title = "Share", onBack = { controller.back() })
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                node.name,
                color = colors.text,
                fontWeight = FontWeight.SemiBold,
                fontSize = 15.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (error != null) {
                Text(error!!, color = colors.danger, fontSize = 12.5.sp)
                PillButton(label = "Try again", onClick = { load() })
            }
            if (loading && data == null) {
                Text("Loading sharing settings…", color = colors.textSubtle, fontSize = 12.5.sp)
            }

            data?.let { grants ->
                SectionCard("People with access") {
                    val people = grants.grants.filter { it.granteeType != "link" }
                    if (people.isEmpty()) {
                        Text(
                            "Only you have access right now.",
                            color = colors.textSubtle,
                            fontSize = 12.sp,
                        )
                    } else {
                        people.forEach { grant ->
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        grantLabel(grant),
                                        color = colors.text,
                                        fontSize = 13.sp,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        if (grant.granteeType == "group") {
                                            "Group · ${grant.memberCount ?: 0} member${if ((grant.memberCount ?: 0) == 1) "" else "s"}"
                                        } else {
                                            grant.email ?: ""
                                        },
                                        color = colors.textSubtle,
                                        fontSize = 11.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Text(
                                    roleTitle(grant.role),
                                    color = colors.accentStrong,
                                    fontSize = 11.5.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                TextButton(
                                    enabled = !busy,
                                    onClick = {
                                        busy = true
                                        scope.launch {
                                            when (val res = controller.removeGrant(node.id, grant.id)) {
                                                is ApiResult.Ok -> {
                                                    controller.showNotice("Access removed")
                                                    load()
                                                }
                                                is ApiResult.Err -> grantError = res.message
                                            }
                                            busy = false
                                        }
                                    },
                                ) {
                                    Text("Remove", color = colors.danger, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    DxTextField(
                        value = email,
                        onValueChange = { email = it },
                        label = "Share with email",
                        enabled = !busy,
                    )
                    Spacer(Modifier.height(8.dp))
                    RoleChips(selected = role, onSelect = { role = it })
                    Spacer(Modifier.height(8.dp))
                    PillButton(
                        label = if (busy) "Sharing…" else "Share",
                        primary = true,
                        enabled = !busy && email.isNotBlank(),
                        onClick = {
                            grantError = null
                            busy = true
                            scope.launch {
                                when (val res = controller.addGrant(node.id, email, role)) {
                                    is ApiResult.Ok -> {
                                        controller.showNotice("Shared with ${email.trim()}")
                                        email = ""
                                        applyData(res.value)
                                    }
                                    is ApiResult.Err -> grantError = res.message
                                }
                                busy = false
                            }
                        },
                    )
                    grantError?.let {
                        Spacer(Modifier.height(6.dp))
                        Text(it, color = colors.danger, fontSize = 12.sp)
                    }
                }

                SectionCard("Link sharing") {
                    val link = grants.link
                    if (link != null) {
                        Text(
                            "Anyone with the link",
                            color = colors.accentStrong,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            link.url,
                            color = colors.text,
                            fontSize = 12.sp,
                            maxLines = 3,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Spacer(Modifier.height(6.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PillButton(label = "Copy", onClick = { copyLink(link.url) })
                            PillButton(label = "Open", onClick = { openLink(link.url) })
                        }
                        Spacer(Modifier.height(10.dp))
                    } else {
                        Text(
                            "No link yet. Create one to share this item with anyone.",
                            color = colors.textSubtle,
                            fontSize = 12.sp,
                        )
                        Spacer(Modifier.height(8.dp))
                    }
                    Text("Anyone with the link can", color = colors.textMuted, fontSize = 12.sp)
                    Spacer(Modifier.height(6.dp))
                    RoleChips(selected = linkRole, onSelect = { linkRole = it })
                    Spacer(Modifier.height(8.dp))
                    ToggleRow("Allow downloads", allowDownload) { allowDownload = !allowDownload }
                    Spacer(Modifier.height(4.dp))
                    ToggleRow("Allow visitors to read comments", allowComments) { allowComments = !allowComments }
                    Spacer(Modifier.height(6.dp))
                    DxTextField(
                        value = expiresDays,
                        onValueChange = { input ->
                            expiresDays = input.filter { it.isDigit() }.take(4)
                        },
                        label = "Expires in days (optional)",
                        enabled = !busy,
                    )
                    if (link?.requiresPassword == true) {
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "This link requires a password.",
                            color = colors.textSubtle,
                            fontSize = 12.sp,
                        )
                        ToggleRow("Remove password", removePassword) { removePassword = !removePassword }
                    }
                    Spacer(Modifier.height(6.dp))
                    DxTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = if (link?.requiresPassword == true) "New password (optional)" else "Password (optional)",
                        enabled = !busy && !removePassword,
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PillButton(
                            label = when {
                                busy -> "Saving…"
                                link != null -> "Save link settings"
                                else -> "Create link"
                            },
                            primary = true,
                            enabled = !busy,
                            onClick = {
                                linkError = null
                                val days = expiresDays.toIntOrNull()
                                val newPassword = password.trim().takeIf { it.isNotEmpty() }
                                busy = true
                                scope.launch {
                                    when (
                                        val res = controller.saveLink(
                                            nodeId = node.id,
                                            role = linkRole,
                                            allowDownload = allowDownload,
                                            allowComments = allowComments,
                                            expiresInDays = days,
                                            password = newPassword,
                                            clearPassword = removePassword,
                                            expiresAtExplicit = true,
                                        )
                                    ) {
                                        is ApiResult.Ok -> {
                                            controller.showNotice(if (link != null) "Link settings saved" else "Link created")
                                            password = ""
                                            removePassword = false
                                            applyData(res.value)
                                        }
                                        is ApiResult.Err -> linkError = res.message
                                    }
                                    busy = false
                                }
                            },
                        )
                        if (link != null) {
                            PillButton(
                                label = "Revoke link",
                                enabled = !busy,
                                onClick = { confirmRevoke = true },
                            )
                        }
                    }
                    linkError?.let {
                        Spacer(Modifier.height(6.dp))
                        Text(it, color = colors.danger, fontSize = 12.sp)
                    }
                }
            }
            Spacer(Modifier.height(20.dp))
        }
    }

    if (confirmRevoke) {
        ConfirmDialog(
            title = "Revoke link?",
            body = "The public link for “${node.name}” will stop working immediately.",
            confirmLabel = "Revoke link",
            onDismiss = { confirmRevoke = false },
            onConfirm = {
                when (val res = controller.revokeLink(node.id)) {
                    is ApiResult.Ok -> {
                        controller.showNotice("Link revoked")
                        load()
                        ApiResult.Ok(Unit)
                    }
                    is ApiResult.Err -> res
                }
            },
        )
    }
}

private fun remainingDays(link: LinkGrantSummary): String =
    ShareRules.remainingDays(link.expiresAt)

@Composable
private fun ToggleRow(label: String, checked: Boolean, onToggle: () -> Unit) {
    val colors = LocalDx.current
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(0.dp))
            .clickable(onClick = onToggle)
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            if (checked) "☑" else "☐",
            color = if (checked) colors.accentStrong else colors.textSubtle,
            fontSize = 15.sp,
            modifier = Modifier.padding(end = 8.dp),
        )
        Text(label, color = colors.text, fontSize = 12.5.sp)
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
