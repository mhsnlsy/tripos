package expo.modules.reminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.google.android.gms.location.Geofence
import com.google.android.gms.location.GeofencingEvent
import kotlin.concurrent.thread
import org.json.JSONArray

/** Runs `work` off the main thread while Android keeps the receiver alive (it allows a background receiver up to a minute). */
private fun BroadcastReceiver.off(work: () -> Unit) {
  val pending = goAsync()
  thread {
    try { work() } catch (e: Exception) { Log.w(Reminders.TAG, "reminder failed: ${e.javaClass.simpleName} ${e.message}") } finally { pending.finish() }
  }
}

class ReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val app = context.applicationContext
    when (intent.action) {
      Reminders.ACTION_MUTE -> intent.getStringExtra(Reminders.EXTRA_ID)?.let { id -> off { Reminders.mute(app, id) } }
      Reminders.ACTION_FRIDAY -> off {
        try { if (Store.read(app).optBoolean("weekend")) Reminders.showWeekend(app) } finally { Reminders.arrange(app, false) }
      }
      Reminders.ACTION_AREA -> {
        val event = GeofencingEvent.fromIntent(intent) ?: return
        off {
          if (event.hasError()) {
            // Location was switched off: Android dropped the areas, so remember that they need setting again.
            Log.w(Reminders.TAG, "areas dropped, code ${event.errorCode}")
            Store.change(app) { it.put("areas", JSONArray()) }
            return@off
          }
          val at = event.triggeringLocation?.let { Spot(it.latitude, it.longitude) }
          if (at != null) Store.change(app) { Store.setHere(it, at) }
          val ids = event.triggeringGeofences.orEmpty().map { it.requestId }
          if (event.geofenceTransition == Geofence.GEOFENCE_TRANSITION_EXIT) { if (Reminders.AROUND in ids) Reminders.arrange(app, true) }
          else Reminders.onNear(app, ids, at)
        }
      }
    }
  }
}

class RestoreReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action ?: return
    val app = context.applicationContext
    // A clock or time zone change moves Friday but leaves the areas as they are.
    val fresh = action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED
    off { val s = Store.read(app); if (s.optBoolean("near") || s.optBoolean("weekend")) Reminders.arrange(app, fresh) }
  }
}
