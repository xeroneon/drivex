package dev.xeroneon.drivex.ui.components

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.domain.Format
import dev.xeroneon.drivex.domain.Screen
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.theme.DxCutSmall
import dev.xeroneon.drivex.ui.theme.DxDisplay
import dev.xeroneon.drivex.ui.theme.LocalDx
import dev.xeroneon.drivex.ui.theme.dxField

/**
 * Sidebar navigation drawer mirroring the web app's sidebar: My Drive, Recent, Starred,
 * Shared with me, Trash, Admin (admins only), storage summary and Settings.
 */
@Composable
fun DriveXDrawer(controller: DriveXController) {
    val colors = LocalDx.current
    val session = controller.session ?: return
    val current = controller.nav?.current
    val isAdmin = session.me.user.role == "admin"

    ModalDrawerSheet(
        drawerContainerColor = colors.bg,
        drawerContentColor = colors.text,
        modifier = Modifier.width(304.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .dxField(colors, wedge = !colors.dark)
                .statusBarsPadding()
                .navigationBarsPadding()
                .padding(horizontal = 10.dp),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 10.dp, top = 14.dp, bottom = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                LogoMark(size = 26.dp)
                Spacer(Modifier.width(9.dp))
                Column {
                    Text(
                        "DRIVEX",
                        color = colors.text,
                        fontFamily = DxDisplay,
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.1.sp,
                    )
                    Text(
                        "YOUR FILES, YOUR SERVER",
                        color = colors.textMuted,
                        fontSize = 9.sp,
                        letterSpacing = 0.6.sp,
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                MonogramAvatar(session.me.user.displayName.ifBlank { session.me.user.email }, 38.dp)
                Column(Modifier.weight(1f).padding(start = 10.dp)) {
                    Text(
                        session.me.user.displayName.ifBlank { session.me.user.email },
                        color = colors.text,
                        style = MaterialTheme.typography.titleSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        session.me.user.email,
                        color = colors.textSubtle,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Spacer(Modifier.height(6.dp))
            HorizontalDivider(color = colors.border)
            Spacer(Modifier.height(8.dp))

            Column(verticalArrangement = Arrangement.spacedBy(2.dp), modifier = Modifier.weight(1f)) {
                DrawerItem(
                    label = "My Drive",
                    selected = current is Screen.Folder,
                    onClick = { controller.drawerNavigate(null) },
                    icon = { tint -> FolderGlyph(modifier = Modifier.size(20.dp), tint = tint) },
                )
                val personalRoot = session.me.drives.firstOrNull { it.kind == "personal" }?.rootNodeId
                session.me.drives.filter { it.rootNodeId != personalRoot }.forEach { drive ->
                    DrawerItem(
                        label = if (drive.kind == "mount") "${drive.name} (read-only)" else drive.name,
                        selected = false,
                        onClick = { controller.openFolder(drive.rootNodeId) },
                        icon = { tint ->
                            if (drive.kind == "shared") {
                                Icon(Icons.Default.Share, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
                            } else {
                                FolderGlyph(modifier = Modifier.size(20.dp), tint = tint)
                            }
                        },
                    )
                }
                DrawerItem(
                    label = "Local files",
                    selected = current == Screen.Local,
                    onClick = { controller.drawerNavigate(Screen.Local) },
                    icon = { tint -> DeviceGlyph(modifier = Modifier.size(20.dp), tint = tint) },
                )
                DrawerItem(
                    label = "Recent",
                    selected = current == Screen.Recent,
                    onClick = { controller.drawerNavigate(Screen.Recent) },
                    icon = { tint -> Icon(Icons.Default.DateRange, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp)) },
                )
                DrawerItem(
                    label = "Starred",
                    selected = current == Screen.Starred,
                    onClick = { controller.drawerNavigate(Screen.Starred) },
                    icon = { tint -> Icon(Icons.Default.Star, contentDescription = null, tint = tint, modifier = Modifier.size(19.dp)) },
                )
                DrawerItem(
                    label = "Shared with me",
                    selected = current == Screen.Shared,
                    onClick = { controller.drawerNavigate(Screen.Shared) },
                    icon = { tint -> Icon(Icons.Default.Share, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp)) },
                )
                DrawerItem(
                    label = "Trash",
                    selected = current == Screen.Trash,
                    onClick = { controller.drawerNavigate(Screen.Trash) },
                    icon = { tint -> Icon(Icons.Default.Delete, contentDescription = null, tint = tint, modifier = Modifier.size(19.dp)) },
                )
                Spacer(Modifier.height(6.dp))
                HorizontalDivider(color = colors.border)
                Spacer(Modifier.height(8.dp))
                DrawerItem(
                    label = "Ask DriveX",
                    selected = current == Screen.Ask,
                    onClick = { controller.drawerNavigate(Screen.Ask) },
                    icon = { tint -> SparkleGlyph(modifier = Modifier.size(20.dp), tint = tint) },
                )
                DrawerItem(
                    label = "Notifications",
                    selected = current == Screen.Notifications,
                    onClick = { controller.drawerNavigate(Screen.Notifications) },
                    badge = controller.unreadNotifications,
                    icon = { tint -> Icon(Icons.Default.Notifications, contentDescription = null, tint = tint, modifier = Modifier.size(19.dp)) },
                )
                if (isAdmin) {
                    DrawerItem(
                        label = "Users & quotas",
                        selected = current == Screen.Admin,
                        onClick = { controller.drawerNavigate(Screen.Admin) },
                        icon = { tint -> Icon(Icons.Default.Lock, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp)) },
                    )
                }
            }

            HorizontalDivider(color = colors.border)
            Spacer(Modifier.height(10.dp))
            StorageSummary(
                used = session.storage.usedBytes,
                quota = session.storage.quotaBytes,
            )
            Spacer(Modifier.height(6.dp))
            DrawerItem(
                label = "Settings",
                selected = current == Screen.Settings,
                onClick = { controller.drawerNavigate(Screen.Settings) },
                icon = { tint -> Icon(Icons.Default.Settings, contentDescription = null, tint = tint, modifier = Modifier.size(19.dp)) },
            )
            Spacer(Modifier.height(8.dp))
        }
    }
}

@Composable
private fun DrawerItem(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    icon: @Composable (Color) -> Unit,
    badge: Int = 0,
) {
    val colors = LocalDx.current
    val shape = DxCutSmall
    val contentColor = if (selected) colors.onAccent else colors.textMuted
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(if (selected) colors.accent else Color.Transparent)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        icon(contentColor)
        Spacer(Modifier.width(12.dp))
        Text(
            label,
            color = if (selected) colors.onAccent else colors.text,
            fontSize = 14.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (badge > 0) {
            Text(
                if (badge > 99) "99+" else badge.toString(),
                color = if (selected) colors.accent else colors.onAccent,
                fontFamily = dev.xeroneon.drivex.ui.theme.DxMono,
                fontSize = 9.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier
                    .clip(RoundedCornerShape(0.dp))
                    .background(if (selected) colors.onAccent else colors.accentFill)
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            )
        }
    }
}

@Composable
private fun StorageSummary(used: Long, quota: Long) {
    val colors = LocalDx.current
    val fraction = if (quota > 0) (used.toDouble() / quota.toDouble()).coerceIn(0.0, 1.0).toFloat() else 0f
    Column(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Storage", color = colors.textSubtle, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
            Spacer(Modifier.weight(1f))
            Text(
                "${Format.bytes(used)} of ${Format.bytes(quota)}",
                color = colors.textSubtle,
                fontSize = 11.sp,
            )
        }
        Spacer(Modifier.height(6.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(4.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(colors.surfaceHover),
        ) {
            if (fraction > 0f) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth(fraction)
                        .height(4.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(colors.accentFill),
                ) {}
            }
        }
    }
}

