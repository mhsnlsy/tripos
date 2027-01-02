package expo.modules.shareintent

import android.content.Intent
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Hands what another app's Share menu sends to TripOS (ACTION_SEND: text, or one video, picture or exported list; ACTION_SEND_MULTIPLE:
 * several pictures) to JavaScript.
 * The launch intent is read once with getInitialShare(); shares that arrive while the app is open
 * come as "onShare" events. Each intent is marked as used so a reload or a rotation can't send it twice.
 */
class ShareIntentModule : Module() {
  private fun read(intent: Intent?): Map<String, Any?>? {
    if (intent == null || intent.getBooleanExtra(USED, false)) return null
    if (intent.action == Intent.ACTION_SEND_MULTIPLE) return readMany(intent)
    if (intent.action != Intent.ACTION_SEND) return null
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)
    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)
    val type = intent.type?.lowercase()
    val stream = if (type != null && (type.startsWith("video/") || type.startsWith("image/") || type in LIST_FILES)) {
      @Suppress("DEPRECATION")
      if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else intent.getParcelableExtra(Intent.EXTRA_STREAM)
    } else null
    if (text.isNullOrBlank() && subject.isNullOrBlank() && stream == null) return null
    intent.putExtra(USED, true)
    return mapOf("text" to text, "subject" to subject, "uri" to stream?.toString(), "mimeType" to if (stream != null) type else null)
  }

  /** Several pictures at once (ACTION_SEND_MULTIPLE), such as screenshots picked in the gallery. */
  private fun readMany(intent: Intent): Map<String, Any?>? {
    // Gallery apps send a list of Uris; a list of address strings is read the same way.
    @Suppress("DEPRECATION")
    val raw = intent.extras?.get(Intent.EXTRA_STREAM) as? ArrayList<*> ?: return null
    val streams = raw.mapNotNull { (it as? Uri)?.toString() ?: (it as? String)?.takeIf { s -> s.isNotBlank() } }
    if (streams.isEmpty()) return null
    intent.putExtra(USED, true)
    val type = intent.type?.lowercase()?.takeIf { it.startsWith("image/") && it != "image/*" } ?: "image/jpeg"
    return mapOf("text" to intent.getStringExtra(Intent.EXTRA_TEXT), "subject" to null, "uri" to null, "mimeType" to type,
      "uris" to streams)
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
    /** An exported list, or a ZIP of them (modules/file-import reads it). Kept in step with plugins/with-share-intent.js. */
    private val LIST_FILES = setOf("application/zip", "application/x-zip-compressed", "text/csv", "text/comma-separated-values", "application/json", "application/geo+json")
    private const val USED = "app.tripos.share.used"
  }
}
