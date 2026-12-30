package dev.xeroneon.drivex.ui.theme

import android.content.Context
import android.os.Build
import androidx.compose.foundation.shape.CutCornerShape
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.xeroneon.drivex.R
import kotlin.math.pow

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
val DxLimeDefault = Color(0xFFC8FF14)
private val DxLimeState = mutableStateOf(DxLimeDefault)
/** Signal lime, or the Material You wallpaper accent when the switch is on. */
val DxLime: Color get() = DxLimeState.value
internal fun setDxAccent(color: Color) {
    if (DxLimeState.value != color) DxLimeState.value = color
}

/** Die-cut chamfer used on slabs, tickets and form cards. */
val DxCut = CutCornerShape(topStart = 0.dp, topEnd = 14.dp, bottomEnd = 0.dp, bottomStart = 14.dp)
val DxCutSmall = CutCornerShape(topStart = 0.dp, topEnd = 9.dp, bottomEnd = 0.dp, bottomStart = 9.dp)

val DxPaperSignal = DxColors(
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

/** Paper Signal — Carbon (dark): warm carbon paper, paper ink, full lime signal. */
val DxCarbon = DxColors(
    dark = true,
    bg = Color(0xFF11120E),
    surface = Color(0xFF1A1C16),
    surfaceRaised = Color(0xFF20231B),
    surfaceHover = Color(0xFF22251C),
    card = Color(0xFF1A1C16),
    border = Color(0x29F2F0E7),
    borderStrong = Color(0x57F2F0E7),
    borderFocus = DxLime,
    text = Color(0xFFF2F0E7),
    textMuted = Color(0xC7F2F0E7),
    textSubtle = Color(0xA3F2F0E7),
    accent = DxLime,
    accentStrong = DxLime,
    accentSoft = Color(0x29C8FF14),
    accentFill = DxLime,
    onAccent = DxInk,
    danger = Color(0xFFFF8A7D),
    dangerSoft = Color(0x29FF6A3D),
    success = Color(0xFFB9F06A),
    warning = Color(0xFFFFC857),
    inputBg = Color(0xFF191B15),
    overlay = Color(0xA6000000),
)

// Legacy aliases kept for existing call sites.
val DxBlueLine = DxPaperSignal
val DxDark = DxCarbon
val DxLight = DxPaperSignal

val LocalDx = staticCompositionLocalOf { DxPaperSignal }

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

private fun materialYouAccent(context: Context): Color {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return DxLimeDefault
    val seed = dynamicLightColorScheme(context).primary
    val hsv = FloatArray(3)
    android.graphics.Color.colorToHSV(
        android.graphics.Color.rgb(
            (seed.red * 255f).toInt().coerceIn(0, 255),
            (seed.green * 255f).toInt().coerceIn(0, 255),
            (seed.blue * 255f).toInt().coerceIn(0, 255),
        ),
        hsv,
    )
    val hue = hsv[0]
    val sat = hsv[1].coerceIn(0.55f, 0.90f)
    val base = Color(android.graphics.Color.HSVToColor(floatArrayOf(hue, sat * 100f, 96f)))
    fun lum(c: Color): Float {
        fun ch(v: Float): Float = if (v <= 0.03928f) v / 12.92f else ((v + 0.055f) / 1.055f).pow(2.4f)
        return 0.2126f * ch(c.red) + 0.7152f * ch(c.green) + 0.0722f * ch(c.blue)
    }
    var accent = base
    var mix = 0f
    while (lum(accent) < 0.30f && mix < 1f) {
        mix = (mix + 0.04f).coerceAtMost(1f)
        accent = Color(
            base.red + (DxPaperHi.red - base.red) * mix,
            base.green + (DxPaperHi.green - base.green) * mix,
            base.blue + (DxPaperHi.blue - base.blue) * mix,
            1f,
        )
    }
    return accent
}

@Composable
fun DriveXTheme(mode: ThemeMode, dynamicAccent: Boolean = true, content: @Composable () -> Unit) {
    val dark = when (mode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val context = LocalContext.current
    val accent = remember(dynamicAccent) {
        if (dynamicAccent && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) materialYouAccent(context) else DxLimeDefault
    }
    SideEffect { setDxAccent(accent) }
    val colors = if (dark) {
        DxCarbon.copy(borderFocus = accent, accent = accent, accentStrong = accent, accentSoft = accent.copy(alpha = 0.16f), accentFill = accent, onAccent = DxInk)
    } else {
        DxPaperSignal.copy(accentSoft = accent, onAccent = accent)
    }
    val scheme = if (dark) darkColorScheme(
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
        onError = Color(0xFF0A0B09),
        surfaceContainer = colors.surface,
        surfaceContainerLow = colors.surface,
        surfaceContainerLowest = colors.bg,
        surfaceContainerHigh = colors.surfaceRaised,
        surfaceContainerHighest = colors.surfaceHover,
    ) else lightColorScheme(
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
