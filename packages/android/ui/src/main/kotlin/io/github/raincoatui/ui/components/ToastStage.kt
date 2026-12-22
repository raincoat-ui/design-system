package io.github.raincoatui.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import io.github.raincoatui.tokens.RaincoatTokenSet
import io.github.raincoatui.ui.LocalRaincoatTokens

/**
 * What connects the toast hosts of a theme with its open dialogs and sheets, which are windows of
 * their own, over the screen. While one is open, the topmost of them draws the toasts of every
 * host, so that a toast is never behind it (RFC 0008, amended). The host keeps the queue and the
 * timer; only the place where the toast is drawn changes.
 *
 * [RaincoatTheme][io.github.raincoatui.ui.RaincoatTheme] provides one, which the themes inside it
 * share. Without a theme there is none, and a host always draws its toasts in its own place.
 */
@Stable
internal class ToastStage {
    /** The dialogs and sheets that are open, the topmost last. One that is leaving is not. */
    private val modals = mutableStateListOf<ModalLayer>()

    /** The toast hosts on the screen, and in the dialogs and sheets. */
    val hosts = mutableStateListOf<HostedToasts>()

    /** The topmost open dialog or sheet, or null while none is open. */
    val top: ModalLayer? get() = modals.lastOrNull()

    fun open(modal: ModalLayer) {
        modals += modal
    }

    fun close(modal: ModalLayer) {
        modals -= modal
    }
}

/** An open dialog or sheet. It has no state: it is only told apart from the others. */
internal class ModalLayer

/** A toast host as an open dialog or sheet sees it: its toasts, and how to draw them. */
@Stable
internal class HostedToasts(
    val state: RaincoatToastHostState,
    /** The dialog or sheet that the host is in, or null for a host on the screen. */
    val modal: ModalLayer?,
    tokens: RaincoatTokenSet,
    direction: LayoutDirection,
) {
    var tokens: RaincoatTokenSet by mutableStateOf(tokens)
    var direction: LayoutDirection by mutableStateOf(direction)
}

internal val LocalToastStage: ProvidableCompositionLocal<ToastStage?> = staticCompositionLocalOf { null }

/** The dialog or sheet that the content is in, or null on the screen. */
internal val LocalModalLayer: ProvidableCompositionLocal<ModalLayer?> = staticCompositionLocalOf { null }

/** Counts [modal] among the open dialogs and sheets for as long as this is composed. */
@Composable
internal fun OpenModalEffect(modal: ModalLayer) {
    val stage = LocalToastStage.current ?: return
    DisposableEffect(stage, modal) {
        stage.open(modal)
        onDispose { stage.close(modal) }
    }
}

/**
 * Draws the toasts of the hosts outside [modal] over it, at the bottom center of its window, while
 * it is the topmost dialog or sheet. A host inside it draws its own.
 */
@Composable
internal fun ToastsOverModal(modal: ModalLayer) {
    val stage = LocalToastStage.current ?: return
    if (stage.top !== modal) return
    // It takes no touches of its own: those beside a toast are the dialog's.
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
        for (host in stage.hosts) {
            if (host.modal === modal) continue
            key(host) {
                CompositionLocalProvider(
                    LocalRaincoatTokens provides host.tokens,
                    LocalLayoutDirection provides host.direction,
                ) {
                    ToastArea(host.state, place = modal)
                }
            }
        }
    }
}
