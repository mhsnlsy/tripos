// PREVIEW BRANCH ONLY, never merged: sample collection for looking at the shared page.
const P = (name: string, category: string, latitude: number, longitude: number, note: string | null) =>
  ({ name, category, address: null, city: "Istanbul", country: "Türkiye", latitude, longitude, note });
const sample = {
  kind: "collection", title: "Muhsin’s Istanbul", description: "Places to see on your own after our walk. Tap a place to find it on the map.",
  places: [
    P("Süleymaniye Mosque", "historic", 41.01611, 28.96389, null),
    P("Rüstem Pasha Mosque", "historic", 41.0175, 28.96861, null),
    P("Spice Bazaar", "shop", 41.01639, 28.97056, null),
    P("Istanbul Archaeological Museums", "museum", 41.010872, 28.981659, null),
    P("Kariye Mosque (Chora)", "historic", 41.03122, 28.93903, null),
    P("Fener and Balat", "neighborhood", 41.0308, 28.9488, null),
    P("Galata Tower", "viewpoint", 41.0256556, 28.9741556, null),
    P("Karaköy Güllüoğlu", "cafe", 41.024886, 28.9809764, null),
    P("Istanbul Modern", "museum", 41.02611, 28.98306, null),
    P("Church of St Anthony of Padua", "historic", 41.032288, 28.977151, null),
    P("Bosphorus ferry, Eminönü", "attraction", 41.0175465, 28.9746692, null),
    P("Bosphorus sunset cruise, Karaköy", "attraction", 41.0225619, 28.9697378, null),
    P("Kuzguncuk", "neighborhood", 41.03667, 29.02972, null),
    P("Çiya Sofrası", "restaurant", 40.989339, 29.024401, null),
  ],
};
export const onRequestGet = null;
