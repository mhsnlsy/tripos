package expo.modules.reminders

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONObject

/** The app's side of the reminders: it hands over the saved places and switches, and asks for this weekend's place. */
class RemindersModule : Module() {
  private val context: Context get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("Reminders")

    AsyncFunction("sync") { json: String ->
      val next = JSONObject(json)
      val s = Store.change(context) {
        // `here` is left alone when the app doesn't know it, and the history of what was shown always stays.
        for (key in next.keys()) if (key != "here") it.put(key, next.get(key))
        next.optJSONObject("here")?.let { h -> Store.setHere(it, Spot(h.getDouble("lat"), h.getDouble("lon"))) }
        if (!it.has("since")) it.put("since", System.currentTimeMillis())
      }
      // Set again once a day even when nothing changed, in case Android or Play services lost the areas.
      Reminders.arrange(context, System.currentTimeMillis() - s.optLong("armedAt") > Rules.DAY)
    }

    Function("status") {
      val s = Store.read(context)
      mapOf("canNotify" to Reminders.canNotify(context), "canWatch" to Reminders.canWatch(context),
        "watching" to Store.ids(s, "areas").size, "muted" to Store.ids(s, "muted").size)
    }
    AsyncFunction("unmuteAll") { Store.change(context) { it.put("muted", JSONArray()) }; Unit }

    /** This weekend's place for Home, or null outside Friday noon to Sunday 18:00. */
    AsyncFunction("weekend") { anyDay: Boolean ->
      if (!anyDay && !Rules.isWeekend(System.currentTimeMillis(), TimeZone.getDefault())) null
      else Reminders.weekend(context)?.let {
        mapOf("id" to it.id, "date" to it.date, "wet" to it.wet, "maxC" to it.maxC, "weekend" to Rules.saturday(System.currentTimeMillis(), TimeZone.getDefault()))
      }
    }

    /** Shows a reminder now, so the person can see what it looks like. Doesn't count towards the daily limit. */
    AsyncFunction("tryNear") {
      val s = Store.read(context)
      val here = Store.here(s)
      val p = Store.places(s).filter { !it.stay }.let { all -> if (here == null) all.firstOrNull() else all.minByOrNull { Rules.metres(here, Spot(it.lat, it.lon)) } }
      if (p != null && Reminders.canNotify(context)) { Reminders.showNear(context, p, null); true } else false
    }
    AsyncFunction("tryWeekend") { Reminders.showWeekend(context) }

    AsyncFunction("clear") { Reminders.clear(context) }
  }
}
