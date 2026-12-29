package dev.xeroneon.drivex.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.domain.FileCategory
import dev.xeroneon.drivex.domain.FileVisual
import dev.xeroneon.drivex.ui.theme.DxCutSmall
import dev.xeroneon.drivex.ui.theme.DxDisplay
import dev.xeroneon.drivex.ui.theme.DxMono
import dev.xeroneon.drivex.ui.theme.LocalDx

/**
 * The DriveX Paper Signal mark (same geometry as docs/icon-concepts/generate.py):
 * warm paper, lime ink wedge, carbon-ink chamfered slab, paper sheet stack and a
 * lime index tab. Same family as MailX Paper Signal.
 */
@Composable
fun LogoMark(size: Dp, modifier: Modifier = Modifier) {
    Canvas(modifier.size(size).clip(RoundedCornerShape(size * 0.2f))) {
        val u = this.size.width / 108f
        val k = 0.93f
        fun g(x: Float, y: Float) = Offset((54f + (x - 54f) * k) * u, (54f + (y - 54f) * k) * u)
        drawRect(Color(0xFFF0EFE8))
        val wedge = Path().apply { moveTo(108f * u, 0f); lineTo(108f * u, 108f * u); lineTo(0f, 108f * u); close() }
        drawPath(wedge, Color(0xFFC8FF14))
        val slab = Path().apply {
            val pts = listOf(40f to 26f, 68f to 26f, 82f to 40f, 82f to 68f, 68f to 82f, 40f to 82f, 26f to 68f, 26f to 40f)
            val first = g(pts[0].first, pts[0].second)
            moveTo(first.x, first.y)
            for ((x, y) in pts.drop(1)) { val p = g(x, y); lineTo(p.x, p.y) }
            close()
        }
        drawPath(slab, Color(0xFF0A0B09))
        // Back sheet (outline)
        val bs = g(45f, 35f)
        drawRoundRect(
            color = Color(0xFFFBFAF4).copy(alpha = 0.85f),
            topLeft = bs,
            size = Size(25f * k * u, 28f * k * u),
            cornerRadius = CornerRadius(1.4f * k * u, 1.4f * k * u),
            style = Stroke(width = 2.4f * k * u),
        )
        // Lime index tab with ink stroke
        val tb = g(57f, 32f)
        drawRoundRect(
            color = Color(0xFFC8FF14),
            topLeft = tb,
            size = Size(10f * k * u, 8f * k * u),
            cornerRadius = CornerRadius(1f * k * u, 1f * k * u),
        )
        drawRoundRect(
            color = Color(0xFF0A0B09),
            topLeft = tb,
            size = Size(10f * k * u, 8f * k * u),
            cornerRadius = CornerRadius(1f * k * u, 1f * k * u),
            style = Stroke(width = 1.2f * k * u),
        )
        // Front sheet
        val fs = g(39f, 41f)
        drawRoundRect(
            color = Color(0xFFFBFAF4),
            topLeft = fs,
            size = Size(25f * k * u, 29f * k * u),
            cornerRadius = CornerRadius(1.4f * k * u, 1.4f * k * u),
        )
        // Ink lines
        val l1 = g(44f, 48f)
        drawRect(Color(0xFF0A0B09), topLeft = l1, size = Size(15f * k * u, 2.4f * k * u))
        val l2 = g(44f, 53f)
        drawRect(Color(0xFF0A0B09).copy(alpha = 0.72f), topLeft = l2, size = Size(10f * k * u, 2.2f * k * u))
    }
}

fun categoryColor(category: FileCategory, dark: Boolean): Color = if (dark) when (category) {
    FileCategory.FOLDER -> Color(0xFFC8FF14)
    FileCategory.IMAGE -> Color(0xFF263C45)
    FileCategory.PDF -> Color(0xFF4A2A22)
    FileCategory.DOC -> Color(0xFF2A314A)
    FileCategory.SHEET -> Color(0xFF2A3D25)
    FileCategory.SLIDE -> Color(0xFF4A3E24)
    FileCategory.TEXT -> Color(0xFF2E3028)
    FileCategory.CODE -> Color(0xFF3A2D4A)
    FileCategory.AUDIO -> Color(0xFF472B37)
    FileCategory.VIDEO -> Color(0xFF4A3226)
    FileCategory.ARCHIVE -> Color(0xFF443A24)
    FileCategory.OTHER -> Color(0xFF2A2C25)
} else when (category) {
    FileCategory.FOLDER -> Color(0xFFC8FF14)
    FileCategory.IMAGE -> Color(0xFFD9F2FB)
    FileCategory.PDF -> Color(0xFFF7D9CF)
    FileCategory.DOC -> Color(0xFFDDE4F8)
    FileCategory.SHEET -> Color(0xFFDDF0D2)
    FileCategory.SLIDE -> Color(0xFFF6E4C4)
    FileCategory.TEXT -> Color(0xFFE6E3D7)
    FileCategory.CODE -> Color(0xFFE5DBF7)
    FileCategory.AUDIO -> Color(0xFFF7DCE7)
    FileCategory.VIDEO -> Color(0xFFF7DDD0)
    FileCategory.ARCHIVE -> Color(0xFFEDE3C9)
    FileCategory.OTHER -> Color(0xFFE6E3D7)
}

@Composable
fun FolderGlyph(modifier: Modifier = Modifier, tint: Color = LocalDx.current.accentStrong) {
    Canvas(modifier.size(24.dp)) {
        val s = size.width / 24f
        val path = Path().apply {
            moveTo(3f * s, 7f * s)
            quadraticTo(3f * s, 5.2f * s, 4.8f * s, 5.2f * s)
            lineTo(9.2f * s, 5.2f * s)
            lineTo(11.4f * s, 7.6f * s)
            lineTo(19.2f * s, 7.6f * s)
            quadraticTo(21f * s, 7.6f * s, 21f * s, 9.4f * s)
            lineTo(21f * s, 17f * s)
            quadraticTo(21f * s, 18.8f * s, 19.2f * s, 18.8f * s)
            lineTo(4.8f * s, 18.8f * s)
            quadraticTo(3f * s, 18.8f * s, 3f * s, 17f * s)
            close()
        }
        drawPath(path, tint)
    }
}

/** Category-washed tile with an ink badge (PDF, XLS, IMG, …). */
@Composable
fun FileBadge(visual: FileVisual, size: Dp, modifier: Modifier = Modifier) {
    val colors = LocalDx.current
    val dark = colors.dark
    val wash = categoryColor(visual.category, dark)
    val isFolder = visual.category == FileCategory.FOLDER
    val fg = if (!dark || isFolder) Color(0xFF0A0B09) else colors.text
    val borderColor = if (!dark || isFolder) Color(0xFF0A0B09) else colors.borderStrong
    val shape = RoundedCornerShape(0.dp)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(wash)
            .border(1.dp, borderColor, shape),
        contentAlignment = Alignment.Center,
    ) {
        if (isFolder) {
            FolderGlyph(modifier = Modifier.size(size * 0.56f), tint = Color(0xFF0A0B09))
        } else {
            Text(
                text = visual.badge,
                color = fg,
                fontWeight = FontWeight.Bold,
                fontFamily = DxMono,
                fontSize = (size.value * 0.24f).sp,
                letterSpacing = 0.2.sp,
                maxLines = 1,
            )
        }
    }
}

@Composable
fun GridGlyph(modifier: Modifier = Modifier, tint: Color = LocalDx.current.textMuted) {
    Canvas(modifier.size(20.dp)) {
        val s = size.width / 20f
        val gap = 2.5f * s
        val cell = (size.width - gap) / 2f
        val r = CornerRadius(2.4f * s, 2.4f * s)
        for (row in 0..1) for (col in 0..1) {
            drawRoundRect(
                color = tint,
                topLeft = Offset(col * (cell + gap), row * (cell + gap)),
                size = Size(cell, cell),
                cornerRadius = r,
            )
        }
    }
}

@Composable
fun ListGlyph(modifier: Modifier = Modifier, tint: Color = LocalDx.current.textMuted) {
    Canvas(modifier.size(20.dp)) {
        val s = size.width / 20f
        val stroke = Stroke(width = 1.8f * s, cap = StrokeCap.Round)
        for (i in 0..2) {
            val y = (4f + i * 6f) * s
            drawLine(tint, Offset(7f * s, y), Offset(17f * s, y), strokeWidth = 1.8f * s, cap = StrokeCap.Round)
            drawCircle(tint, radius = 1.2f * s, center = Offset(3.3f * s, y))
        }
    }
}

@Composable
fun UploadGlyph(modifier: Modifier = Modifier, tint: Color = LocalDx.current.onAccent) {
    Canvas(modifier.size(18.dp)) {
        val s = size.width / 18f
        val stroke = 1.8f * s
        drawLine(tint, Offset(9f * s, 15f * s), Offset(9f * s, 3.5f * s), strokeWidth = stroke, cap = StrokeCap.Round)
        val path = Path().apply {
            moveTo(4.6f * s, 7.8f * s)
            lineTo(9f * s, 3.4f * s)
            lineTo(13.4f * s, 7.8f * s)
        }
        drawPath(path, tint, style = Stroke(width = stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
        val tray = Path().apply {
            moveTo(2.8f * s, 11.5f * s)
            lineTo(2.8f * s, 14f * s)
            quadraticTo(2.8f * s, 16f * s, 4.8f * s, 16f * s)
            lineTo(13.2f * s, 16f * s)
            quadraticTo(15.2f * s, 16f * s, 15.2f * s, 14f * s)
            lineTo(15.2f * s, 11.5f * s)
        }
        drawPath(tray, tint, style = Stroke(width = stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

@Composable
fun DxTopBar(
    title: String? = null,
    onBack: (() -> Unit)? = null,
    onMenu: (() -> Unit)? = null,
    actions: @Composable () -> Unit = {},
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onMenu != null) {
            IconButton(onClick = onMenu) {
                Icon(
                    Icons.Default.Menu,
                    contentDescription = "Open navigation",
                    tint = LocalDx.current.text,
                )
            }
        } else if (onBack != null) {
            IconButton(onClick = onBack) {
                Icon(
                    Icons.Default.ArrowBack,
                    contentDescription = "Back",
                    tint = LocalDx.current.text,
                )
            }
        }
        if (title != null) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                color = LocalDx.current.text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .weight(1f)
                    .padding(horizontal = 8.dp),
            )
        } else {
            Box(Modifier.weight(1f))
        }
        actions()
    }
}

@Composable
fun StorageMeter(used: Long, quota: Long, modifier: Modifier = Modifier) {
    val colors = LocalDx.current
    val fraction = if (quota > 0) (used.toDouble() / quota.toDouble()).coerceIn(0.0, 1.0).toFloat() else 0f
    Column(modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Storage",
                color = colors.textSubtle,
                fontFamily = DxMono,
                fontSize = 10.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "${dev.xeroneon.drivex.domain.Format.bytes(used)} of ${dev.xeroneon.drivex.domain.Format.bytes(quota)}",
                color = colors.textSubtle,
                fontFamily = DxMono,
                fontSize = 10.sp,
            )
        }
        Box(
            modifier = Modifier
                .padding(top = 6.dp)
                .fillMaxWidth()
                .height(5.dp)
                .clip(RoundedCornerShape(0.dp))
                .background(colors.surfaceHover),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction)
                    .height(5.dp)
                    .background(colors.accentFill),
            )
        }
    }
}

@Composable
fun PillButton(
    label: String,
    onClick: () -> Unit,
    primary: Boolean = false,
    enabled: Boolean = true,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
) {
    val colors = LocalDx.current
    val shape = DxCutSmall
    val bg = if (primary) colors.accentFill else colors.surface
    val fg = if (primary) colors.onAccent else colors.text
    Row(
        modifier = modifier
            .clip(shape)
            .background(if (enabled) bg else bg.copy(alpha = 0.45f))
            .then(
                if (primary) Modifier else Modifier.border(1.dp, colors.text, shape),
            )
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leading != null) {
            leading()
        }
        Text(
            text = label.uppercase(),
            color = if (enabled) fg else fg.copy(alpha = 0.55f),
            fontFamily = DxMono,
            fontSize = 9.5.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.8.sp,
            maxLines = 1,
            modifier = if (leading != null) Modifier.padding(start = 6.dp) else Modifier,
        )
    }
}

@Composable
fun MonogramAvatar(name: String, size: Dp = 40.dp) {
    val initials = name.trim().split(Regex("\\s+")).filter { it.isNotBlank() }.let { words ->
        if (words.size >= 2) "${words.first().first()}${words.last().first()}".uppercase()
        else (words.firstOrNull()?.take(1) ?: "?").uppercase()
    }
    val colors = LocalDx.current
    Box(
        modifier = Modifier
            .size(size)
            .clip(DxCutSmall)
            .background(colors.accentFill),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            initials,
            color = colors.onAccent,
            fontWeight = FontWeight.Bold,
            fontFamily = DxDisplay,
            fontSize = (size.value * 0.38f).sp,
        )
    }
}

/** Small status pill (offline / syncing / notice). */
@Composable
fun StatusPill(text: String, tint: Color, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .clip(DxCutSmall)
            .background(tint.copy(alpha = 0.12f))
            .border(1.dp, tint.copy(alpha = 0.55f), DxCutSmall)
            .padding(horizontal = 9.dp, vertical = 5.dp),
    ) {
        Text(
            text.uppercase(),
            color = tint,
            fontFamily = DxMono,
            fontSize = 8.5.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.6.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Adds a testTag-like semantics label without needing compose-ui-test. */
fun Modifier.describe(label: String): Modifier = semantics { contentDescription = label }

/** Eye / eye-off toggle used by the password field (24dp optical box). */
@Composable
fun EyeGlyph(visible: Boolean, tint: Color, modifier: Modifier = Modifier) {
    Canvas(modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(width = w * 0.09f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val eye = Path().apply {
            moveTo(w * 0.10f, h * 0.50f)
            cubicTo(w * 0.28f, h * 0.22f, w * 0.72f, h * 0.22f, w * 0.90f, h * 0.50f)
            cubicTo(w * 0.72f, h * 0.78f, w * 0.28f, h * 0.78f, w * 0.10f, h * 0.50f)
            close()
        }
        drawPath(eye, tint, style = stroke)
        drawCircle(tint, radius = w * 0.125f, center = Offset(w * 0.5f, h * 0.5f), style = stroke)
        if (!visible) {
            drawLine(
                tint,
                start = Offset(w * 0.16f, h * 0.84f),
                end = Offset(w * 0.84f, h * 0.16f),
                strokeWidth = w * 0.10f,
                cap = StrokeCap.Round,
            )
        }
    }
}

/** Small clock used for the Recent destination. */
@Composable
fun ClockGlyph(modifier: Modifier = Modifier, tint: Color = LocalDx.current.textMuted) {
    Canvas(modifier.size(20.dp)) {
        val stroke = Stroke(width = size.width * 0.09f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val r = size.width * 0.38f
        drawCircle(tint, radius = r, center = Offset(size.width / 2f, size.height / 2f), style = stroke)
        drawLine(tint, Offset(size.width * 0.5f, size.height * 0.5f), Offset(size.width * 0.5f, size.height * 0.28f), strokeWidth = size.width * 0.09f, cap = StrokeCap.Round)
        drawLine(tint, Offset(size.width * 0.5f, size.height * 0.5f), Offset(size.width * 0.66f, size.height * 0.58f), strokeWidth = size.width * 0.09f, cap = StrokeCap.Round)
    }
}

/** Phone/device outline for the Local files destination. */
@Composable
fun DeviceGlyph(modifier: Modifier = Modifier, tint: Color = LocalDx.current.textMuted) {
    Canvas(modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(width = w * 0.095f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawRoundRect(
            tint,
            topLeft = Offset(w * 0.24f, h * 0.08f),
            size = Size(w * 0.52f, h * 0.84f),
            cornerRadius = CornerRadius(w * 0.13f, w * 0.13f),
            style = stroke,
        )
        drawCircle(tint, radius = w * 0.045f, center = Offset(w * 0.5f, h * 0.78f))
    }
}

/** Copy / duplicate glyph (two overlapping rounded rectangles). */
@Composable
fun CopyGlyph(modifier: Modifier = Modifier, tint: Color = LocalDx.current.accentStrong) {
    Canvas(modifier.size(18.dp)) {
        val stroke = Stroke(width = size.width * 0.09f, cap = StrokeCap.Round, join = StrokeJoin.Round)
        val w = size.width
        val h = size.height
        drawRoundRect(
            tint,
            topLeft = Offset(w * 0.36f, h * 0.36f),
            size = Size(w * 0.52f, h * 0.52f),
            cornerRadius = CornerRadius(w * 0.10f, w * 0.10f),
            style = stroke,
        )
        val back = Path().apply {
            moveTo(w * 0.62f, h * 0.36f)
            lineTo(w * 0.62f, h * 0.16f)
            quadraticTo(w * 0.62f, h * 0.12f, w * 0.58f, h * 0.12f)
            lineTo(w * 0.16f, h * 0.12f)
            quadraticTo(w * 0.12f, h * 0.12f, w * 0.12f, h * 0.16f)
            lineTo(w * 0.12f, h * 0.58f)
            quadraticTo(w * 0.12f, h * 0.62f, w * 0.16f, h * 0.62f)
            lineTo(w * 0.36f, h * 0.62f)
        }
        drawPath(back, tint, style = stroke)
    }
}


@Composable
fun SparkleGlyph(modifier: Modifier = Modifier, tint: Color = LocalContentColor.current) {
    Canvas(modifier = modifier.size(20.dp)) {
        val s = size.minDimension / 24f
        val big = Path().apply {
            moveTo(10f * s, 2.5f * s)
            lineTo(12.2f * s, 8.4f * s)
            lineTo(18f * s, 10.5f * s)
            lineTo(12.2f * s, 12.6f * s)
            lineTo(10f * s, 18.5f * s)
            lineTo(7.8f * s, 12.6f * s)
            lineTo(2f * s, 10.5f * s)
            lineTo(7.8f * s, 8.4f * s)
            close()
        }
        drawPath(big, tint)
        val small = Path().apply {
            moveTo(18.5f * s, 14.5f * s)
            lineTo(19.4f * s, 16.9f * s)
            lineTo(21.5f * s, 17.8f * s)
            lineTo(19.4f * s, 18.7f * s)
            lineTo(18.5f * s, 21f * s)
            lineTo(17.6f * s, 18.7f * s)
            lineTo(15.5f * s, 17.8f * s)
            lineTo(17.6f * s, 16.9f * s)
            close()
        }
        drawPath(small, tint.copy(alpha = 0.75f))
    }
}
