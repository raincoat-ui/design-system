package io.github.raincoatui.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.painter.Painter
import io.github.raincoatui.tokens.ButtonSize
import io.github.raincoatui.tokens.ButtonVariant
import io.github.raincoatui.ui.LocalRaincoatTokens
import io.github.raincoatui.ui.toColor

// The close button of a Toast, a Dialog, and a Sheet: the same one in each.

/**
 * A small icon-only ghost Button with a cross.
 *
 * @param label What it does, such as "Close", for assistive technology.
 */
@Composable
internal fun CloseButton(label: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val color = LocalRaincoatTokens.current.button.ghost.fg
    RaincoatButton(
        icon = remember(color) { CloseCross(color.toColor()) },
        contentDescription = label,
        onClick = onClick,
        modifier = modifier,
        variant = ButtonVariant.Ghost,
        size = ButtonSize.Sm,
    )
}

/**
 * The cross of a close button, drawn here rather than taken from an icon set, with the stroke of
 * the Button's spinner. The Button tints it with its own color.
 */
internal class CloseCross(private val color: Color) : Painter() {
    override val intrinsicSize: Size = Size.Unspecified

    override fun DrawScope.onDraw() {
        val stroke = size.minDimension / 8
        val inset = size.minDimension / 4
        drawLine(color, Offset(inset, inset), Offset(size.width - inset, size.height - inset), stroke, StrokeCap.Round)
        drawLine(color, Offset(size.width - inset, inset), Offset(inset, size.height - inset), stroke, StrokeCap.Round)
    }

    companion object {
        /**
         * The space between the edge of the icon and its strokes, as a part of the icon's size:
         * they run from a quarter of it, less half their width.
         */
        const val INSET: Float = 1f / 4 - 1f / 16
    }
}
