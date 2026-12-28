// PREVIEW BRANCH ONLY, never merged: sample collection for looking at the shared page.
const P = (name: string, category: string, latitude: number, longitude: number, note: string | null) =>
  ({ name, category, address: null, city: "Istanbul", country: "Türkiye", latitude, longitude, note });
const sample = {
  kind: "collection", title: "Muhsin’s Istanbul", description: "Places to see on your own after our walk. Tap a place to find it on the map.",
  places: [
    P("Süleymaniye Mosque", "historic", 41.0162, 28.9639, "Built by Sinan in the 1550s. Walk behind the mosque for the view over the Golden Horn."),
    P("Vefa Bozacısı", "cafe", 41.0147, 28.9596, "A shop for boza, a thick drink made from fermented grain."),
    P("Rüstem Pasha Mosque", "historic", 41.0175, 28.9687, "Small, upstairs, and covered in Iznik tiles."),
    P("Spice Bazaar", "shop", 41.0165, 28.9706, null),
    P("Istanbul Archaeological Museums", "museum", 41.0117, 28.9814, "Look for the Alexander Sarcophagus."),
    P("Kariye Mosque (Chora)", "historic", 41.0312, 28.939, "Byzantine mosaics and frescoes from the 1300s. Closed to visitors on Fridays."),
    P("Balat", "neighborhood", 41.0292, 28.9487, "Steep streets, old houses and small cafés by the Golden Horn."),
    P("Pierre Loti Hill", "viewpoint", 41.0539, 28.9336, "Go up by cable car from Eyüp."),
    P("Galata Tower", "viewpoint", 41.0256, 28.9741, null),
    P("Karaköy Güllüoğlu", "cafe", 41.0246, 28.9776, "Baklava."),
    P("Istanbul Modern", "museum", 41.0262, 28.9834, "Closed on Mondays."),
    P("Church of St Anthony of Padua", "historic", 41.0322, 28.9769, "On Istiklal Street, set back behind a courtyard."),
    P("Bosphorus ferry, Eminönü", "attraction", 41.0178, 28.9745, "The public ferry goes up the strait between Europe and Asia."),
    P("Kuzguncuk", "neighborhood", 41.0363, 29.0297, "A quiet neighbourhood on the Asian side."),
    P("Çiya Sofrası", "restaurant", 40.9903, 29.0247, "Home-style dishes from all over Türkiye, in Kadıköy market."),
  ],
};
export const onRequestGet = () => Response.json(sample, { headers: { "Cache-Control": "no-store" } });
