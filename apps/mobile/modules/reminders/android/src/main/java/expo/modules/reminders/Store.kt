package expo.modules.reminders

import android.content.Context
import android.util.AtomicFile
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/**
 * What the reminders need while TripOS is closed: the saved places, the switches, and what was shown when. One small
 * file in the app's no-backup folder, so neither the places nor the last known area leave the phone.
 */
object Store {
  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "reminders.json"))

  @Synchronized fun read(context: Context): JSONObject =
    runCatching { JSONObject(String(file(context).readFully(), Charsets.UTF_8)) }.getOrElse { JSONObject() }

  @Synchronized fun change(context: Context, edit: (JSONObject) -> Unit): JSONObject {
    val s = read(context)
    edit(s)
    val f = file(context)
    val out = f.startWrite()
    try { out.write(s.toString().toByteArray(Charsets.UTF_8)); f.finishWrite(out) } catch (e: Exception) { f.failWrite(out); throw e }
    return s
  }

  @Synchronized fun clear(context: Context) = file(context).delete()

  fun places(s: JSONObject): List<SavedPlace> = s.optJSONArray("places").objects().map {
    SavedPlace(it.getString("id"), it.getString("name"), it.optString("label", "Yer"), it.text("city"), it.text("from"),
      it.getDouble("lat"), it.getDouble("lon"), it.optBoolean("indoor"), it.optBoolean("stay"))
  }
  fun here(s: JSONObject): Spot? = s.optJSONObject("here")?.let { Spot(it.getDouble("lat"), it.getDouble("lon")) }
  /** About 1 km: enough to know which saved places are around, and not a record of where the person was. */
  fun setHere(s: JSONObject, at: Spot) { s.put("here", JSONObject().put("lat", Math.round(at.lat * 100) / 100.0).put("lon", Math.round(at.lon * 100) / 100.0)) }
  fun times(s: JSONObject, key: String): Map<String, Long> = s.optJSONObject(key)?.let { o -> o.keys().asSequence().associateWith { o.getLong(it) } } ?: emptyMap()
  fun putTime(s: JSONObject, key: String, id: String, at: Long) { s.put(key, (s.optJSONObject(key) ?: JSONObject()).put(id, at)) }
  fun ids(s: JSONObject, key: String): Set<String> = s.optJSONArray(key)?.let { a -> (0 until a.length()).map { a.getString(it) }.toSet() } ?: emptySet()

  private fun JSONArray?.objects() = if (this == null) emptyList() else (0 until length()).map { getJSONObject(it) }
  private fun JSONObject.text(key: String) = if (isNull(key)) null else optString(key).ifBlank { null }
}
