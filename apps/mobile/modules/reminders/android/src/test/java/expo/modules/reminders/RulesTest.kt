package expo.modules.reminders

import java.util.Calendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RulesTest {
  private val ist = TimeZone.getTimeZone("Europe/Istanbul")
  private val here = Spot(41.0222, 28.9772)
  private fun at(y: Int, m: Int, d: Int, h: Int, min: Int = 0) =
    Calendar.getInstance(ist).apply { clear(); set(y, m - 1, d, h, min) }.timeInMillis
  private fun place(id: String, lat: Double = 41.0222, lon: Double = 28.9772, indoor: Boolean = false, stay: Boolean = false) =
    SavedPlace(id, id, "Yer", null, null, lat, lon, indoor, stay)
  private val now = at(2026, 12, 29, 14)
  private fun near(entered: List<SavedPlace>, hour: Int = 14, last: Long = 0, shown: Map<String, Long> = emptyMap(), muted: Set<String> = emptySet()) =
    Rules.nearNow(entered, here, now, hour, last, shown, muted)?.id

  @Test fun tellsAboutTheNearestPlace() = assertEquals("close", near(listOf(place("far", 41.03), place("close"))))
  @Test fun staysQuietAtNight() { assertNull(near(listOf(place("a")), hour = 21)); assertNull(near(listOf(place("a")), hour = 8)) }
  @Test fun onlyOnceADay() { assertNull(near(listOf(place("a")), last = now - 5 * Rules.HOUR)); assertEquals("a", near(listOf(place("a")), last = now - 21 * Rules.HOUR)) }
  @Test fun samePlaceNotAgainForAMonth() {
    val shown = mapOf("a" to now - 10 * Rules.DAY)
    assertNull(near(listOf(place("a")), shown = shown)); assertEquals("b", near(listOf(place("a"), place("b", 41.024)), shown = shown))
  }
  @Test fun mutedPlacesNever() = assertNull(near(listOf(place("a")), muted = setOf("a")))

  @Test fun watchesTheNearestWhenThereAreTooMany() {
    val many = (0 until 200).map { place("p$it", 41.0 + it * 0.01) }
    val w = Rules.toWatch(many, Spot(42.0, 28.9772))
    assertEquals(Rules.MAX_AREAS, w.size); assertTrue(w.any { it.id == "p100" }); assertFalse(w.any { it.id == "p0" })
  }

  @Test fun knowsTheWeekend() {
    assertEquals("2027-01-02", Rules.saturday(at(2027, 1, 1, 17), ist)); assertEquals("2027-01-02", Rules.saturday(at(2027, 1, 3, 10), ist))
    assertEquals("2027-01-03", Rules.sunday("2027-01-02", ist)); assertEquals("2027-03-01", Rules.sunday("2027-02-28", ist))
    assertTrue(Rules.isWeekend(at(2027, 1, 1, 12), ist)); assertFalse(Rules.isWeekend(at(2027, 1, 1, 11), ist)); assertFalse(Rules.isWeekend(at(2027, 1, 3, 18), ist))
  }
  @Test fun nextFridayIsAlwaysAhead() {
    assertEquals(at(2027, 1, 1, 17, 20), Rules.nextFriday(now, ist, 20))
    assertEquals(at(2027, 1, 8, 17, 20), Rules.nextFriday(at(2027, 1, 1, 17, 20), ist, 20))
  }

  private fun weekend(places: List<SavedPlace>, sat: Double?, sun: Double?, today: String = "2027-01-01", suggested: Map<String, Long> = emptyMap()) =
    Rules.forWeekend(places, here, listOfNotNull(sat?.let { DayRain("2027-01-02", it, 9) }, sun?.let { DayRain("2027-01-03", it, 12) }), today, "2027-01-02", suggested, now)
  private val mix = listOf(place("park"), place("museum", indoor = true))

  @Test fun rainMeansIndoors() { val p = weekend(mix, 6.0, 3.0)!!; assertEquals("museum", p.id); assertEquals(true, p.wet) }
  @Test fun rainAndNothingIndoorsMeansNothing() = assertNull(weekend(listOf(place("park")), 6.0, 3.0))
  @Test fun picksTheDrierDay() { val p = weekend(mix, 4.0, 0.0)!!; assertEquals("2027-01-03", p.date); assertEquals(false, p.wet); assertEquals(12, p.maxC) }
  @Test fun onSundaySaturdayIsOver() = assertEquals("2027-01-03", weekend(mix, 0.0, 5.0, today = "2027-01-03")!!.date)
  @Test fun worksWithoutAForecast() { val p = weekend(mix, null, null)!!; assertNull(p.wet); assertNull(p.date) }
  @Test fun notTheSameAgainAndNeverAHotelOrAnotherCity() {
    assertEquals("museum", weekend(mix, 0.0, 0.0, suggested = mapOf("park" to now - 7 * Rules.DAY))!!.id)
    assertNull(weekend(listOf(place("hotel", stay = true), place("tokyo", 35.68, 139.76)), 0.0, 0.0))
  }
}
