package dev.xeroneon.drivex.ui.theme

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Path

/**
 * Paper Signal field: warm paper with the acid-lime ink wedge bleeding off the
 * top-right corner (same geometry as the web `body::before` wedge). Replaces
 * plain `Modifier.background(colors.bg)` on full-screen roots.
 */
fun Modifier.dxField(colors: DxColors): Modifier = drawBehind {
    drawRect(colors.bg)
    val w = size.width
    val h = size.height
    val left = w * 1.12f - w * 0.68f
    val top = -0.12f * h
    val ww = 0.68f * w
    val hh = 1.04f * h
    fun px(u: Float) = left + u * ww
    fun py(v: Float) = top + v * hh
    val wedge = Path().apply {
        moveTo(px(0.52f), py(0f))
        lineTo(px(1f), py(0f))
        lineTo(px(1f), py(1f))
        lineTo(px(0.18f), py(1f))
        lineTo(px(0.30f), py(0.74f))
        lineTo(px(0.08f), py(0.52f))
        lineTo(px(0.42f), py(0.34f))
        close()
    }
    drawPath(wedge, DxLime)
}
