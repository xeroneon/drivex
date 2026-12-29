package dev.xeroneon.drivex

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.lifecycleScope
import dev.xeroneon.drivex.ui.DriveXApp
import dev.xeroneon.drivex.ui.DriveXController
import org.unifiedpush.android.connector.UnifiedPush
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private lateinit var controller: DriveXController
    private lateinit var app: DriveXApplication

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        app = application as DriveXApplication
        controller = DriveXController(app)
        // Paper Signal is a fixed light paper field: dark system-bar icons on a transparent scrim.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT),
        )
        handleShareIntent(intent)
        registerUnifiedPush()
        setContent { DriveXApp(controller) }
    }

    /** Register with the user's UnifiedPush distributor when one is installed (e.g. ntfy). */
    private fun registerUnifiedPush() {
        runCatching {
            if (UnifiedPush.getDistributors(this).isNotEmpty()) {
                UnifiedPush.tryUseCurrentOrDefaultDistributor(this) { success ->
                    if (success) {
                        runCatching { UnifiedPush.register(this) }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleShareIntent(intent)
    }

    /** Share-target "Save to DriveX": copy streams now, upload once signed in. */
    private fun handleShareIntent(intent: Intent?) {
        val uris = app.inbox.extractUris(intent)
        if (uris.isEmpty()) return
        intent?.removeExtra(Intent.EXTRA_STREAM)
        intent?.clipData = null
        intent?.action = Intent.ACTION_MAIN
        lifecycleScope.launch(Dispatchers.IO) {
            val accepted = app.inbox.accept(uris)
            if (accepted > 0) {
                runOnUiThread { controller.onIncomingShared(accepted) }
            }
        }
    }
}
