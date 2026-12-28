package expo.modules.reminders

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingRequest
import com.google.android.gms.location.LocationServices
import java.net.HttpURLConnection
import java.net.URL
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONObject

/** Sets the areas and the Friday alarm, and shows the two kinds of reminder. Works with TripOS closed. */
object Reminders {
  const val TAG = "TripOSReminders"
  const val ACTION_AREA = "app.tripos.reminders.AREA"
  const val ACTION_FRIDAY = "app.tripos.reminders.FRIDAY"
  const val ACTION_MUTE = "app.tripos.reminders.MUTE"
  const val EXTRA_ID = "id"
  /** The wide area around the watched places; leaving it means a different set of places is now the nearest. */
  const val AROUND = "__around"
  private const val RADIUS_M = 300f
  private const val CHANNEL_NEAR = "near"
  private const val CHANNEL_WEEKEND = "weekend"
  private const val NOTE_NEAR = 71
  private const val NOTE_WEEKEND = 72

  private fun has(context: Context, permission: String) = ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
  fun canWatch(context: Context) = has(context, Manifest.permission.ACCESS_FINE_LOCATION) &&
    (Build.VERSION.SDK_INT < 29 || has(context, Manifest.permission.ACCESS_BACKGROUND_LOCATION))
  fun canNotify(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

  private fun flags(mutable: Boolean) = PendingIntent.FLAG_UPDATE_CURRENT or
    (if (!mutable) PendingIntent.FLAG_IMMUTABLE else if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
  private fun receiver(context: Context, action: String) = Intent(context, ReminderReceiver::class.java).setAction(action)
  /** Google Play services writes the event into this one, so it has to be mutable; it names our own receiver. */
  private fun areaIntent(context: Context) = PendingIntent.getBroadcast(context, 1, receiver(context, ACTION_AREA), flags(true))
  private fun fridayIntent(context: Context) = PendingIntent.getBroadcast(context, 2, receiver(context, ACTION_FRIDAY), flags(false))

  /** Brings the watched areas and the alarm in line with what is stored. `fresh` sets every area again. */
  fun arrange(context: Context, fresh: Boolean) {
    val s = Store.read(context)
    watch(context, s, fresh)
    val alarms = context.getSystemService(AlarmManager::class.java)
    if (s.optBoolean("weekend")) {
      val spread = (context.packageName + s.optLong("since")).hashCode().mod(40)
      alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, Rules.nextFriday(System.currentTimeMillis(), TimeZone.getDefault(), spread), fridayIntent(context))
    } else alarms.cancel(fridayIntent(context))
  }

  @SuppressLint("MissingPermission")
  private fun watch(context: Context, s: JSONObject, fresh: Boolean) {
    val client = LocationServices.getGeofencingClient(context)
    if (!s.optBoolean("near") || !canWatch(context)) {
      if (Store.ids(s, "areas").isNotEmpty()) client.removeGeofences(areaIntent(context))
      Store.change(context) { it.put("areas", JSONArray()) }
      return
    }
    val all = Store.places(s)
    val here = Store.here(s)
    val chosen = Rules.toWatch(all, here)
    val dwell = s.optInt("dwellMs", 120_000)
    val wanted = chosen.associateBy { "${it.id}@${it.lat},${it.lon}" }
    val had = if (fresh) emptySet() else Store.ids(s, "areas")
    val gone = (had - wanted.keys).map { it.substringBefore("@") }
    val add = wanted.filterKeys { it !in had }.values.map {
      Geofence.Builder().setRequestId(it.id).setCircularRegion(it.lat, it.lon, RADIUS_M).setExpirationDuration(Geofence.NEVER_EXPIRE)
        // Staying two minutes, not driving past; and Android may take a few minutes to notice, which saves battery.
        .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_DWELL).setLoiteringDelay(dwell).setNotificationResponsiveness(dwell).build()
    }.toMutableList()
    if (all.size > chosen.size && here != null && add.isNotEmpty()) {
      val reach = chosen.maxOf { Rules.metres(here, Spot(it.lat, it.lon)) } / 2
      add += Geofence.Builder().setRequestId(AROUND).setCircularRegion(here.lat, here.lon, reach.coerceIn(1_000.0, 80_000.0).toFloat())
        .setExpirationDuration(Geofence.NEVER_EXPIRE).setTransitionTypes(Geofence.GEOFENCE_TRANSITION_EXIT).setNotificationResponsiveness(300_000).build()
    }
    if (gone.isNotEmpty()) client.removeGeofences(gone)
    val done = { Store.change(context) { it.put("areas", JSONArray(wanted.keys)).put("armedAt", System.currentTimeMillis()) } }
    if (add.isEmpty()) { done(); return }
    // No initial trigger: turning this on at home next to a saved place shouldn't notify at once.
    client.addGeofences(GeofencingRequest.Builder().setInitialTrigger(0).addGeofences(add).build(), areaIntent(context))
      .addOnSuccessListener { done(); Log.i(TAG, "watching ${wanted.size} places") }
      .addOnFailureListener { e ->
        // Usually location is switched off on the phone. The next time the app opens it is tried again.
        Store.change(context) { it.put("areas", JSONArray()) }
        Log.w(TAG, "could not watch places: ${e.message}")
      }
  }

  /** The phone stayed near one or more saved places. */
  fun onNear(context: Context, ids: List<String>, at: Spot?) {
    val s = Store.read(context)
    if (!s.optBoolean("near")) return
    val now = System.currentTimeMillis()
    val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
    val entered = Store.places(s).filter { it.id in ids }
    val p = Rules.nearNow(entered, at, now, if (s.optBoolean("anyHour")) 12 else hour, s.optLong("lastNear"), Store.times(s, "shown"), Store.ids(s, "muted"))
    Log.i(TAG, "near ${entered.size} places, ${if (p == null) "staying quiet" else "telling about one"}")
    if (p == null || !canNotify(context)) return
    Store.change(context) { it.put("lastNear", now); Store.putTime(it, "shown", p.id, now) }
    showNear(context, p, at)
  }

  fun showNear(context: Context, p: SavedPlace, at: Spot?) {
    val m = at?.let { Rules.metres(it, Spot(p.lat, p.lon)) }
    val text = listOfNotNull(p.label, m?.takeIf { it < 2_000 }?.let { "yaklaşık ${maxOf(50, (Math.round(it / 50) * 50).toInt())} m uzağında" }, p.from?.let { "Öneren: $it" })
    val mute = PendingIntent.getBroadcast(context, p.id.hashCode(), receiver(context, ACTION_MUTE).putExtra(EXTRA_ID, p.id), flags(false))
    show(context, NOTE_NEAR, CHANNEL_NEAR, "Yakınında: ${p.name}", text.joinToString(" · "), p) { it.addAction(0, "Bunu hatırlatma", mute) }
  }

  fun mute(context: Context, id: String) {
    Store.change(context) { it.put("muted", JSONArray(Store.ids(it, "muted") + id)) }
    NotificationManagerCompat.from(context).cancel(NOTE_NEAR)
  }

  /**
   * This weekend's place: the one already chosen, or a new choice with the forecast. Uses the network, so never on the
   * main thread. The forecast is asked for around the nearest saved place, not around the phone.
   */
  fun weekend(context: Context): WeekendPick? {
    val s = Store.read(context)
    val zone = TimeZone.getDefault()
    val now = System.currentTimeMillis()
    val sat = Rules.saturday(now, zone)
    val places = Store.places(s)
    s.optJSONObject("pick")?.takeIf { it.optString("weekend") == sat }?.let { o ->
      // Visited or removed since: that was this weekend's suggestion, so don't push another one.
      if (places.none { it.id == o.getString("id") }) return null
      return WeekendPick(o.getString("id"), o.optString("date").ifBlank { null }, if (o.has("wet")) o.getBoolean("wet") else null, if (o.has("maxC")) o.getInt("maxC") else null)
    }
    val here = Store.here(s) ?: return null
    val near = places.minByOrNull { Rules.metres(here, Spot(it.lat, it.lon)) } ?: return null
    val days = forecast(s.optString("apiUrl"), near, zone.getOffset(now) / 60_000, listOf(sat, Rules.sunday(sat, zone)))
    val today = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(java.util.Date(now))
    val pick = Rules.forWeekend(places, here, days, today, sat, Store.times(s, "suggested"), now) ?: return null
    // Without a forecast (no connection) the choice isn't kept, so the next look can still use the weather.
    if (days.isNotEmpty()) Store.change(context) {
      val o = JSONObject().put("weekend", sat).put("id", pick.id)
      pick.date?.let { d -> o.put("date", d) }; pick.wet?.let { w -> o.put("wet", w) }; pick.maxC?.let { t -> o.put("maxC", t) }
      it.put("pick", o); Store.putTime(it, "suggested", pick.id, now)
    }
    return pick
  }

  private fun forecast(api: String, near: SavedPlace, offset: Int, dates: List<String>): List<DayRain> {
    if (api.isBlank()) return emptyList()
    return runCatching {
      val at = "lat=%.1f&lon=%.1f".format(java.util.Locale.ROOT, near.lat, near.lon)
      val c = URL("$api/weather?$at&offset=$offset").openConnection() as HttpURLConnection
      c.connectTimeout = 6_000; c.readTimeout = 9_000
      try {
        val days = JSONObject(c.inputStream.bufferedReader().use { it.readText() }).getJSONArray("days")
        (0 until days.length()).map { days.getJSONObject(it) }.filter { it.getString("date") in dates }
          .map { DayRain(it.getString("date"), it.getDouble("rainMm"), if (it.isNull("maxC")) null else it.getInt("maxC")) }
      } finally { c.disconnect() }
    }.getOrElse { Log.w(TAG, "no forecast: ${it.javaClass.simpleName}"); emptyList() }
  }

  /** Shows the weekend's suggestion. False when there is nothing to suggest. */
  fun showWeekend(context: Context): Boolean {
    val pick = weekend(context) ?: return false
    val p = Store.places(Store.read(context)).firstOrNull { it.id == pick.id } ?: return false
    if (!canNotify(context)) return false
    show(context, NOTE_WEEKEND, CHANNEL_WEEKEND, "Hafta sonu için: ${p.name}",
      listOfNotNull(weather(pick), p.label, p.city, p.from?.let { "Öneren: $it" }).joinToString(" · "), p) {}
    return true
  }
  private fun weather(p: WeekendPick): String? {
    if (p.wet == null) return null
    if (p.wet) return "Hafta sonu yağışlı görünüyor, burası kapalı bir yer"
    val saturday = p.date == Rules.saturday(System.currentTimeMillis(), TimeZone.getDefault())
    return "${if (saturday) "Cumartesi" else "Pazar"} yağış görünmüyor${p.maxC?.let { ", en çok $it°" } ?: ""}"
  }

  @SuppressLint("MissingPermission")
  private fun show(context: Context, note: Int, channel: String, title: String, text: String, p: SavedPlace, more: (NotificationCompat.Builder) -> Unit) {
    if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java).createNotificationChannels(listOf(
      NotificationChannel(CHANNEL_NEAR, "Yakınındaki kayıtlı yerler", NotificationManager.IMPORTANCE_DEFAULT),
      NotificationChannel(CHANNEL_WEEKEND, "Cuma önerisi", NotificationManager.IMPORTANCE_DEFAULT),
    ))
    val page = Intent(Intent.ACTION_VIEW, Uri.parse("tripos://place/${Uri.encode(p.id)}")).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val route = Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val b = NotificationCompat.Builder(context, channel)
      .setSmallIcon(R.drawable.tripos_reminder).setColor(0xFFF0531C.toInt())
      .setContentTitle(title).setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setContentIntent(PendingIntent.getActivity(context, note, page, flags(false))).setAutoCancel(true)
      .setCategory(NotificationCompat.CATEGORY_REMINDER)
      .addAction(0, "Yol tarifi", PendingIntent.getActivity(context, note + 100, route, flags(false)))
    more(b)
    NotificationManagerCompat.from(context).notify(note, b.build())
  }

  /** Signed out: nothing of the account stays behind. */
  fun clear(context: Context) {
    LocationServices.getGeofencingClient(context).removeGeofences(areaIntent(context))
    context.getSystemService(AlarmManager::class.java).cancel(fridayIntent(context))
    NotificationManagerCompat.from(context).apply { cancel(NOTE_NEAR); cancel(NOTE_WEEKEND) }
    Store.clear(context)
  }
}
