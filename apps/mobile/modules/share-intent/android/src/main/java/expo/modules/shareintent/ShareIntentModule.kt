package expo.modules.shareintent

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Hands text shared to TripOS from another app's Share menu (ACTION_SEND, text/plain) to JavaScript.
 * The launch intent is read once with getInitialShare(); shares that arrive while the app is open
 * come as "onShare" events. Each intent is marked as used so a reload or a rotation can't send it twice.
 */
class ShareIntentModule : Module() {
  private fun read(intent: Intent?): Map<String, String?>? {
    if (intent == null || intent.action != Intent.ACTION_SEND) return null
    if (intent.getBooleanExtra(USED, false)) return null
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)
    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
    if (text.isNullOrBlank() && subject.isNullOrBlank()) return null
    intent.putExtra(USED, true)
    return mapOf("text" to text, "subject" to subject)
  }

  override fun definition() = ModuleDefinition {
    Name("ShareIntent")
    Events("onShare")

    Function("getInitialShare") {
      read(appContext.currentActivity?.intent)
    }

    OnNewIntent { intent ->
      read(intent)?.let { sendEvent("onShare", it) }
    }
  }

  companion object {
    private const val USED = "app.tripos.share.used"
  }
}
