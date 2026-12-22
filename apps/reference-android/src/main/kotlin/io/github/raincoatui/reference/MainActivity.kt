package io.github.raincoatui.reference

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import io.github.raincoatui.ui.RaincoatTheme

/**
 * The reference app, in the theme it was built with (appTheme, written by the build). It shows one
 * component's screen: the Button's, unless another is named as the app is started, which is how a
 * person gets to it (docs/maintaining/accessibility-audit.md). The tests open each screen's own
 * activity instead.
 *
 *     adb shell am start -S -n io.github.raincoatui.reference/.MainActivity -e screen dialog
 */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val screen = intent.getStringExtra("screen")
        setContent {
            RaincoatTheme(theme = appTheme) {
                when (screen) {
                    "typography" -> TypographyScreen()
                    "dialog" -> DialogScreen()
                    "card" -> CardScreen()
                    "tabs" -> TabsScreen()
                    "input" -> InputScreen()
                    "toast" -> ToastScreen()
                    else -> ButtonScreen()
                }
            }
        }
    }
}
