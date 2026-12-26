package dev.xeroneon.drivex.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.domain.Screen
import dev.xeroneon.drivex.ui.DriveXController
import dev.xeroneon.drivex.ui.theme.LocalDx

enum class DriveFilter { ALL, RECENT, STARRED, SHARED, TRASH }

/**
 * My Drive filter options (mirrors the web filter tabs). These replace the
 * former sidebar destinations for Recent, Starred, Shared with me and Trash.
 */
@Composable
fun DriveFilterRow(controller: DriveXController, active: DriveFilter) {
    val scroll = rememberScrollState()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(scroll)
            .padding(horizontal = 16.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        FilterPill("All files", active == DriveFilter.ALL) { controller.drawerNavigate(null) }
        FilterPill("Recent", active == DriveFilter.RECENT) { controller.drawerNavigate(Screen.Recent) }
        FilterPill("Starred", active == DriveFilter.STARRED) { controller.drawerNavigate(Screen.Starred) }
        FilterPill("Shared with me", active == DriveFilter.SHARED) { controller.drawerNavigate(Screen.Shared) }
        FilterPill("Trash", active == DriveFilter.TRASH) { controller.drawerNavigate(Screen.Trash) }
    }
}

@Composable
private fun FilterPill(label: String, selected: Boolean, onClick: () -> Unit) {
    val colors = LocalDx.current
    val shape = RoundedCornerShape(999.dp)
    Text(
        text = label,
        color = if (selected) colors.text else colors.textMuted,
        fontSize = 12.5.sp,
        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
        maxLines = 1,
        modifier = Modifier
            .clip(shape)
            .background(if (selected) colors.accentSoft else colors.card)
            .border(1.dp, if (selected) colors.accentStrong else colors.border, shape)
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 7.dp),
    )
}
