package expo.modules.fileimport

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.zip.ZipException
import java.util.zip.ZipInputStream

/**
 * Lets the person choose a file with the phone's own picker, and reads the lists in it: a CSV or JSON file, or the ones
 * inside a ZIP such as Google Takeout's. Needs no storage permission: the picker grants access to the chosen file only.
 */
class FileImportModule : Module() {
  private val context get() = appContext.reactContext ?: throw CodedException("NO_CONTEXT", "App context is gone", null)
  private var waiting: Promise? = null

  /** The stream's bytes, or null when there are more than MAX_FILE. */
  private fun readUpToLimit(input: InputStream): ByteArray? {
    val out = ByteArrayOutputStream()
    val buf = ByteArray(64 * 1024)
    while (true) {
      val n = input.read(buf)
      if (n < 0) return out.toByteArray()
      if (out.size() + n > MAX_FILE) return null
      out.write(buf, 0, n)
    }
  }

  private fun displayName(uri: Uri): String {
    try {
      context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
        if (c.moveToFirst()) c.getString(0)?.let { return it }
      }
    } catch (_: Exception) { /* some providers give no name */ }
    return uri.lastPathSegment ?: "liste.csv"
  }

  /** Only files that could be a saved list go to the app: they link to Google Maps, or are an empty list's short file. */
  private fun couldBeList(path: String, text: String) =
    (text.contains("google", ignoreCase = true) && text.contains("maps", ignoreCase = true)) || (path.endsWith(".csv", ignoreCase = true) && text.length < 300)

  private fun readAll(uri: Uri): List<Map<String, String>> {
    val raw = context.contentResolver.openInputStream(uri) ?: throw CodedException("UNREADABLE", "Couldn't open the file", null)
    val files = mutableListOf<Map<String, String>>()
    BufferedInputStream(raw).use { input ->
      input.mark(8)
      val zip = input.read() == 'P'.code && input.read() == 'K'.code
      input.reset()
      if (!zip) {
        val bytes = readUpToLimit(input) ?: throw CodedException("TOO_LARGE", "The file is too large", null)
        val name = displayName(uri)
        val text = String(bytes, Charsets.UTF_8)
        // A picked file without an ending is told apart by how it starts.
        val path = if (Regex("\\.(csv|json|geojson)$", RegexOption.IGNORE_CASE).containsMatchIn(name)) name else name + if (text.trimStart('\uFEFF', ' ', '\n', '\r', '\t').startsWith("{")) ".json" else ".csv"
        files.add(mapOf("path" to path, "text" to text))
        return files
      }
      var total = 0L
      ZipInputStream(input, Charsets.UTF_8).use { z ->
        while (true) {
          val entry = z.nextEntry ?: break
          val path = entry.name
          if (entry.isDirectory || !Regex("\\.(csv|json|geojson)$", RegexOption.IGNORE_CASE).containsMatchIn(path)) continue
          val bytes = readUpToLimit(z) ?: continue
          val text = String(bytes, Charsets.UTF_8)
          if (!couldBeList(path, text)) continue
          total += bytes.size
          if (total > MAX_TOTAL || files.size >= MAX_FILES) break
          files.add(mapOf("path" to path, "text" to text))
        }
      }
    }
    return files
  }

  override fun definition() = ModuleDefinition {
    Name("FileImport")

    AsyncFunction("pick") { promise: Promise ->
      val activity = appContext.currentActivity ?: throw CodedException("NO_SCREEN", "The app isn't on screen", null)
      waiting?.resolve(null)
      waiting = promise
      // Every kind of file: downloads often carry a general type, which a narrower filter would grey out.
      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
      try {
        activity.startActivityForResult(intent, REQUEST)
      } catch (e: Exception) {
        waiting = null
        promise.reject(CodedException("NO_PICKER", "This phone has no file picker", e))
      }
    }

    OnActivityResult { _, result ->
      if (result.requestCode == REQUEST) {
        val uri = if (result.resultCode == Activity.RESULT_OK) result.data?.data else null
        waiting?.resolve(uri?.toString())
        waiting = null
      }
    }

    AsyncFunction("read") { uri: String ->
      try {
        readAll(Uri.parse(uri))
      } catch (e: CodedException) {
        throw e
      } catch (e: ZipException) {
        throw CodedException("BAD_ZIP", "The ZIP file is damaged", e)
      } catch (e: Exception) {
        throw CodedException("UNREADABLE", "Couldn't read the file", e)
      }
    }
  }

  companion object {
    private const val REQUEST = 48213
    private const val MAX_FILE = 8 * 1024 * 1024
    private const val MAX_TOTAL = 24L * 1024 * 1024
    private const val MAX_FILES = 300
  }
}
