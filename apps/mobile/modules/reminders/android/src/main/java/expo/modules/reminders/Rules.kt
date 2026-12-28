package expo.modules.reminders

import java.util.Calendar
import java.util.TimeZone
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

/** A saved place the person hasn't marked as visited, as the app last handed it over. */
data class SavedPlace(
  val id: String, val name: String, val label: String, val city: String?, val from: String?,
  val lat: Double, val lon: Double, val indoor: Boolean, val stay: Boolean,
)

data class Spot(val lat: Double, val lon: Double)

/** Daytime weather of one day of the weekend. */
data class DayRain(val date: String, val rainMm: Double, val maxC: Int?)

data class WeekendPick(val id: String, val date: String?, val wet: Boolean?, val maxC: Int?)

/** When a reminder may be shown and which place it is about. No Android here, so it can be tested on its own. */
object Rules {
  const val HOUR = 3_600_000L
  const val DAY = 24 * HOUR
  /** Android lets an app watch at most 100 areas; one more is used to notice leaving the neighbourhood. */
  const val MAX_AREAS = 95
  /** At most one "you're near" a day, and each place at most once in thirty days. */
  private const val BETWEEN = 20 * HOUR
  private const val SAME_PLACE = 30 * DAY
  /** This much daytime rain makes a wet day. */
  private const val WET_MM = 1.0
  private const val WEEKEND_M = 40_000.0
  private const val SUGGEST_AGAIN = 56 * DAY

  fun metres(a: Spot, b: Spot): Double {
    val rad = Math.PI / 180
    val h = sin((b.lat - a.lat) * rad / 2).pow(2) + cos(a.lat * rad) * cos(b.lat * rad) * sin((b.lon - a.lon) * rad / 2).pow(2)
    return 2 * 6_371_000 * asin(min(1.0, sqrt(h)))
  }
  private fun SavedPlace.spot() = Spot(lat, lon)

  /** The places to watch: all of them, or the nearest ones when there are too many. */
  fun toWatch(places: List<SavedPlace>, here: Spot?): List<SavedPlace> =
    if (places.size <= MAX_AREAS || here == null) places.take(MAX_AREAS) else places.sortedBy { metres(here, it.spot()) }.take(MAX_AREAS)

  /** Of the places whose area was entered, the one to tell about now, or null to stay quiet. */
  fun nearNow(
    entered: List<SavedPlace>, at: Spot?, now: Long, hour: Int, lastShown: Long, shown: Map<String, Long>, muted: Set<String>,
  ): SavedPlace? {
    if (hour !in 9..20 || now - lastShown < BETWEEN) return null
    return entered.filter { it.id !in muted && now - (shown[it.id] ?: 0L) >= SAME_PLACE }
      .minByOrNull { if (at == null) 0.0 else metres(at, it.spot()) }
  }

  /** The Saturday this weekend is known by, as YYYY-MM-DD: the coming one, or yesterday's on a Sunday. */
  fun saturday(now: Long, zone: TimeZone): String {
    val c = Calendar.getInstance(zone).apply { timeInMillis = now }
    val d = c.get(Calendar.DAY_OF_WEEK)
    c.add(Calendar.DAY_OF_MONTH, if (d == Calendar.SUNDAY) -1 else Calendar.SATURDAY - d)
    return iso(c)
  }
  fun sunday(saturday: String, zone: TimeZone): String {
    val (y, m, d) = saturday.split("-").map { it.toInt() }
    val c = Calendar.getInstance(zone).apply { clear(); set(y, m - 1, d, 12, 0) }
    c.add(Calendar.DAY_OF_MONTH, 1)
    return iso(c)
  }
  private fun iso(c: Calendar) = "%04d-%02d-%02d".format(java.util.Locale.ROOT, c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))

  /** The suggestion belongs to the weekend: from Friday noon until Sunday 18:00. */
  fun isWeekend(now: Long, zone: TimeZone): Boolean {
    val c = Calendar.getInstance(zone).apply { timeInMillis = now }
    val h = c.get(Calendar.HOUR_OF_DAY)
    return when (c.get(Calendar.DAY_OF_WEEK)) {
      Calendar.FRIDAY -> h >= 12
      Calendar.SATURDAY -> true
      Calendar.SUNDAY -> h < 18
      else -> false
    }
  }

  /** The next Friday at 17:00 plus a few minutes that differ per phone, so phones don't all ask for the weather at once. */
  fun nextFriday(now: Long, zone: TimeZone, spreadMinutes: Int): Long {
    val c = Calendar.getInstance(zone).apply {
      timeInMillis = now
      set(Calendar.HOUR_OF_DAY, 17); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
      add(Calendar.MINUTE, spreadMinutes)
    }
    while (c.get(Calendar.DAY_OF_WEEK) != Calendar.FRIDAY || c.timeInMillis <= now) c.add(Calendar.DAY_OF_MONTH, 1)
    return c.timeInMillis
  }

  /**
   * One place for the weekend within reach of `here`: on the drier day, or an indoor one when both days are wet. Null
   * when nothing fits, which means no reminder. Places not suggested lately come first, in an order that changes weekly.
   */
  fun forWeekend(
    places: List<SavedPlace>, here: Spot?, days: List<DayRain>, today: String, saturday: String, suggested: Map<String, Long>, now: Long,
  ): WeekendPick? {
    if (here == null) return null
    val left = days.filter { it.date >= today }
    val best = left.minByOrNull { it.rainMm }
    val wet = best?.let { it.rainMm >= WET_MM }
    val pool = places.filter { !it.stay && metres(here, it.spot()) <= WEEKEND_M && (wet != true || it.indoor) }
      .sortedBy { (it.id + saturday).hashCode() }
    val pick = pool.firstOrNull { now - (suggested[it.id] ?: 0L) >= SUGGEST_AGAIN } ?: pool.minByOrNull { suggested[it.id] ?: 0L } ?: return null
    return WeekendPick(pick.id, best?.date, wet, best?.maxC)
  }
}
