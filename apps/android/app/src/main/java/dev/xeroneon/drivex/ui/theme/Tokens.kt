package dev.xeroneon.drivex.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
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

val DxDark = DxColors(
    dark = true,
    bg = Color(0xFF09090D),
    surface = Color(0xFF101017),
    surfaceRaised = Color(0xFF15151E),
    surfaceHover = Color(0xFF1B1B26),
    card = Color(0xFF13131C),
    border = Color(0x14FFFFFF),
    borderStrong = Color(0x24FFFFFF),
    borderFocus = Color(0xA6818CF8),
    text = Color(0xFFF4F4F6),
    textMuted = Color(0xFFA5A5B4),
    textSubtle = Color(0xFF8B8B9A),
    accent = Color(0xFF6366F1),
    accentStrong = Color(0xFF818CF8),
    accentSoft = Color(0x296366F1),
    accentFill = Color(0xFF5B5EE6),
    onAccent = Color(0xFFFFFFFF),
    danger = Color(0xFFF87171),
    dangerSoft = Color(0x1FF87171),
    success = Color(0xFF34D399),
    warning = Color(0xFFFBBF24),
    inputBg = Color(0xB80A0A0F),
    overlay = Color(0x9E030306),
)

val DxLight = DxColors(
    dark = false,
    bg = Color(0xFFF7F7FA),
    surface = Color(0xFFFFFFFF),
    surfaceRaised = Color(0xFFFFFFFF),
    surfaceHover = Color(0xFFF1F1F5),
    card = Color(0xFFFCFCFE),
    border = Color(0x160F0F1E),
    borderStrong = Color(0x290F0F1E),
    borderFocus = Color(0x8C4F46E5),
    text = Color(0xFF111115),
    textMuted = Color(0xFF55555F),
    textSubtle = Color(0xFF6B6B76),
    accent = Color(0xFF4F46E5),
    accentStrong = Color(0xFF4F46E5),
    accentSoft = Color(0x174F46E5),
    accentFill = Color(0xFF4F46E5),
    onAccent = Color(0xFFFFFFFF),
    danger = Color(0xFFDC2626),
    dangerSoft = Color(0x12DC2626),
    success = Color(0xFF059669),
    warning = Color(0xFFB45309),
    inputBg = Color(0xFFFFFFFF),
    overlay = Color(0x5C11111E),
)

val LocalDx = staticCompositionLocalOf { DxDark }

enum class ThemeMode(val pref: String) {
    SYSTEM("system"),
    LIGHT("light"),
    DARK("dark");

    companion object {
        fun fromPref(value: String?): ThemeMode = entries.firstOrNull { it.pref == value } ?: SYSTEM
    }
}

val DxFont = FontFamily(
    Font(R.font.inter_regular, FontWeight.Normal),
    Font(R.font.inter_medium, FontWeight.Medium),
    Font(R.font.inter_semibold, FontWeight.SemiBold),
    Font(R.font.inter_bold, FontWeight.Bold),
)

@Composable
fun DriveXTheme(mode: ThemeMode, content: @Composable () -> Unit) {
    val dark = when (mode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }
    val colors = if (dark) DxDark else DxLight
    val scheme = if (dark) {
        darkColorScheme(
            primary = colors.accentStrong,
            onPrimary = Color(0xFF0A0A12),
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
            onError = Color(0xFF1F0A0A),
            surfaceContainer = colors.surface,
            surfaceContainerLow = colors.surface,
            surfaceContainerLowest = colors.bg,
            surfaceContainerHigh = colors.surfaceRaised,
            surfaceContainerHighest = colors.surfaceHover,
        )
    } else {
        lightColorScheme(
            primary = colors.accent,
            onPrimary = Color.White,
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
            onError = Color.White,
            surfaceContainer = colors.surface,
            surfaceContainerLow = colors.surface,
            surfaceContainerLowest = colors.bg,
            surfaceContainerHigh = colors.surfaceRaised,
            surfaceContainerHighest = colors.surfaceHover,
        )
    }
    val typography = Typography(
        headlineLarge = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Bold, fontSize = 28.sp, letterSpacing = (-0.5).sp),
        headlineMedium = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Bold, fontSize = 22.sp, letterSpacing = (-0.3).sp),
        titleLarge = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.SemiBold, fontSize = 19.sp, letterSpacing = (-0.2).sp),
        titleMedium = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.SemiBold, fontSize = 15.5.sp),
        titleSmall = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp),
        bodyLarge = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 22.sp),
        bodyMedium = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Normal, fontSize = 13.5.sp, lineHeight = 20.sp),
        bodySmall = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Normal, fontSize = 12.sp, lineHeight = 17.sp),
        labelLarge = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.SemiBold, fontSize = 13.5.sp),
        labelMedium = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Medium, fontSize = 12.sp),
        labelSmall = TextStyle(fontFamily = DxFont, fontWeight = FontWeight.Medium, fontSize = 11.sp),
    )
    CompositionLocalProvider(LocalDx provides colors) {
        MaterialTheme(colorScheme = scheme, typography = typography, content = content)
    }
}
