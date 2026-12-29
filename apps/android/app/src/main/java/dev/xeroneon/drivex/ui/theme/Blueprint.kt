package dev.xeroneon.drivex.ui.theme

import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.unit.dp

/**
 * Paper Signal field: warm paper with the acid-lime ink wedge bleeding off the
 * top-right corner (same geometry as the web `body::before` wedge). Replaces
 * plain `Modifier.background(colors.bg)` on full-screen roots.
 */
fun Modifier.dxField(colors: DxColors, wedge: Boolean = true): Modifier = drawBehind {
    drawRect(colors.bg)
    val w = size.width
    val h = size.height
    val left = w * 1.12f - w * 0.68f
    val top = -0.12f * h
    val ww = 0.68f * w
    val hh = 1.04f * h
    fun px(u: Float) = left + u * ww
    fun py(v: Float) = top + v * hh
    if (!wedge) return@drawBehind
    val wedgePath = Path().apply {
        moveTo(px(0.52f), py(0f))
        lineTo(px(1f), py(0f))
        lineTo(px(1f), py(1f))
        lineTo(px(0.18f), py(1f))
        lineTo(px(0.30f), py(0.74f))
        lineTo(px(0.08f), py(0.52f))
        lineTo(px(0.42f), py(0.34f))
        close()
    }
    if (colors.dark) {
        // In Carbon, keep the full-strength lime wedge in the content field, starting below
        // the top bar/actions so warm-paper icons never sit directly on bright lime.
        clipRect(top = 150.dp.toPx()) {
            drawPath(wedgePath, DxLime)
        }
    } else {
        drawPath(wedgePath, DxLime)
    }
}
