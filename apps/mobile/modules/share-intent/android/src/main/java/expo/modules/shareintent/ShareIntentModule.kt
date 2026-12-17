package expo.modules.shareintent

import android.content.Intent
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Hands what another app's Share menu sends to TripOS (ACTION_SEND: text, or one video or picture) to JavaScript.
 * The launch intent is read once with getInitialShare(); shares that arrive while the app is open
 * come as "onShare" events. Each intent is marked as used so a reload or a rotation can't send it twice.
 */
class ShareIntentModule : Module() {
  private fun read(intent: Intent?): Map<String, String?>? {
    if (intent == null || intent.action != Intent.ACTION_SEND) return null
    if (intent.getBooleanExtra(USED, false)) return null
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)
    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
    val type = intent.type?.lowercase()
    val stream = if (type != null && (type.startsWith("video/") || type.startsWith("image/"))) {
      @Suppress("DEPRECATION")
      if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else intent.getParcelableExtra(Intent.EXTRA_STREAM)
    } else null
    if (text.isNullOrBlank() && subject.isNullOrBlank() && stream == null) return null
    intent.putExtra(USED, true)
    return mapOf("text" to text, "subject" to subject, "uri" to stream?.toString(), "mimeType" to if (stream != null) type else null)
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
