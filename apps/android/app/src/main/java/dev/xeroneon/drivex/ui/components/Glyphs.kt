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
import dev.xeroneon.drivex.ui.theme.LocalDx

/**
 * DriveX cloud mark: the rounded accent-gradient plate + white cloud from
 * docs/icon-concepts/generate.py (same geometry as the adaptive icon + web logo).
 */
@Composable
fun LogoMark(size: Dp, modifier: Modifier = Modifier) {
    Canvas(modifier.size(size)) {
        val s = this.size.width / 32f
        val plate = Brush.linearGradient(
            colors = listOf(Color(0xFFA5ABFB), Color(0xFF6366F1), Color(0xFF4F46E5)),
            start = Offset(3f * s, 2f * s),
            end = Offset(29f * s, 31f * s),
        )
        drawRoundRect(
            brush = plate,
            topLeft = Offset(1f * s, 1f * s),
            size = Size(30f * s, 30f * s),
            cornerRadius = CornerRadius(9f * s, 9f * s),
        )
        drawRoundRect(
            color = Color.White.copy(alpha = 0.28f),
            topLeft = Offset(1.6f * s, 1.6f * s),
            size = Size(28.8f * s, 28.8f * s),
            cornerRadius = CornerRadius(8.4f * s, 8.4f * s),
            style = Stroke(width = 1.2f * s),
        )
        val cloud = Brush.verticalGradient(
            colors = listOf(Color.White, Color(0xFFE2E5FF)),
            startY = 7f * s,
            endY = 25f * s,
        )
        val k = 22f / 48f
        fun x(v: Float) = (16f + (v - 54f) * k) * s
        fun y(v: Float) = (16f + (v - 49.5f) * k) * s
        drawRoundRect(
            brush = cloud,
            topLeft = Offset(x(30f), y(48f)),
            size = Size(48f * k * s, 20f * k * s),
            cornerRadius = CornerRadius(10f * k * s, 10f * k * s),
        )
        drawCircle(brush = cloud, radius = 15f * k * s, center = Offset(x(61f), y(46f)))
        drawCircle(brush = cloud, radius = 10.5f * k * s, center = Offset(x(43.5f), y(51f)))
    }
}

fun categoryColor(category: FileCategory, dark: Boolean): Color = when (category) {
    FileCategory.FOLDER -> if (dark) Color(0xFF818CF8) else Color(0xFF4F46E5)
    FileCategory.IMAGE -> if (dark) Color(0xFF38BDF8) else Color(0xFF0284C7)
    FileCategory.PDF -> if (dark) Color(0xFFF87171) else Color(0xFFDC2626)
    FileCategory.DOC -> if (dark) Color(0xFF60A5FA) else Color(0xFF2563EB)
    FileCategory.SHEET -> if (dark) Color(0xFF34D399) else Color(0xFF059669)
    FileCategory.SLIDE -> if (dark) Color(0xFFFB923C) else Color(0xFFEA580C)
    FileCategory.TEXT -> if (dark) Color(0xFFA5B4FC) else Color(0xFF4338CA)
    FileCategory.CODE -> if (dark) Color(0xFFC084FC) else Color(0xFF7E22CE)
    FileCategory.AUDIO -> if (dark) Color(0xFFF472B6) else Color(0xFFDB2777)
    FileCategory.VIDEO -> if (dark) Color(0xFFFB7185) else Color(0xFFE11D48)
    FileCategory.ARCHIVE -> if (dark) Color(0xFFFBBF24) else Color(0xFFB45309)
    FileCategory.OTHER -> if (dark) Color(0xFFA5A5B4) else Color(0xFF52525B)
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

/** Category-tinted tile with a short badge (PDF, XLS, IMG, …). */
@Composable
fun FileBadge(visual: FileVisual, size: Dp, modifier: Modifier = Modifier) {
    val colors = LocalDx.current
    val tint = categoryColor(visual.category, colors.dark)
    val shape = RoundedCornerShape(size * 0.26f)
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(tint.copy(alpha = 0.15f))
            .border(1.dp, tint.copy(alpha = 0.30f), shape),
        contentAlignment = Alignment.Center,
    ) {
        if (visual.category == FileCategory.FOLDER) {
            FolderGlyph(modifier = Modifier.size(size * 0.56f), tint = tint)
        } else {
            Text(
                text = visual.badge,
                color = tint,
                fontWeight = FontWeight.Bold,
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
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "${dev.xeroneon.drivex.domain.Format.bytes(used)} of ${dev.xeroneon.drivex.domain.Format.bytes(quota)}",
                color = colors.textSubtle,
                fontSize = 11.5.sp,
            )
        }
        Box(
            modifier = Modifier
                .padding(top = 6.dp)
                .fillMaxWidth()
                .height(5.dp)
                .clip(CircleShape)
                .background(colors.surfaceHover),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(fraction)
                    .height(5.dp)
                    .clip(CircleShape)
                    .background(Brush.linearGradient(listOf(Color(0xFF818CF8), Color(0xFF6366F1), Color(0xFF4F46E5)))),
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
    val shape = RoundedCornerShape(12.dp)
    val bg = if (primary) colors.accentFill else colors.surfaceRaised
    val fg = if (primary) colors.onAccent else colors.text
    Row(
        modifier = modifier
            .clip(shape)
            .background(if (enabled) bg else bg.copy(alpha = 0.45f))
            .then(
                if (primary) Modifier else Modifier.border(1.dp, colors.borderStrong, shape),
            )
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leading != null) {
            leading()
        }
        Text(
            text = label,
            color = if (enabled) fg else fg.copy(alpha = 0.6f),
            fontSize = 13.5.sp,
            fontWeight = FontWeight.SemiBold,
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
    Box(
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(LocalDx.current.accentFill),
        contentAlignment = Alignment.Center,
    ) {
        Text(initials, color = Color.White, fontWeight = FontWeight.Bold, fontSize = (size.value * 0.34f).sp)
    }
}

/** Small status pill (offline / syncing / notice). */
@Composable
fun StatusPill(text: String, tint: Color, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(999.dp))
            .background(tint.copy(alpha = 0.14f))
            .border(1.dp, tint.copy(alpha = 0.30f), RoundedCornerShape(999.dp))
            .padding(horizontal = 10.dp, vertical = 5.dp),
    ) {
        Text(text, color = tint, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
