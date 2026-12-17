package expo.modules.mediareader

import android.graphics.Bitmap
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.util.Log
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.text.TextRecognizer
import java.util.concurrent.TimeUnit
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.text.Normalizer
import java.util.UUID
import org.json.JSONObject

/**
 * Reads a video or picture the person shared to TripOS, on the phone:
 *  - copyToCache: keeps a private copy, since another app's share permission ends with the share;
 *  - readVideo: text shown on screen (frames sampled through the video, read with on-device ML Kit)
 *    and the sound track copied out without re-encoding, for speech-to-text;
 *  - readImage: text in a screenshot or photo;
 *  - postFile: uploads that sound track to the TripOS API;
 *  - fetchTikTok: for a shared TikTok link, opens the video's public page on the phone and
 *    downloads the video itself, so it can be read like a shared file.
 * Nothing leaves the phone except the sound track, and only when the app sends it.
 */
class MediaReaderModule : Module() {
  private val context get() = appContext.reactContext ?: throw CodedException("NO_CONTEXT", "App context is gone", null)
  private val dir get() = File(context.cacheDir, "shared-media").apply { mkdirs() }

  /** The Play services text recognizer, after making sure its model is on the phone (fetched once). */
  private fun recognizer(): TextRecognizer {
    val client = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    try {
      val installer = ModuleInstall.getClient(context)
      val available = Tasks.await(installer.areModulesAvailable(client), 15, TimeUnit.SECONDS).areModulesAvailable()
      Log.i(TAG, "text model on phone: $available")
      if (!available) {
        Tasks.await(installer.installModules(ModuleInstallRequest.newBuilder().addApi(client).build()), 30, TimeUnit.SECONDS)
        // The request finishes once the download is queued; wait for the model itself (up to 90 s).
        val until = System.currentTimeMillis() + 90_000
        while (!Tasks.await(installer.areModulesAvailable(client), 15, TimeUnit.SECONDS).areModulesAvailable()) {
          if (System.currentTimeMillis() > until) throw IllegalStateException("text model download timed out")
          Thread.sleep(2000)
        }
      }
    } catch (e: Exception) {
      Log.w(TAG, "text model unavailable", e)
      client.close()
      throw CodedException("TEXT_MODEL_UNAVAILABLE", "The text reader isn't ready on this phone yet", e)
    }
    return client
  }

  override fun definition() = ModuleDefinition {
    Name("MediaReader")

    AsyncFunction("copyToCache") { uri: String, mimeType: String? ->
      val ext = when {
        mimeType?.startsWith("video/") == true -> "mp4"
        mimeType == "image/png" -> "png"
        mimeType?.startsWith("image/") == true -> "jpg"
        else -> "bin"
      }
      // Old copies are only useful for a day (the same as a pending share).
      dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 86_400_000 }?.forEach { it.delete() }
      val out = File(dir, "${UUID.randomUUID()}.$ext")
      val input = context.contentResolver.openInputStream(Uri.parse(uri)) ?: throw CodedException("UNREADABLE", "Couldn't open the shared file", null)
      var size = 0L
      input.use { src ->
        out.outputStream().use { dst ->
          val buf = ByteArray(256 * 1024)
          while (true) {
            val n = src.read(buf)
            if (n < 0) break
            size += n
            if (size > MAX_COPY) { dst.close(); out.delete(); throw CodedException("TOO_LARGE", "The file is over 500 MB", null) }
            dst.write(buf, 0, n)
          }
        }
      }
      out.absolutePath
    }

    AsyncFunction("readVideo") { path: String ->
      val file = File(path)
      if (!file.exists()) throw CodedException("MISSING", "The video is gone", null)
      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(path)
        val durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
        val lines = LinkedHashMap<String, String>()
        var screenError: String? = null
        try {
          val recognizer = recognizer()
          try {
            // One frame every 1.5 s (at most 40), skipping the very first frame, which is often black.
            val count = if (durationMs <= 0) 1 else minOf(40, maxOf(1, (durationMs / 1500).toInt()))
            for (i in 0 until count) {
              val atUs = if (durationMs <= 0) 0L else ((durationMs * 1000L) * (i * 2 + 1)) / (count * 2)
              val frame = frameAt(retriever, atUs) ?: continue
              val text = Tasks.await(recognizer.process(InputImage.fromBitmap(frame, 0)), 20, TimeUnit.SECONDS)
              frame.recycle()
              for (block in text.textBlocks) for (line in block.lines) addLine(lines, line.text)
            }
          } finally {
            recognizer.close()
          }
          Log.i(TAG, "video ${durationMs} ms: ${lines.size} lines of on-screen text")
        } catch (e: Exception) {
          // Speech can still be read, so a missing text model doesn't stop the whole video.
          Log.w(TAG, "on-screen text not read", e)
          screenError = e.message ?: e.javaClass.simpleName
        }
        val audio = copyAudio(path)
        mapOf(
          "durationMs" to durationMs,
          "onScreenText" to lines.values.joinToString("\n").take(4000),
          "onScreenError" to screenError,
          "audioPath" to audio?.first,
          "audioMime" to audio?.second,
          "audioSeconds" to audio?.third,
        )
      } finally {
        retriever.release()
      }
    }

    AsyncFunction("readImage") { path: String ->
      val bitmap = android.graphics.BitmapFactory.decodeFile(path, android.graphics.BitmapFactory.Options().apply { inSampleSize = 1 })
        ?: throw CodedException("UNREADABLE", "Couldn't open the picture", null)
      val recognizer = recognizer()
      try {
        val lines = LinkedHashMap<String, String>()
        val text = Tasks.await(recognizer.process(InputImage.fromBitmap(scaled(bitmap), 0)), 20, TimeUnit.SECONDS)
        for (block in text.textBlocks) for (line in block.lines) addLine(lines, line.text)
        lines.values.joinToString("\n").take(4000)
      } finally {
        recognizer.close()
      }
    }

    AsyncFunction("postFile") { path: String, url: String, contentType: String, headers: Map<String, String> ->
      val file = File(path)
      val conn = URL(url).openConnection() as HttpURLConnection
      try {
        conn.requestMethod = "POST"
        conn.doOutput = true
        conn.connectTimeout = 15_000
        conn.readTimeout = 120_000
        conn.setFixedLengthStreamingMode(file.length())
        conn.setRequestProperty("Content-Type", contentType)
        headers.forEach { (k, v) -> conn.setRequestProperty(k, v) }
        conn.outputStream.use { out -> file.inputStream().use { it.copyTo(out) } }
        val status = conn.responseCode
        val body = (if (status < 400) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        mapOf("status" to status, "body" to body)
      } finally {
        conn.disconnect()
      }
    }

    AsyncFunction("fetchTikTok") { link: String ->
      val cookies = linkedMapOf<String, String>()
      // 1. Follow the share link (vt.tiktok.com/…) to the video's page, staying on TikTok.
      var url = link
      var html: String? = null
      for (hop in 0 until 6) {
        val conn = open(url, cookies, "text/html")
        try {
          val status = conn.responseCode
          keepCookies(conn, cookies)
          if (status in 300..399) {
            url = URL(URL(url), conn.getHeaderField("Location") ?: break).toString()
            if (!isTikTokHost(url)) throw CodedException("NOT_TIKTOK", "The link left TikTok", null)
            continue
          }
          if (status != 200) throw CodedException("PAGE_STATUS", "TikTok answered $status", null)
          html = readLimited(conn, 4L * 1024 * 1024)
        } finally { conn.disconnect() }
        break
      }
      val page = html ?: throw CodedException("NO_PAGE", "Couldn't reach the video's page", null)
      // 2. The page carries the video's details as JSON.
      val json = Regex("""<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)</script>""", RegexOption.DOT_MATCHES_ALL)
        .find(page)?.groupValues?.get(1) ?: throw CodedException("NO_DATA", "The page had no video details", null)
      val item = JSONObject(json).optJSONObject("__DEFAULT_SCOPE__")?.optJSONObject("webapp.video-detail")
        ?.optJSONObject("itemInfo")?.optJSONObject("itemStruct") ?: throw CodedException("NO_ITEM", "The page had no video", null)
      val caption = item.optString("desc", "")
      val author = item.optJSONObject("author")?.optString("uniqueId", "") ?: ""
      val video = item.optJSONObject("video")
      val src = listOf("playAddr", "downloadAddr").map { video?.optString(it, "") ?: "" }.firstOrNull { it.startsWith("https://") }
        ?: throw CodedException("NO_VIDEO", "The page gave no video address", null)
      if (!isTikTokHost(src)) throw CodedException("NOT_TIKTOK", "The video is hosted outside TikTok", null)
      // 3. Download it into TripOS's own cache, like a shared file.
      val out = File(dir, "${UUID.randomUUID()}.mp4")
      val conn = open(src, cookies, "video/*,*/*")
      conn.setRequestProperty("Referer", "https://www.tiktok.com/")
      try {
        if (conn.responseCode != 200) throw CodedException("VIDEO_STATUS", "TikTok answered ${conn.responseCode} for the video", null)
        var size = 0L
        conn.inputStream.use { input ->
          out.outputStream().use { dst ->
            val buf = ByteArray(256 * 1024)
            while (true) {
              val n = input.read(buf)
              if (n < 0) break
              size += n
              if (size > MAX_LINKED_VIDEO) throw CodedException("TOO_LARGE", "The video is over 150 MB", null)
              dst.write(buf, 0, n)
            }
          }
        }
        Log.i(TAG, "TikTok video downloaded: $size bytes")
      } catch (e: Exception) {
        out.delete()
        throw e
      } finally { conn.disconnect() }
      mapOf("path" to out.absolutePath, "caption" to caption, "author" to author, "pageUrl" to url.substringBefore("?"))
    }

    AsyncFunction("forget") { path: String ->
      val f = File(path)
      // Only ever deletes TripOS's own copies.
      if (f.canonicalPath.startsWith(dir.canonicalPath)) f.delete() else false
    }
  }

  private fun frameAt(r: MediaMetadataRetriever, atUs: Long): Bitmap? = try {
    if (Build.VERSION.SDK_INT >= 27) r.getScaledFrameAtTime(atUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 1080, 1920)
    else r.getFrameAtTime(atUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)?.let { scaled(it) }
  } catch (e: Exception) { null }

  private fun scaled(b: Bitmap): Bitmap {
    val longest = maxOf(b.width, b.height)
    if (longest <= 1920) return b
    val f = 1920f / longest
    return Bitmap.createScaledBitmap(b, (b.width * f).toInt(), (b.height * f).toInt(), true)
  }

  /** Keeps each distinct line once, in the order it first appeared, ignoring case, accents and punctuation. */
  private fun addLine(lines: LinkedHashMap<String, String>, raw: String) {
    val line = raw.trim()
    if (line.length < 2) return
    val key = Normalizer.normalize(line.lowercase(), Normalizer.Form.NFKD).replace(Regex("\\p{M}+"), "").replace(Regex("[^\\p{L}\\p{N}]+"), "")
    if (key.length < 2 || lines.containsKey(key)) return
    lines[key] = line
  }

  /** Copies the first audio track into its own file, untouched. Returns path, MIME type and length in seconds. */
  private fun copyAudio(path: String): Triple<String, String, Int>? {
    val extractor = MediaExtractor()
    var muxer: MediaMuxer? = null
    var out: File? = null
    try {
      extractor.setDataSource(path)
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
      } ?: return null
      val format = extractor.getTrackFormat(track)
      val mime = format.getString(MediaFormat.KEY_MIME) ?: return null
      val (container, ext, type) = when (mime) {
        MediaFormat.MIMETYPE_AUDIO_AAC -> Triple(MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4, "m4a", "audio/mp4")
        MediaFormat.MIMETYPE_AUDIO_OPUS, MediaFormat.MIMETYPE_AUDIO_VORBIS -> Triple(MediaMuxer.OutputFormat.MUXER_OUTPUT_WEBM, "webm", "audio/webm")
        else -> return null
      }
      extractor.selectTrack(track)
      out = File(dir, "${UUID.randomUUID()}.$ext")
      muxer = MediaMuxer(out.absolutePath, container)
      val index = muxer.addTrack(format)
      muxer.start()
      val buffer = ByteBuffer.allocate(maxOf(format.getIntegerOrNull(MediaFormat.KEY_MAX_INPUT_SIZE) ?: 0, 256 * 1024))
      val info = MediaCodec.BufferInfo()
      var lastUs = 0L
      while (true) {
        val size = extractor.readSampleData(buffer, 0)
        if (size < 0) break
        val at = extractor.sampleTime
        if (at > MAX_AUDIO_US) break // the API reads at most 5 minutes
        info.set(0, size, at, if (extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_SYNC != 0) MediaCodec.BUFFER_FLAG_KEY_FRAME else 0)
        muxer.writeSampleData(index, buffer, info)
        lastUs = at
        extractor.advance()
      }
      muxer.stop()
      if (lastUs < 500_000) { out.delete(); return null } // under half a second: nothing to hear
      return Triple(out.absolutePath, type, ((lastUs + 999_999) / 1_000_000).toInt())
    } catch (e: Exception) {
      out?.delete()
      return null
    } finally {
      try { muxer?.release() } catch (_: Exception) {}
      extractor.release()
    }
  }

  private fun MediaFormat.getIntegerOrNull(key: String): Int? = if (containsKey(key)) getInteger(key) else null

  private fun isTikTokHost(u: String): Boolean = try {
    val url = URL(u)
    url.protocol == "https" && Regex("""(^|\.)(tiktok\.com|tiktokcdn\.com|tiktokcdn-us\.com|tiktokv\.com)$""").containsMatchIn(url.host.lowercase())
  } catch (e: Exception) { false }

  private fun open(u: String, cookies: Map<String, String>, accept: String): HttpURLConnection {
    if (!isTikTokHost(u)) throw CodedException("NOT_TIKTOK", "Only TikTok addresses are opened", null)
    return (URL(u).openConnection() as HttpURLConnection).apply {
      instanceFollowRedirects = false
      connectTimeout = 15_000
      readTimeout = 30_000
      setRequestProperty("User-Agent", MOBILE_UA)
      setRequestProperty("Accept", accept)
      setRequestProperty("Accept-Language", "en-US,en;q=0.9")
      if (cookies.isNotEmpty()) setRequestProperty("Cookie", cookies.entries.joinToString("; ") { "${it.key}=${it.value}" })
    }
  }

  private fun keepCookies(conn: HttpURLConnection, cookies: MutableMap<String, String>) {
    conn.headerFields.filterKeys { it.equals("Set-Cookie", ignoreCase = true) }.values.flatten().forEach { line ->
      val pair = line.substringBefore(";")
      val name = pair.substringBefore("=").trim()
      if (name.isNotEmpty() && pair.contains("=")) cookies[name] = pair.substringAfter("=").trim()
    }
  }

  private fun readLimited(conn: HttpURLConnection, max: Long): String {
    val bytes = java.io.ByteArrayOutputStream()
    conn.inputStream.use { input ->
      val buf = ByteArray(64 * 1024)
      while (true) {
        val n = input.read(buf)
        if (n < 0 || bytes.size() + n > max) break
        bytes.write(buf, 0, n)
      }
    }
    return bytes.toString("UTF-8")
  }

  companion object {
    private const val TAG = "MediaReader"
    private const val MAX_COPY = 500L * 1024 * 1024
    private const val MAX_LINKED_VIDEO = 150L * 1024 * 1024
    private const val MOBILE_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
    private const val MAX_AUDIO_US = 300L * 1_000_000
  }
}
