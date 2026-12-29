package dev.xeroneon.drivex.ui.theme

import androidx.compose.foundation.shape.CutCornerShape
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.R

@Immutable
data class DxColors(
    val dark: Boolean,
    val bg: Color,
    val surface: Color,
    val surfaceRaised: Color,
    val surfaceHover: Color,
    val card: Color,
    val border: Color,
    val borderStrong: Color,
    val borderFocus: Color,
    val text: Color,
    val textMuted: Color,
    val textSubtle: Color,
    val accent: Color,
    val accentStrong: Color,
    val accentSoft: Color,
    val accentFill: Color,
    val onAccent: Color,
    val danger: Color,
    val dangerSoft: Color,
    val success: Color,
    val warning: Color,
    val inputBg: Color,
    val overlay: Color,
)

/** Paper Signal — Graphic Realism (same family as MailX): warm paper, carbon ink, acid lime. */
val DxPaper = Color(0xFFF0EFE8)
val DxPaperHi = Color(0xFFFBFAF4)
val DxPaperDim = Color(0xFFE6E3D7)
val DxInk = Color(0xFF0A0B09)
val DxLime = Color(0xFFC8FF14)

/** Die-cut chamfer used on slabs, tickets and form cards. */
val DxCut = CutCornerShape(topStart = 0.dp, topEnd = 14.dp, bottomEnd = 0.dp, bottomStart = 14.dp)
val DxCutSmall = CutCornerShape(topStart = 0.dp, topEnd = 9.dp, bottomEnd = 0.dp, bottomStart = 9.dp)

val DxBlueLine = DxColors(
    dark = false,
    bg = DxPaper,
    surface = DxPaperHi,
    surfaceRaised = DxPaperDim,
    surfaceHover = Color(0xFFDDD9CB),
    card = DxPaperHi,
    border = Color(0x2E0A0B09),
    borderStrong = Color(0x660A0B09),
    borderFocus = DxInk,
    text = DxInk,
    textMuted = Color(0xFF43463E),
    textSubtle = Color(0xFF6E7168),
    accent = DxInk,
    accentStrong = DxInk,
    accentSoft = DxLime,
    accentFill = DxInk,
    onAccent = DxLime,
    danger = Color(0xFFC92F1C),
    dangerSoft = Color(0xFFF6DCD4),
    success = Color(0xFF3D6B2E),
    warning = Color(0xFFB45309),
    inputBg = DxPaperHi,
    overlay = Color(0x700A0B09),
)

val DxDark = DxBlueLine
val DxLight = DxBlueLine

val LocalDx = staticCompositionLocalOf { DxBlueLine }

enum class ThemeMode(val pref: String) {
    SYSTEM("system"),
    LIGHT("light"),
    DARK("dark");

    companion object {
        fun fromPref(value: String?): ThemeMode = entries.firstOrNull { it.pref == value } ?: SYSTEM
    }
}

val DxFont = FontFamily(
    Font(R.font.archivo, FontWeight.Normal),
    Font(R.font.archivo, FontWeight.Medium),
    Font(R.font.archivo, FontWeight.SemiBold),
    Font(R.font.archivo, FontWeight.Bold),
)

val DxDisplay = FontFamily(
    Font(R.font.archivo, FontWeight.Bold),
)

val DxNumber = FontFamily(Font(R.font.anton))

val DxMono = FontFamily(
    Font(R.font.plex_mono_regular, FontWeight.Normal),
    Font(R.font.plex_mono_medium, FontWeight.Medium),
    Font(R.font.plex_mono_semibold, FontWeight.SemiBold),
)

@Composable
fun DriveXTheme(mode: ThemeMode, content: @Composable () -> Unit) {
    // Paper Signal is one fixed scheme; `mode` is accepted for call-site compatibility.
    val colors = DxBlueLine
    val scheme = lightColorScheme(
        primary = colors.accent,
        onPrimary = colors.onAccent,
        primaryContainer = colors.accentSoft,
        onPrimaryContainer = colors.text,
        background = colors.bg,
        onBackground = colors.text,
        surface = colors.surface,
        onSurface = colors.text,
        surfaceVariant = colors.surfaceRaised,
        onSurfaceVariant = colors.textMuted,
        outline = colors.borderStrong,
        outlineVariant = colors.border,
        error = colors.danger,
        onError = Color(0xFFFBFAF4),
        surfaceContainer = colors.surface,
        surfaceContainerLow = colors.surface,
        surfaceContainerLowest = colors.bg,
        surfaceContainerHigh = colors.surfaceRaised,
        surfaceContainerHighest = colors.surfaceHover,
    )
    val typography = Typography(
        headlineLarge = TextStyle(fontFamily = DxDisplay, fontWeight = FontWeight.Bold, fontSize = 32.sp, letterSpacing = (-1.0).sp),
        headlineMedium = TextStyle(fontFamily = DxDisplay, fontWeight = FontWeight.Bold, fontSize = 26.sp, letterSpacing = (-0.8).sp),
        titleLarge = TextStyle(fontFamily = DxDisplay, fontWeight = FontWeight.Bold, fontSize = 22.sp, letterSpacing = (-0.5).sp),
        titleMedium = TextStyle(fontFamily = DxDisplay, fontWeight = FontWeight.Bold, fontSize = 18.sp, letterSpacing = (-0.3).sp),
        titleSmall = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp),
        bodyLarge = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 22.sp),
        bodyMedium = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Normal, fontSize = 13.5.sp, lineHeight = 20.sp),
        bodySmall = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 17.sp),
        labelLarge = TextStyle(fontFamily = DxMono, fontWeight = FontWeight.SemiBold, fontSize = 11.sp, letterSpacing = 0.4.sp),
        labelMedium = TextStyle(fontFamily = DxMono, fontWeight = FontWeight.Medium, fontSize = 10.sp, letterSpacing = 0.4.sp),
        labelSmall = TextStyle(fontFamily = DxMono, fontWeight = FontWeight.Medium, fontSize = 9.sp, letterSpacing = 0.5.sp),
    )
    CompositionLocalProvider(LocalDx provides colors) {
        MaterialTheme(colorScheme = scheme, typography = typography) {
            CompositionLocalProvider(
                LocalTextStyle provides TextStyle(fontFamily = DxFont, fontSize = 14.sp, color = colors.text),
                content = content,
            )
        }
    }
}
